'use strict'
// The game listens on loopback. The selected LAN interface serves only the pad.
const http = require('node:http')
const os = require('node:os')
const fs = require('node:fs')
const path = require('node:path')
const { randomBytes, randomInt, createHash } = require('node:crypto')
const { execFile, spawn } = require('node:child_process')
const { WebSocketServer } = require('../vendor/ws')
const qr = require('../vendor/qrcode')

const root = path.resolve(__dirname,'..')
const local = '127.0.0.1'
const ticket = () => randomBytes(24).toString('base64url')
const commands = new Set(['prev','next','ready','pause','resume','skip','rematch','changeCharacter','finish1','finish2','finish3','class0','class1','class2','class3','class4'])
const devices = new Set(['iPhone','iPad','Android','Browser'])
function lanAddresses(automatic=false){
  const candidates = []
  for(const [name,list] of Object.entries(os.networkInterfaces())){
    // Skip virtual bridges left up after leaving Wi-Fi, including Hyper-V.
    if(automatic && /^(bridge|utun|docker|veth|vmnet|vboxnet|awdl|llw|virtualbox|vmware)/i.test(name))continue
    for(const {family,address,internal} of list){
      if(internal || family!=='IPv4' || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)) continue
      const priority = /^(en\d|eth|enp|wlan|wl|wi-fi|ethernet)/i.test(name)?0:1
      candidates.push({address,priority})
    }
  }
  return candidates.sort((a,b)=>a.priority-b.priority).map(x=>x.address)
}
// Deliver the full touch interface in the first response, even on a cold scan.
function controllerPage(){
  const read=name=>fs.readFileSync(path.join(root,'controller',name),'utf8')
  const script=read('pad.js').replace(/\r\n?/g,'\n')
  const hash=createHash('sha256').update(script).digest('base64')
  const html=read('index.html')
    .replace('<link rel="stylesheet" href="/controller/pad.css">',()=>'<style>'+read('pad.css')+'</style>')
    .replace('<script defer src="/controller/pad.js"></script>','')
    .replace('</body>',()=>'<script>'+script+'</script></body>')
  return {html,hash}
}
function qrImage(text){
  const code=qr(0,'M')
  code.addData(text,'Byte')
  code.make()
  const svg=code.createSvgTag({cellSize:6,margin:24,scalable:true})
  return 'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64')
}
function send(ws,msg){
  if(ws?.readyState===1 && ws.bufferedAmount<65536) ws.send(JSON.stringify(msg))
}
function listen(server,ip,port){
  return new Promise((resolve,reject)=>{
    server.once('error',reject)
    server.listen(port,ip,()=>{server.off('error',reject);resolve(server.address().port)})
  })
}
async function startArena({address:fixedAddress,port=8080,ttl=120000,grace=45000}={}){
  if(fixedAddress && fixedAddress!==local && !lanAddresses().includes(fixedAddress))throw Error('Select a private IPv4 address assigned to this computer.')
  const files=new Map([
    ['/',['gladiator-arena.html','text/html']],
    ['/renders/cinder-brine.gif',['renders/cinder-brine.gif','image/gif']],
    ['/controller/pad.css',['controller/pad.css','text/css']],
    ['/controller/pad.js',['controller/pad.js','text/javascript']],
    ['/controller/host.js',['controller/host.js','text/javascript']],
    ['/controller/host.css',['controller/host.css','text/css']]
  ])
  const sockets=new WebSocketServer({noServer:true,maxPayload:8192,perMessageDeflate:false})
  let host=null,hostLost=0,phoneURL=null
  const slots=[null,null],invites=[null,null],failures=new Map()
  const pending=new Set()
  const status=()=>send(host,{type:'slots',pads:slots.map(p=>p?{device:p.device,online:!!p.ws,ms:p.ms}:null)})
  function drop(i,reason='Removed from game'){
    const p=slots[i]; slots[i]=invites[i]=null
    pending.delete(i)
    if(p?.ws)p.ws.close(4001,reason)
    status()
  }
  function notifyOffline(p){
    if(slots[p.i]!==p||!p.ws)return
    send(host,{type:'input',slot:p.i,mask:0})
    p.ws=null;p.until=Date.now()+grace;status()
  }
  function invitation(i){
    if(slots[i])return
    if(!phoneURL){pending.add(i);return}
    pending.delete(i)
    let pin
    do{pin=String(randomInt(1000000)).padStart(6,'0')}while(invites.some(inv=>inv?.pin===pin))
    const token=ticket()
    invites[i]={pin,token,expires:Date.now()+ttl}
    send(host,{type:'invite',slot:i,qr:qrImage(phoneURL+'#pair='+token),url:phoneURL,pin,ttl})
  }
  function hostMessage(m){
    // Only the local game can change the number of controller seats.
    if(m.type==='capacity' && (m.count===4 || m.count===2)){
      if(slots.length===m.count)return
      while(slots.length>m.count){
        drop(slots.length-1)
        slots.pop();invites.pop()
      }
      while(slots.length<m.count){slots.push(null);invites.push(null)}
      status()
      return
    }
    if(m.type==='state' && Array.isArray(m.players) && m.players.length===slots.length){
      for(const p of slots)if(p?.ws)send(p.ws,{type:'state',data:m.players[p.i],ms:p.ms})
      return
    }
    const i=m.slot
    if(!Number.isInteger(i)||i<0||i>=slots.length)return
    if(m.type==='invite'){
      pending.add(i)
      refreshLAN().then(()=>{if(pending.has(i))invitation(i)})
    }
    if(m.type==='cancel'){invites[i]=null;pending.delete(i)}
    if(m.type==='remove')drop(i)
  }
  function pair(ws,m,ip){
    if(!host){ws.close(4010,'Game is offline');return}
    const now=Date.now()
    let p
    if(m.type==='resume' && typeof m.ticket==='string'){
      p=slots.find(s=>s&&s.ticket===m.ticket)
      if(!p||(!p.ws&&now>=p.until)){ws.close(4001,'Pair again');return}
      // On a page reload, retire the old transport before accepting new input.
      if(p.ws){send(host,{type:'input',slot:p.i,mask:0});p.ws.close(4001,'Superseded')}
    }else if(m.type==='pair'){
      const count=failures.get(ip)
      if(count&&now<count.until&&count.n>=8){ws.close(4004,'Try again in one minute');return}
      const i=invites.findIndex(v=>v&&now<v.expires&&(m.token===v.token||m.pin===v.pin))
      if(i<0||slots[i]){
        if(!count||now>=count.until)failures.set(ip,{n:1,until:now+60000})
        else count.n++
        ws.close(4003,'Expired or invalid code');return
      }
      invites[i]=null
      p=slots[i]={i,ticket:ticket(),device:devices.has(m.device)?m.device:'Browser',ms:null}
    }else{ws.close(4003,'Pair first');return}
    ws.pad=p;p.ws=ws;p.last=now;p.until=0
    send(ws,{type:'paired',slot:p.i,ticket:p.ticket})
    status()
    ws.ping()
    ws.pingSent=now
  }
  function connect(ws,isHost,ip){
    ws.on('error',()=>ws.terminate())
    ws.opened=Date.now()
    if(isHost){
      if(host){ws.close(4005,'Game already open');return}
      host=ws;hostLost=0
      send(ws,{type:'host',url:phoneURL})
      status()
    }
    ws.on('pong',()=>{
      if(ws.pad?.ws===ws&&ws.pingSent){
        ws.pad.ms=Math.max(1,Date.now()-ws.pingSent)
        ws.pingSent=0;status()
      }
    })
    let start=0,count=0,lastSeq=-1
    ws.on('message',(buf,binary)=>{
      const now=Date.now()
      if(now-start>=1000){start=now;count=0}
      if(binary||++count>160){ws.close(1008,'Message limit');return}
      let m
      try{m=JSON.parse(buf.toString())}catch{return ws.close(1007,'Invalid message')}
      if(!m||typeof m!=='object')return
      if(isHost){if(host===ws)hostMessage(m);return}
      const p=ws.pad
      if(!p)return pair(ws,m,ip)
      if(p.ws!==ws||slots[p.i]!==p)return
      if(m.type==='sleep'){ws.close(4011,'Backgrounded');notifyOffline(p);return}
      // Rumble adds two movement bits above the seven duel buttons.
      if(m.type==='input'&&Number.isSafeInteger(m.seq)&&m.seq>lastSeq&&Number.isInteger(m.mask)&&m.mask>=0&&m.mask<(slots.length===4?512:128)){
        lastSeq=m.seq;p.last=now
        send(host,{type:'input',slot:p.i,mask:m.mask})
      }else if(m.type==='control'&&commands.has(m.action)){
        send(host,{type:'control',slot:p.i,action:m.action})
      }else if(m.type==='leave')drop(p.i,'Disconnected')
    })
    ws.on('close',()=>{
      if(host===ws){
        host=null;hostLost=Date.now();invites.fill(null);pending.clear()
        for(const p of slots)if(p?.ws)send(p.ws,{type:'waiting'})
      }else if(ws.pad?.ws===ws)notifyOffline(ws.pad)
    })
  }
  function makeServer(ip){
    const desktop=ip===local
    const valid=req=>req.headers.host===ip+':'+port
    const server=http.createServer((req,res)=>{
      res.setHeader('Cache-Control','no-store')
      res.setHeader('Referrer-Policy','no-referrer')
      res.setHeader('X-Content-Type-Options','nosniff')
      res.setHeader('X-Frame-Options','DENY')
      if(!valid(req)||req.method!=='GET'){res.writeHead(403).end();return}
      const route=req.url.split('?')[0]
      if((route==='/'&&!desktop)||route==='/controller'||route==='/controller/'){
        // Pairing is infrequent. Read the page and its matching CSP hash
        // together so an updated game never hands out yesterday's controls.
        const page=controllerPage()
        res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'sha256-"+page.hash+"'; connect-src 'self' ws://"+req.headers.host+"; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'")
        res.setHeader('Content-Type','text/html; charset=utf-8')
        res.end(page.html)
        return
      }
      const file=files.get(route)
      if(!file||(!desktop&&!['/controller/pad.js','/controller/pad.css'].includes(route))){
        res.writeHead(req.url==='/favicon.ico'?204:404).end();return
      }
      res.setHeader('Content-Type',file[1]+(file[1].startsWith('text/')?'; charset=utf-8':''))
      fs.createReadStream(path.join(root,file[0])).on('error',()=>res.writeHead(404).end()).pipe(res)
    })
    server.on('upgrade',(req,socket,head)=>{
      const isHost=desktop&&req.url==='/host'
      if(!valid(req)||req.headers.origin!=='http://'+req.headers.host||
          (!isHost&&req.url!=='/pad')||(!isHost&&sockets.clients.size>=24)){
        socket.destroy();return
      }
      sockets.handleUpgrade(req,socket,head,ws=>connect(ws,isHost,req.socket.remoteAddress))
    })
    return server
  }
  const desktop=makeServer(local)
  port=await listen(desktop,local,port)
  let lan,address,refreshing,closed=false
  function stop(server){
    if(server){server.close();server.closeAllConnections()}
  }
  function refreshLAN(initial=false){
    if(refreshing)return refreshing
    refreshing=bindNetwork(initial).finally(()=>{refreshing=null})
    return refreshing
  }
  async function bindNetwork(initial){
    if(closed)return
    const next=fixedAddress
      ? (fixedAddress===local||lanAddresses().includes(fixedAddress)?fixedAddress:undefined)
      : lanAddresses(true)[0]
    if(next===address)return
    if(address){
      // Keep the desktop match running. Only phone connections need a new link.
      stop(lan);lan=address=undefined;phoneURL=null
      for(let i=0;i<slots.length;i++){
        if(invites[i]?.expires>Date.now())pending.add(i)
        invites[i]=null
        if(slots[i])drop(i,'Network changed. Scan the new QR code.')
      }
      for(const ws of sockets.clients)if(ws!==host)ws.terminate()
      send(host,{type:'host',url:null})
    }
    if(!next)return
    if(next!==local){
      const candidate=makeServer(next)
      try{await listen(candidate,next,port)}
      catch(err){
        if(initial)throw err
        return // DHCP can briefly report an address before it is usable. Retry.
      }
      if(closed){stop(candidate);return}
      lan=candidate
    }
    address=next
    phoneURL='http://'+address+':'+port+'/controller'
    send(host,{type:'host',url:phoneURL})
    for(const i of pending)invitation(i)
    if(!initial)console.log('Phone controllers moved to  '+phoneURL)
  }
  try{await refreshLAN(true)}catch(err){stop(desktop);throw err}
  const networkTimer=setInterval(refreshLAN,1500)
  const timer=setInterval(()=>{
    const now=Date.now()
    for(const [ip,attempt] of failures)if(now>=attempt.until)failures.delete(ip)
    for(const ws of sockets.clients)if(ws!==host&&!ws.pad&&now-ws.opened>10000)ws.terminate()
    for(let i=0;i<slots.length;i++){
      if(invites[i]?.expires<=now)invites[i]=null
      const p=slots[i];if(!p)continue
      if(hostLost&&now-hostLost>grace || !p.ws&&now>=p.until){drop(i,'Pairing expired');continue}
      const ws=p.ws
      if(ws && now-p.last>2000){notifyOffline(p);ws.terminate();continue}
      if(ws?.readyState===1&&!ws.pingSent&&now-(ws.lastPing||ws.opened)>2000){
        ws.lastPing=ws.pingSent=now;ws.ping()
      }
    }
  },250)
  const close=()=>{
    closed=true
    clearInterval(networkTimer)
    clearInterval(timer)
    for(const ws of sockets.clients)ws.terminate()
    sockets.close()
    stop(lan);stop(desktop)
  }
  return {desktopURL:'http://'+local+':'+port+'/',get phoneURL(){return phoneURL},get hosting(){return !!host},close}
}
// Test a staged installation before publishing it. No browser, LAN listener
// or persistent state is needed. This exercises the shipped copies of ws and QR.
async function checkInstallation(){
  const arena=await startArena({address:local,port:0})
  try{
    for(const [route,marker] of [['','id="arena-code"'],['controller','<script>'],
      ['controller/host.js','WebSocket'],['controller/host.css','{']]){
      const res=await fetch(arena.desktopURL+route,{signal:AbortSignal.timeout(5000)})
      if(!res.ok||!(await res.text()).includes(marker))throw Error('Invalid game resource /'+route)
    }
    if(!qrImage(arena.phoneURL).startsWith('data:image/svg+xml'))throw Error('QR generation failed')
    console.log('Gladiator Arena game, controller and QR check passed.')
  }finally{arena.close()}
}
function openWindows(url,browser){
  // Run the selected browser directly. Neither the path nor the URL is shell code.
  const command=browser||path.join(process.env.SystemRoot,'explorer.exe')
  const child=spawn(command,[url],{detached:true,stdio:'ignore',windowsHide:false})
  child.on('error',()=>console.error('Open this address in your browser: '+url))
  child.unref()
}
module.exports={startArena,lanAddresses,checkInstallation}
if(require.main===module){
  async function run(){
    if(process.argv.includes('--check'))return checkInstallation()
    const address=process.env.ARENA_ADDRESS
    const preferred=Number(process.env.ARENA_PORT||8080)
    let arena
    try{arena=await startArena({address,port:preferred})}
    catch(e){
      const unavailable=e.code==='EADDRINUSE'||(process.platform==='win32'&&e.code==='EACCES')
      if(!unavailable||process.env.ARENA_PORT)throw e
      arena=await startArena({address,port:0})
    }
    console.log('Gladiator Arena on this computer  '+arena.desktopURL)
    console.log(arena.phoneURL?'Phone controllers on this network  '+arena.phoneURL:'Waiting for a private Wi-Fi or Ethernet connection for phone controllers.')
    console.log('Keep this window open during play. Press Control-C to stop.')
    for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>{arena.close();process.exitCode=0})
    if(process.argv.includes('--open')&&['darwin','win32'].includes(process.platform)){
      // Give the running game tab a chance to reconnect during a server restart.
      setTimeout(()=>{
        if(arena.hosting)return
        if(process.platform==='win32'){
          const index=process.argv.indexOf('--browser')
          return openWindows(arena.desktopURL,index===-1?null:process.argv[index+1])
        }
        execFile('/usr/bin/open',['-a','Google Chrome',arena.desktopURL],err=>{
          if(err)execFile('/usr/bin/open',[arena.desktopURL],()=>{})
        })
      },1500).unref()
    }
  }
  run().catch(err=>{console.error('Could not start the arena.',err.message);process.exitCode=1})
}
