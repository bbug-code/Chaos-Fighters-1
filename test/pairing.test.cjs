'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { once, on } = require('node:events')
const { setTimeout: delay } = require('node:timers/promises')
const WebSocket = require('../vendor/ws')
const { startArena, lanAddresses } = require('../server/arena.cjs')

async function peer(base, route) {
  const { origin, host } = new URL(base)
  const ws = new WebSocket('ws://' + host + route, { origin })
  const messages = on(ws, 'message', { close: ['close'] })
  const closed = once(ws, 'close').then(([code]) => code)
  await once(ws, 'open')
  return {
    closed,
    send: data => ws.send(JSON.stringify(data)),
    close: () => ws.close(),
    async read(type, predicate = () => true) {
      while (true) {
        const { value, done } = await messages.next()
        assert.ok(!done, 'Connection ended while waiting for ' + type)
        const msg = JSON.parse(value[0])
        if (msg.type === type && predicate(msg)) return msg
      }
    }
  }
}

async function setup(t, options) {
  const arena = await startArena({ address: '127.0.0.1', port: 0, ...options })
  t.after(arena.close)
  const host = await peer(arena.desktopURL, '/host')
  const hello = await host.read('host')
  assert.equal(hello.url, arena.phoneURL)
  const pad = () => peer(arena.phoneURL, '/pad')
  const create = async slot => {
    host.send({ type: 'invite', slot })
    const invite = await host.read('invite')
    assert.equal(invite.slot, slot)
    assert.ok(/^\d{6}$/.test(invite.pin))
    assert.ok(invite.qr.startsWith('data:image/svg+xml;base64,'))
    return invite.pin
  }
  const join = async slot => {
    const pin = await create(slot)
    const client = await pad()
    client.send({ type: 'pair', pin, device: slot ? 'iPhone' : 'Android' })
    const paired = await client.read('paired')
    assert.equal(paired.slot, slot)
    return { client, pin, ticket: paired.ticket }
  }
  return { ...arena, host, create, join, pad }
}

test('both phones get their own controls, status and HUD', { timeout: 5000 }, async t => {
  const { host, join } = await setup(t)
  const { client: a } = await join(0)
  const { client: b } = await join(1)
  const slots = await host.read('slots', m => m.pads.every(p => p?.online))
  assert.deepEqual(slots.pads.map(p => p.device), ['Android', 'iPhone'])
  a.send({ type: 'input', slot: 1, seq: 5, mask: 18 })
  assert.deepEqual(await host.read('input'), { type: 'input', slot: 0, mask: 18 })
  a.send({ type: 'input', seq: 4, mask: 7 })
  a.send({ type: 'input', seq: 6, mask: 128 })
  a.send({ type: 'input', seq: 7, mask: 0 })
  assert.equal((await host.read('input')).mask, 0)
  b.send({ type: 'input', seq: 1, mask: 9 })
  assert.deepEqual(await host.read('input'), { type: 'input', slot: 1, mask: 9 })
  b.send({ type: 'control', action: 'pause' })
  assert.deepEqual(await host.read('control'), { type: 'control', slot: 1, action: 'pause' })
  a.send({ type: 'control', slot: 1, action: 'finish4' })
  a.send({ type: 'control', action: 'class5' })
  for (const action of ['resume', 'rematch', 'changeCharacter', 'finish1', 'finish2', 'finish3', 'class0', 'class1', 'class2', 'class3', 'class4']) {
    a.send({ type: 'control', slot: 1, action })
    assert.deepEqual(await host.read('control'), { type: 'control', slot: 0, action })
  }
  host.send({ type: 'state', players: [{ hp: 182 }, { hp: 110 }] })
  assert.deepEqual((await a.read('state')).data, { hp: 182 })
  assert.deepEqual((await b.read('state')).data, { hp: 110 })
})

test('codes are single use, cancellable and expire', { timeout: 5000 }, async t => {
  const { host, create, join, pad } = await setup(t, { ttl: 500 })
  async function rejected(pin) {
    const client = await pad()
    client.send({ type: 'pair', pin })
    assert.equal(await client.closed, 4003)
  }
  const { pin } = await join(1)
  await rejected(pin)
  const cancelled = await create(0)
  host.send({ type: 'cancel', slot: 0 })
  // Wait for the server to process cancellation before using another socket.
  host.send({ type: 'remove', slot: 1 })
  await host.read('slots', m => m.pads.every(p => !p))
  await rejected(cancelled)
  const expired = await create(0)
  await delay(550)
  await rejected(expired)
})

test('backgrounding releases input, resume retains the slot, removal ends pairing', { timeout: 5000 }, async t => {
  const { host, pad, join } = await setup(t)
  const { client, ticket } = await join(1)
  client.send({ type: 'input', seq: 1, mask: 2 })
  assert.equal((await host.read('input')).mask, 2)
  client.send({ type: 'sleep' })
  assert.deepEqual(await host.read('input'), { type: 'input', slot: 1, mask: 0 })
  await host.read('slots', m => m.pads[1]?.online === false)
  const back = await pad()
  back.send({ type: 'resume', ticket })
  assert.equal((await back.read('paired')).slot, 1)
  host.send({ type: 'remove', slot: 1 })
  assert.equal(await back.closed, 4001)
  const removed = await pad()
  removed.send({ type: 'resume', ticket })
  assert.equal(await removed.closed, 4001)
})

test('silent phone releases held buttons and its reservation expires', { timeout: 6000 }, async t => {
  const { host, pad, join } = await setup(t, { grace: 150 })
  const { client, ticket } = await join(0)
  client.send({ type: 'input', seq: 1, mask: 1 })
  assert.equal((await host.read('input')).mask, 1)
  assert.deepEqual(await host.read('input'), { type: 'input', slot: 0, mask: 0 })
  await host.read('slots', m => !m.pads[0])
  const retry = await pad()
  retry.send({ type: 'resume', ticket })
  assert.equal(await retry.closed, 4001)
})

test('only one game hosts, connected phone survives a desktop refresh', { timeout: 5000 }, async t => {
  const { desktopURL, host, join } = await setup(t)
  const duplicate = await peer(desktopURL, '/host')
  assert.equal(await duplicate.closed, 4005)
  const { client } = await join(0)
  host.close()
  await client.read('waiting')
  const fresh = await peer(desktopURL, '/host')
  await fresh.read('slots', m => m.pads[0]?.online)
  client.send({ type: 'control', action: 'ready' })
  assert.equal((await fresh.read('control')).action, 'ready')
})

test('automatic phone pairing avoids Windows virtual network adapters', t => {
  const addr=address=>[{family:'IPv4',internal:false,address}]
  t.mock.method(require('node:os'),'networkInterfaces',()=>({
    'vEthernet (Default Switch)':addr('172.20.0.1'),
    'VMware Network Adapter VMnet8':addr('192.168.1.1'),
    'VirtualBox Host-Only Network':addr('192.168.2.1'),
    'Local Area Connection':addr('10.1.0.2')
  }))
  assert.deepEqual(lanAddresses(true),['10.1.0.2'])
  assert.equal(lanAddresses(false).length,4)
})

const address = lanAddresses()[0]
test('LAN serves only the controller and connects it to the local desktop',
  { timeout: 20000, skip: !address && 'No private IPv4 interface' }, async t => {
    const { desktopURL, phoneURL, host, join } = await setup(t, { address })
    const root = new URL(phoneURL).origin
    assert.ok((await (await fetch(desktopURL)).text()).includes('controller/host.js'))
    for (const url of [root, phoneURL, phoneURL + '/?source=camera']) {
      const page = await fetch(url)
      assert.equal(page.status, 200)
      const html = await page.text()
      assert.ok(html.includes('<style>') && html.includes('new WebSocket('))
      assert.ok(!html.includes('<script src=') && !html.includes('rel="stylesheet"'))
      const script = html.match(/<script>([\s\S]+?)<\/script>/)[1]
      const hash = require('node:crypto').createHash('sha256').update(script).digest('base64')
      assert.ok(page.headers.get('Content-Security-Policy').includes("'sha256-" + hash + "'"))
    }
    for (const path of ['/controller/pad.js', '/controller/pad.css']) {
      const response = await fetch(root + path)
      assert.equal(response.status, 200)
      await response.text()
    }
    for (const path of ['/controller/host.js', '/gladiator-arena.html', '/server/arena.cjs', '/renders/cinder-brine.gif', '/runtime/node.exe']) {
      assert.equal((await fetch(root + path)).status, 404)
    }
    const { client } = await join(0)
    client.send({ type: 'control', action: 'next' })
    assert.equal((await host.read('control')).action, 'next')
  })

test('an open pairing dialog receives a fresh QR after Wi-Fi goes away and returns',
  { timeout: 15000, skip: !address && 'No private IPv4 interface' }, async t => {
    // Simulate an interface change in this process only, using the real LAN listener.
    const os = require('node:os')
    let online = true
    const wifi = [{ family: 'IPv4', address, internal: false }]
    t.mock.method(os, 'networkInterfaces', () => ({ en0: online ? wifi : [], bridge0: wifi }))
    const { host, phoneURL, pad } = await setup(t, { address: undefined })
    host.send({ type: 'invite', slot: 0 })
    const first = await host.read('invite')
    online = false
    await host.read('host', m => m.url === null)
    online = true
    await host.read('host', m => m.url === phoneURL)
    const fresh = await host.read('invite')
    assert.ok(fresh.url === phoneURL && fresh.qr !== first.qr)
    const client = await pad()
    client.send({ type: 'pair', pin: fresh.pin })
    assert.equal((await client.read('paired')).slot, 0)
  })

test('four separate Rumble controllers, directional masks and return to two slots', {timeout:8000}, async t=>{
  const {host,join}=await setup(t)
  host.send({type:'capacity',count:4})
  const players=[]
  for(let i=0;i<4;i++)players.push((await join(i)).client)
  const slots=await host.read('slots',m=>m.pads.length===4&&m.pads.every(p=>p?.online))
  assert.equal(slots.pads.length,4)
  for(const [i,pad] of players.entries()){
    const mask=[129,258,144,320][i]
    pad.send({type:'input',seq:1,mask})
    assert.deepEqual(await host.read('input'),{type:'input',slot:i,mask})
  }
  const hud=players.map((_,i)=>({rumble:true,hp:100-i,phase:i===2?'out':'fight'}))
  host.send({type:'state',players:hud})
  for(const [i,pad] of players.entries())assert.deepEqual((await pad.read('state')).data,hud[i])
  host.send({type:'capacity',count:2})
  const duel=await host.read('slots',m=>m.pads.length===2&&m.pads.every(p=>p?.online))
  assert.equal(duel.pads.length,2)
  players[1].send({type:'input',seq:2,mask:18})
  assert.deepEqual(await host.read('input',m=>m.slot===1),{type:'input',slot:1,mask:18})
})

