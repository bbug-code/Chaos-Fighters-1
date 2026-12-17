'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

// Exercise the actual standalone game's simulation without a DOM or renderer.
const html = readFileSync(path.join(__dirname, '..', 'gladiator-arena.html'), 'utf8')
const combat = html.slice(html.indexOf('const STEP = 1 / 120'), html.indexOf('// Three.js scene.'))
const simulation = `
  const { max, min, sin, cos, PI, hypot } = Math
  const beat = (t, k, w) => (1 + cos(PI * min(1, Math.abs(t - k) / w))) / 2
  const ramp = (t, a, b) => ease((t-a)/(b-a))
  const span = (t, a, b, c, d) => ramp(t,a,b) * (1-ramp(t,c,d))
  ${combat}
`
const { match, startRound, keyDown, keys, cast, clips, tick, poseOf, chooseFinisher, completeSpecial, completeFinisher,
  chooseHero, selectArmy, armyStatus, warPosition, releaseAll, sampleMotion, motionFrame } =
  vm.runInNewContext(`
    ${simulation}
    ;({match,startRound,keyDown,keys,cast,clips,tick,poseOf,chooseFinisher,completeSpecial,completeFinisher,
       chooseHero,selectArmy,armyStatus,warPosition,releaseAll,sampleMotion,motionFrame})
  `)

function duel(owner, hero, hp) {
  const g = match()
  g.roster[owner] = hero
  startRound(g, true)
  g.fighters[1-owner].hp = hp
  return g
}

function advance(g, steps) {
  for (let i = 0; i < steps; i++) tick(g)
}

test('double quick launches into air quick and slam in both modes',()=>{
  for(const rumble of [false,true]){
    const g=rumble?newRumble():duel(0,0,200)
    if(rumble){
      g.roles=['human','human','off','off']
      resetRumble(g)
    }
    const [p,q]=g.fighters
    p.x=-1.9;q.x=1.9
    const step=()=>rumble?tickRumble(g):tick(g)
    let count=0
    for(const k of [4,4,5,4,5]){
      if(rumble){
        rumbleInput(g,0,1<<k)
        rumbleInput(g,0,0)
      }else{
        keyDown(g,keys[0][k])
        g.held.delete(keys[0][k])
      }
      count++
      for(let n=0;n<90 && p.hitCount<count;n++)step()
      assert.equal(p.hitCount,count,'step '+count+' rumble '+rumble)
      if(count===4)assert.ok(p.y>0 && q.y>0)
    }
    assert.ok(q.vy<0)
    for(let n=0;n<120;n++)step()
    assert.equal(p.y+q.y,0)
  }
})

test('guard plus heavy jumps once, clears guard and lands a dive',()=>{
  const g=duel(0,3,200),[p,q]=g.fighters
  keyDown(g,keys[0][3])
  keyDown(g,keys[0][5])
  g.held.clear()
  advance(g,40)
  assert.ok(p.y>1 && !p.guard)
  keyDown(g,keys[0][5])
  advance(g,45)
  assert.equal(q.hp,187)
  assert.equal(p.y,0)
})

test('all fighters have distinct attack, reaction, special and finisher sounds with finite envelopes', () => {
  // Record the actual synth calls, including nested accents, without audio hardware.
  const events = []
  function voice(bus, time, wave, ...params) {
    for (const v of [time, ...params]) {
      assert.ok(ArrayBuffer.isView(v) ? v.every(Number.isFinite) : Number.isFinite(v), wave)
    }
    events.push([time, wave, ...params])
  }
  const noise = vm.runInNewContext(`
    ${simulation}
    const game = match(), tau = 2*PI, sound = true, audio = {currentTime:0}, document = {hidden:false}
    const fxBus = {}, crowdBus = {}
    ${html.slice(html.indexOf('const hz ='), html.indexOf('const beatLength ='))}
    ${html.slice(html.indexOf('const themes ='), html.indexOf('let dirty = true,'))}
    ;game.noise
  `, { voice })
  const banks = new Map()
  function check(bank, ...args) {
    events.length = 0
    noise(...args)
    assert.ok(events.length, args.join(' '))
    if (!banks.has(bank)) banks.set(bank, new Set())
    const signature = JSON.stringify(events)
    assert.ok(!banks.get(bank).has(signature), 'duplicate ' + args.join(' '))
    banks.get(bank).add(signature)
  }
  for (const [hero, fighter] of cast.entries()) {
    for (const [slot, move] of [hero === 3 ? 'tongue' : 'jab', 'heavy', 'wild', fighter.attack].entries()) {
      for (const kind of ['windup','contact']) check(kind+slot, kind, hero, move)
    }
    for (const level of ['chip','quick','heavy','special','finish']) check(level, 'hurt', hero, level)
    for (let id = fighter.first; id < fighter.first+3; id++) check('theme', 'signature', id)
  }
  assert.equal(new Set(cast.map(c => JSON.stringify(clips[c.special].beats))).size, cast.length)
})

test('Bodini, Hell-Mo, Ru-Pole, Vex and Venus can land all four moves on either side', () => {
  for (const side of [0,1]) for (const hero of [12,13,14,15,16]) {
    for (const [key,damage] of [[4,10],[5,20],[2,18],[6,hero === 13 ? 27 : 28]]) {
      const g = duel(side,hero,200)
      keyDown(g,keys[side][key])
      advance(g,85)
      if (key === 6) {
        assert.equal(g.special.clip.id, cast[hero].special)
        assert.equal(clips[g.special.clip.id].duration,5)
        completeSpecial(g)
      }
      assert.equal(g.fighters[1-side].hp,200-damage,cast[hero].name+' move '+key)
    }
  }
})

test('fang spray, fly spit and both specials have a finite reach and resolve once', () => {
  for (const side of [0,1]) for (const hero of [15,16]) {
    for (const [button,reach,damage,impact] of [[5,6.68,20,'contact'],[6,hero===15?5.93:6.43,28,'crush']]) {
      for (const extra of [0,0.02]) {
        const g=duel(side,hero,200),sounds=[]
        for(const p of g.fighters)p.x=-p.s*(reach+extra)/2
        g.noise=k=>sounds.push(k)
        keyDown(g,keys[side][button])
        advance(g,button===6?750:155)
        assert.equal(g.fighters[1-side].hp,extra?200:200-damage)
        assert.equal(sounds.filter(k=>k===impact).length,extra?0:1)
        if(button===5)assert.equal(sounds.filter(k=>k===(hero===15?'venom':'flySpit')).length,1)
      }
    }
  }
})

test('turning keeps the support foot planted, then the feet and torso settle', () => {
  for (let hero = 0; hero < cast.length; hero++) {
    const g = duel(0, hero, 200)
    const p = g.fighters[0]
    p.x = -3.42
    for (const direction of [1, 0]) {
      g.held.clear()
      keyDown(g, keys[0][direction])
      for (let n = 0; n < 44; n++) {
        const before = p.feet.map(f => p.x + f.x)
        tick(g)
        if (p.stepping) {
          const i = 1 - p.stepping.i
          assert.ok(Math.abs(before[i] - p.x - p.feet[i].x) < 1e-8)
          assert.equal(p.feet[i].lift, 0)
        }
        const frame = poseOf(g, p)
        for (const value of [frame.pivot, frame.armSwing, frame.look, frame.crouch]) assert.ok(Number.isFinite(value))
      }
    }
    g.held.clear()
    advance(g, 176)
    for (const f of p.feet) {
      assert.equal(f.lift, 0)
      assert.ok(Math.abs(f.x) < 0.028)
    }
    assert.ok(Math.abs(p.motion.compress) < 0.001)
    assert.ok(Math.abs(p.motion.shift) < 0.001)
  }
})

test('the bull steps through a rush without changing the combat root or damage', () => {
  const g = duel(0, 5, 200)
  const p = g.fighters[0], start = p.x
  keyDown(g, keys[0][5])
  let lifted = false
  for (let n = 0; n < 90; n++) {
    tick(g)
    const frame = poseOf(g, p)
    if (frame.x > start + 0.24 && p.feet.some(f => f.lift > 0.2)) lifted = true
    assert.equal(p.x, start)
  }
  assert.ok(lifted)
  assert.equal(g.fighters[1].hp, 180)
})

test('Human Horde rushes low, fires at range and tracks the catapult hit from either side', () => {
  assert.equal(cast[10].arena, 'Human Horde')
  for (const side of [0,1]) for (const [move,gap,damage] of [[4,4,10],[4,6,0],[5,6.8,20],[5,7.4,0],[6,6.5,28],[6,7.2,0]]) {
    const g = duel(side,10,200)
    for (const p of g.fighters) p.x = -p.s*gap/2
    keyDown(g,keys[side][move])
    advance(g,70)
    if (move === 6) {
      assert.equal(g.special.clip.id,43)
      assert.equal(g.special.clip.contact, damage ? 'hit' : 'miss')
      assert.equal(clips[43].duration,5)
      completeSpecial(g)
    }
    const blood = g.fx.find(e=>e.type==='blood')
    if (damage) assert.equal(blood.y,move===4 ? 0.28 : move===5 ? 2.16 : 3.14)
    else assert.equal(blood,undefined)
    advance(g,130)
    assert.equal(g.fighters[1-side].hp,200-damage)
  }
})

test('Boston lands punch, hammer and plunger on both sides, and only launches unguarded rivals', () => {
  assert.equal(cast[11].arena,'Boston Blumpkin')
  for (const side of [0,1]) for (const [k,gap,damage] of [[4,4,10],[5,6.57,20],[5,6.85,0],[2,5,18],[6,6.1,28],[6,6.35,0]]) {
    const g=duel(side,11,200)
    const sounds=[]
    g.noise=name=>sounds.push(name)
    for(const p of g.fighters)p.x=-p.s*gap/2
    keyDown(g,keys[side][k])
    advance(g,80)
    if(k===6){
      assert.equal(g.special.clip.id,47)
      assert.equal(clips[47].duration,5)
      advance(g,610)
      assert.equal(sounds.includes('scream'),damage>0)
    }
    assert.equal(g.fighters[1-side].hp,200-damage)
  }
  const g=duel(0,11,200), sounds=[]
  g.noise=name=>sounds.push(name)
  keyDown(g,keys[1][3])
  keyDown(g,keys[0][6])
  advance(g,80)
  assert.equal(g.special.clip.guarded,true)
  advance(g,610)
  assert.ok(!sounds.includes('scream'))
})

test('Boston’s cannonball holds its final three seconds, then awards exactly one point', () => {
  const g=duel(1,11,25)
  keyDown(g,keys[1][4])
  advance(g,50)
  assert.ok(chooseFinisher(g,1,2))
  assert.equal(g.finale.id,46)
  g.finale.impact=0
  g.finale.elapsed=9.8
  advance(g,359)
  assert.equal(g.phase,'finishing')
  advance(g,2)
  assert.equal(g.finale,null)
  assert.equal(g.phase,'between')
  assert.equal(g.score[1],1)
})

function war(left,right) {
  const g=match()
  chooseHero(g,0,10)
  assert.ok(selectArmy(g,0,left))
  chooseHero(g,1,10)
  assert.ok(selectArmy(g,1,right))
  assert.equal(selectArmy(g,0,5),false)
  startRound(g,true)
  assert.deepEqual(Array.from(g.war.units),[left,right])
  return g
}

test('all 25 army matchups respect counters, with identical classes drawing on equal orders', () => {
  for(let left=0;left<5;left++)for(let right=0;right<5;right++){
    const g=war(left,right)
    const first=[]
    for(let n=0;n<6000&&g.phase==='fight';n++){
      const before=g.war.resolved
      tick(g)
      if(!before&&g.war.resolved)first.push(g.war.losses[0])
    }
    assert.equal(g.phase,'over')
    assert.equal(g.winner,left===right?-1:[[2,4],[0,3],[1,3],[0,4],[1,2]][left].includes(right)?0:1)
    assert.ok(new Set(first.slice(0,3)).size>1)
    for(const i of [0,1])assert.equal(g.war.fallen[i].length+g.war.survivors[i],50)
  }
})

test('arrows translate all ranks together, stop on release and cannot change a deployed class',()=>{
  for(const i of [0,1])for(let unit=0;unit<5;unit++){
    const g=war(unit,unit), control=war(unit,unit)
    const w=g.war
    assert.equal(selectArmy(g,i,(unit+1)%5),false)
    keyDown(g,keys[i][i])
    advance(g,48)
    advance(control,48)
    const shift=w.offset[i]-control.war.offset[i]
    assert.ok(shift < -0.6)
    for(let j=0;j<50;j++){
      const pos=warPosition(w,i,j,g.t), base=warPosition(control.war,i,j,g.t)
      assert.ok(Math.abs(pos[0]-base[0]-shift)<1e-6)
      assert.equal(pos[2],base[2])
    }
    releaseAll(g)
    const x=w.offset[i]
    advance(g,25)
    assert.equal(w.offset[i],x)
    keyDown(g,keys[i][1-i])
    advance(g,320)
    assert.ok(w.offset[i]>x)
    assert.ok(w.offset[0]+w.offset[1]<1e-6)
    assert.deepEqual(Array.from(w.units),[unit,unit])
    assert.equal(g.fighters[i].unit,unit)
    assert.equal(g.classes[i],unit)
    startRound(g,true)
    assert.equal(g.war.offset[i],control.war.offset[i])
    assert.equal(g.war.units[i],unit)
  }
})

test('both formations meet symmetrically and a retreat out of melee range reduces damage',()=>{
  const g=war(3,4)
  keyDown(g,keys[0][1])
  keyDown(g,keys[1][0])
  advance(g,100)
  for(const x of g.war.offset)assert.ok(Math.abs(x)<1e-6)
  releaseAll(g)
  keyDown(g,keys[0][0])
  keyDown(g,keys[1][1])
  advance(g,140)
  const close=war(3,4)
  advance(close,240)
  assert.equal(g.war.losses[0],close.war.losses[0]-1)
  assert.equal(g.war.losses[1],close.war.losses[1])
})

test('each special causes actual losses once, respects defense and can fire on either side',()=>{
  const names=['Catapult','Spear Catapult','Stampede','Ice Storm','Lion Rampage']
  for(const i of [0,1])for(const guard of [false,true])for(let unit=0;unit<5;unit++){
    const g=war(unit,unit), baseline=war(unit,unit), victim=1-i
    assert.equal(armyStatus(g.war,i).siege,names[unit])
    if(guard)for(const fight of [g,baseline])keyDown(fight,keys[victim][3])
    keyDown(g,keys[i][6])
    advance(g,231)
    assert.equal(g.war.survivors[victim],50)
    advance(g,12)
    advance(baseline,243)
    const extra=Math.ceil([6,8,6,5,6][unit]/(guard?2:1))
    assert.equal(g.war.losses[victim],baseline.war.losses[victim]+extra)
    assert.equal(g.war.fallen[victim].filter(x=>x.special===unit).length,extra)
    assert.equal(g.fighters[victim].hp,baseline.fighters[victim].hp-4*extra)
    assert.equal(g.war.losses[i],baseline.war.losses[i])
    assert.equal(g.special,null)
  }
})

test('Mages fill every rank and the four lions replace soldiers on opposite flanks',()=>{
  const draw=html.slice(html.indexOf('function armyBattle('),html.indexOf('function giantRank('))
  const formation=html.slice(html.indexOf('function humanHorde('),html.indexOf('function legionShot('))
  for(const side of [0,1])for(const warMode of [false,true]){
    const g=war(3,4)
    if(!warMode)g.war=null
    const lions=[], soldiers=[], storms=[]
    const noop=()=>{}
    const render=vm.runInNewContext(`
      const {max,min,sin,cos,PI,hypot}=Math, sides=[-1,1]
      const add=(a,b,k=1)=>a.map((x,j)=>x+b[j]*k)
      const beat=(t,k,w)=>(1+cos(PI*min(1,Math.abs(t-k)/w)))/2
      const ramp=(t,a,b)=>ease((t-a)/(b-a))
      const span=(t,a,b,c,d)=>ramp(t,a,b)*(1-ramp(t,c,d))
      let project
      ${combat}
      ${draw}
      ${formation}
      ;humanHorde
    `,{
      game:g, legionColors:[{},{}], rod:noop, spike:noop, quad:noop, gold:0, ivory:0,
      frostBolt:noop, iceStorm:(pos,t,power)=>{if(power>0)storms.push(pos)},
      legionary:(pos,j,i,t,opt)=>soldiers.push(opt.mage), warLion:pos=>lions.push(pos)
    })
    function frame(){
      soldiers.length=lions.length=0
      const p=g.fighters[side]
      render(p.s,g.t,{...p,war:g.war})
    }
    frame()
    assert.equal(soldiers.length+lions.length,warMode?50:30)
    assert.equal(soldiers.filter(Boolean).length,side===0?soldiers.length:0)
    for(const z of [-1,1])assert.equal(lions.filter(p=>Math.sign(p[2])===z).length,side===0?0:2)
    if(warMode&&side===0){
      keyDown(g,keys[0][6])
      keyDown(g,keys[1][1])
      advance(g,220)
      frame()
      assert.equal(storms.length,1)
      assert.ok(Math.abs(storms[0][0]+g.war.offset[1]-1.65)<1e-6)
    }
  }
})

test('each side can launch a catapult and reload independently', () => {
  for(const i of [0,1]){
    const g=war(0,0)
    const tap=k=>{keyDown(g,keys[i][k]);g.held.clear()}
    tap(1)
    tap(6)
    assert.equal(armyStatus(g.war,i).unit,'Swordsmen')
    assert.equal(armyStatus(g.war,i).siege,'Firing')
    advance(g,239)
    assert.equal(g.war.losses[1-i],11)
    assert.equal(g.war.losses[i],5)
    assert.equal(g.special,null)
    keyDown(g,keys[1-i][6])
    assert.equal(armyStatus(g.war,1-i).siege,'Queued')
    advance(g,84)
    assert.equal(armyStatus(g.war,i).unit,'Swordsmen')
    assert.equal(armyStatus(g.war,1-i).siege,'Firing')
    tap(6)
    assert.equal(g.war.shot[i],0)
    advance(g,636)
    assert.equal(armyStatus(g.war,i).siege,'Catapult')
    tap(6)
    assert.equal(g.war.shot[i],3)
    startRound(g,true)
    assert.equal(armyStatus(g.war,i).unit,'Swordsmen')
    assert.equal(armyStatus(g.war,i).siege,'Catapult')
  }
})

test('Horde class changes quick and heavy damage against regular fighters on either side', () => {
  for(const side of [0,1])for(const unit of [0,1,2,3,4])for(const k of [4,5,6]){
    const g=match()
    chooseHero(g,side,10)
    selectArmy(g,side,unit)
    startRound(g,true)
    keyDown(g,keys[side][k])
    advance(g,80)
    if(k===6){assert.equal(g.special.clip.unit,unit);completeSpecial(g)}
    const damage=k===4?[10,8,14,9,12][unit]:k===5?[20,23,17,22,19][unit]:28
    assert.equal(g.fighters[1-side].hp,200-damage)
  }
})

test('two hordes fight one 50 vs 50 war with persistent orders and no cutscene or finisher phase', () => {
  for (const commander of [0,1]) {
    const g = match()
    g.roster=[10,10]
    startRound(g,true)
    assert.deepEqual(Array.from(g.war.survivors),[50,50])
    for (const k of [0,1,2,5,6]) keyDown(g, keys[commander][k])
    advance(g,120)
    assert.equal(g.fighters[commander].attack,null)
    assert.equal(g.fighters[commander].cooldown,0)
    assert.equal(g.phase,'fight')
    g.paused=true
    const age=g.war.age
    advance(g,720)
    assert.equal(g.war.age,age)
    g.paused=false
    for(let wave=0; wave<40 && g.phase==='fight'; wave++){
      g.held.clear()
      keyDown(g,keys[commander][wave%2 ? 3 : 4])
      g.held.clear()
      for(let i=0;i<330&&g.phase==='fight'&&g.war.wave===wave;i++)tick(g)
      assert.equal(g.war.order[commander],wave%2 ? 'Defend' : 'Attack')
      for(const i of [0,1]){
        assert.equal(g.war.survivors[i]+g.war.fallen[i].length,50)
        assert.equal(g.fighters[i].hp,g.war.survivors[i]*4)
      }
      assert.equal(g.special,null)
      assert.equal(g.finisherChoice,null)
    }
    assert.equal(g.phase,'over')
    assert.equal(g.winner,commander)
    assert.equal(g.war.survivors[1-commander],0)
    startRound(g,true)
    assert.deepEqual(Array.from(g.war.survivors),[50,50])
    assert.equal(g.war.fallen[0].length,0)
    g.roster=[10,1]
    startRound(g,true)
    assert.equal(g.war,null)
  }
})

test('Sashay, Purée! blends the selected rival once and ends with the toast', () => {
  for (const owner of [0, 1]) {
    const g = duel(owner, 14, 25)
    keyDown(g, keys[owner][4])
    advance(g, 50)
    assert.equal(g.finisherChoice.moves[2].name, 'Sashay, Purée!')
    assert.ok(chooseFinisher(g, owner, 2))
    const cues = []
    g.noise = (sound, hero, level) => {
      if (sound === 'hurt') {
        assert.equal(hero, g.roster[1-owner])
        cues.push(level)
      } else if (['blender','decisive','fizz','toast'].includes(sound)) cues.push(sound)
    }
    advance(g, 1100)
    assert.deepEqual(cues, ['heavy','blender','heavy','finish','decisive','fizz','toast'])
    assert.equal(g.winner, owner)
  }
})

test('all finishers require a single explicit choice by the correct player', () => {
  for (const owner of [0, 1]) for (let hero = 0; hero < cast.length; hero++) {
    for (let option = 0; option < 3; option++) {
      const g = duel(owner, hero, hero === 6 ? 20 : 25)
      keyDown(g, keys[owner][4])
      advance(g, 50)
      assert.equal(g.phase, 'selecting')
      const first = cast[hero].first
      assert.deepEqual(Array.from(g.finisherChoice.moves, m => m.name), Array.from(clips.slice(first, first + 3), m => m.name))
      assert.equal(g.finisherChoice.owner, owner)
      assert.equal(g.held.size, 0)
      const frozen = g.time
      keyDown(g, keys[1-owner][5])
      advance(g, 120 * 90)
      assert.equal(g.time, frozen)
      assert.equal(g.fighters[1-owner].hp, 15)
      assert.equal(g.finale, null)
      assert.equal(g.score[owner], 0)
      assert.equal(chooseFinisher(g, 1-owner, option), false)
      for (const invalid of [null, -1, 3, 1.5, '0']) assert.equal(chooseFinisher(g, owner, invalid), false)
      assert.equal(chooseFinisher(g, owner, option), true)
      assert.equal(chooseFinisher(g, owner, option), false)
      assert.equal(g.finale.id, first + option)
      assert.equal(g.finale.victim, g.roster[1-owner])
      assert.equal(g.phase, 'finishing')
      assert.equal(g.fighters[1-owner].hp, 0)
      assert.equal(g.finisherChoice, null)
      completeFinisher(g)
      assert.equal(g.winner, first + option === 18 ? -1 : owner)
      advance(g, 300)
      assert.equal(g.phase, 'fight')
      assert.equal(g.finisherChoice, null)
    }
  }
})

// Run the actual scene timelines without WebGL. Record the draw calls that
// depend on the defeated fighter's identity, team and projected mouth.
function cinematic(roster, movieId) {
  const section = (from, to) => html.slice(html.indexOf(from), html.indexOf(to, html.indexOf(from)))
  const events = []
  const noop = () => {}
  return vm.runInNewContext(`
    const { min, max, cos, sin, PI, hypot } = Math
    const tau = 2*PI, sides = [-1,1]
    const beat = (t,k,w) => (1+cos(PI*min(1,Math.abs(t-k)/w)))/2
    const ramp = (t,a,b) => ease((t-a)/(b-a))
    const span = (t,a,b,c,d) => ramp(t,a,b)*(1-ramp(t,c,d))
    const add = (a,b) => a.map((v,i)=>v+b[i])
    const mix = (a,b,u) => a.map((v,i)=>v+(b[i]-v)*u)
    const linear = (t,a,b) => clamp((t-a)/(b-a),0,1)
    ${combat}
    ${section('function currentClip()', 'let angle = 0.033')}
    ${section('const shellOffset =', '// Cinder II.')}
    ${section('function legionShot(', '// Pools stay')}
    ${section('function legionFire(', 'function legionCatapult(')}
    ;({currentClip, brood, legionFire, events})
  `, {
    game: {roster}, movieId, movie: true, movieTime: 0, events,
    hatchColors: cast.map(() => [0,0,0]), legionColors: [{trim:1}, {trim:2}],
    ivory: 0, coral: 0, ball: noop, spike: noop, pixels: noop, spray: noop,
    lightAt: noop, voxel: noop, impactBlood: noop, roastPlatter: noop,
    inferno: () => events.push('fire'),
    roastApple: mouth => events.push(mouth),
    hatchling: (pos, side, age, hero, team) => events.push([side,hero,team])
  })
}

test('both eggs follow Cinder’s opponent and hatch and disappear independently', () => {
  for (const owner of [0,1]) for (let hero=0; hero<cast.length; hero++) {
    const g = match()
    g.roster = owner ? [hero,0] : [0,hero]
    startRound(g,true)
    g.fighters[1-owner].hp = 25
    keyDown(g,keys[owner][4])
    advance(g,50)
    assert.ok(chooseFinisher(g,owner,0))
    const {currentClip, brood, events} = cinematic(g.roster,0)
    assert.equal(currentClip().victim,hero)
    for (const [t, sides] of [[5.64,[-1]], [6.4,[-1,1]], [7.24,[1]], [8.09,[]]]) {
      events.length = 0
      const shot = {}
      brood(shot,t,{rig:{}},{hero:g.finale.victim,rig:{eyes:{}}},g.finale)
      shot.fx()
      assert.deepEqual(events,sides.map(side=>[side,hero,1-owner]))
    }
  }
  assert.equal(cinematic([6,7],0).currentClip().victim,7)
})

test('Achilles Barbecue extinguishes the flames and serves the actual rival, including after a seek', () => {
  for (const owner of [0,1]) {
    const scene = cinematic(owner ? [7,10] : [10,7],42)
    const clip = scene.currentClip()
    assert.equal(clip.owner,owner)
    assert.equal(clip.victim,7)
    const mouth = [2.1,0.98,1.19]
    for (const time of [9.1,6.46,9.1]) {
      const shot = {}, rival = {hero:clip.victim,rig:{mouth}}
      scene.events.length = 0
      scene.legionFire(shot,time,{},rival,clip)
      shot.fx()
      assert.equal(rival.charred,time>8)
      if(time>8) assert.deepEqual(scene.events,[mouth])
      else assert.ok(scene.events.includes('fire'))
    }
  }
  assert.equal(cinematic([10,10],42).currentClip().victim,1)
})

test('special hits and skips open the menu only after impact', () => {
  for (const runToEnd of [false, true]) {
    const g = duel(1, 4, 12)
    keyDown(g, keys[1][6])
    advance(g, 80)
    assert.equal(g.phase, 'special')
    if (runToEnd) advance(g, 650)
    else completeSpecial(g)
    assert.equal(g.phase, 'selecting')
    assert.equal(g.finisherChoice.owner, 1)
    assert.equal(g.fighters[0].hp, 0)
    assert.ok(chooseFinisher(g, 1, 2))
    assert.equal(g.finale.id, 18)
    assert.equal(g.finale.impact, 0)
  }
})

test('higher health, misses, simultaneous hits and exact draws keep their normal rules', () => {
  const g = duel(0, 0, 26)
  keyDown(g, keys[0][4])
  advance(g, 80)
  assert.equal(g.phase, 'fight')
  assert.equal(g.fighters[1].hp, 16)
  g.fighters[0].x = -3.7
  g.fighters[1].x = 3.7
  g.fighters[1].hp = 8
  keyDown(g, keys[0][5])
  advance(g, 140)
  assert.equal(g.phase, 'fight')
  for (const [a,b,phase,owner] of [[10,10,'between'], [15,15,'fight'], [20,15,'selecting',0], [14,20,'selecting',1]]) {
    const h = duel(0, 0, b)
    h.fighters[0].hp = a
    for(const i of [0,1]) keyDown(h,keys[i][4])
    advance(h,50)
    assert.equal(h.phase,phase)
    assert.equal(h.finisherChoice?.owner,owner)
  }
})

test('a timed guard deflects once, preserves low HP and opens a counter', () => {
  for (let owner of [0, 1]) for (let hero = 0; hero < cast.length; hero++) {
    for (const [move, lead] of [[4, hero === 10 ? 32 : 5], [5, 54], [2, 58]]) {
      const g = duel(owner, hero, 12)
      keyDown(g, keys[owner][move])
      advance(g, lead)
      keyDown(g, keys[1-owner][3])
      advance(g, 15)
      const defender = g.fighters[1-owner]
      assert.equal(g.phase, 'fight')
      assert.equal(defender.hp, 12)
      assert.equal(defender.perfectWindow, 0)
      assert.ok(g.fighters[owner].stun > 0)
      assert.ok(g.fx.some(e => e.type === 'deflect'))
      assert.ok(!g.fx.some(e => e.type === 'blood'))
      g.held.clear()
      advance(g, 10)
      keyDown(g, keys[1-owner][3])
      assert.equal(defender.perfectWindow, 0)
    }
  }
})

test('sustained guard and guarded specials keep chip damage', () => {
  const g = duel(0, 0, 16)
  keyDown(g, keys[1][3])
  advance(g, 30)
  keyDown(g, keys[0][4])
  advance(g, 30)
  assert.equal(g.phase, 'selecting')
  assert.equal(g.fighters[1].hp, 15)
  const h = duel(0, 4, 100)
  keyDown(h, keys[0][6])
  advance(h, 41)
  keyDown(h, keys[1][3])
  advance(h, 15)
  assert.equal(h.phase, 'special')
  completeSpecial(h)
  assert.equal(h.fighters[1].hp, 96)
})

test('Donny has a weak punch, a long ranged can, and a five-second special', () => {
  for (const slot of [0, 1]) {
    for (const [move, gap, damage] of [[4,4,5], [4,5,0], [5,6.3,20], [5,7,0], [2,4,18], [6,4,26], [6,7,0]]) {
      const g = duel(slot, 6, 200)
      for (const p of g.fighters) p.x = -p.s * gap / 2
      keyDown(g, keys[slot][move])
      advance(g, 90)
      if (move === 6) {
        assert.equal(g.special.clip.id, 27)
        assert.equal(clips[27].duration, 5)
        assert.equal(g.special.clip.contact, damage ? 'hit' : 'miss')
        advance(g, 608)
      }
      assert.equal(g.fighters[1-slot].hp, 200 - damage)
    }
  }
})

test('Astra, Faris and Nyx land at range on either side, miss outside range and apply a single hit', () => {
  for (const slot of [0, 1]) for (const hero of [7, 8, 9]) {
    const specialRange = [5.6, 5.51, 5.38][hero-7]
    for (const [move, gap, damage] of [[4,4,10],[4,5,0],[5,6.5,20],[5,7,0],[2,4,18],[6,specialRange,27],[6,specialRange+0.01,0]]) {
      const g = duel(slot, hero, 200)
      for (const p of g.fighters) p.x = -p.s * gap / 2
      const events = []
      g.noise = kind => events.push(kind)
      keyDown(g, keys[slot][move])
      advance(g, 90)
      if (move === 6) {
        assert.equal(g.special.clip.id, cast[hero].special)
        assert.equal(clips[g.special.clip.id].duration, 5)
        assert.equal(g.special.clip.contact, damage ? 'hit' : 'miss')
        advance(g, 608)
        const impact = ['skewer', 'piston', 'rake'][hero-7]
        assert.equal(events.filter(kind => kind === impact).length, damage ? (hero === 9 ? 2 : 1) : 0)
      }
      assert.equal(g.fighters[1-slot].hp, 200-damage)
    }
  }
})

test('Nyx chases the dot, grooms before the brawl and licks her paw after the special', () => {
  const { first, special } = cast.find(f => f.name === 'Nyx')
  const cues = (i, sound) => Array.from(clips[i].beats).filter(([, kind]) => kind === sound).map(([at]) => at)
  assert.ok(cues(first, 'dot').at(-1) < cues(first, 'rake')[0])
  assert.equal(cues(first, 'rake').length, 12)
  assert.ok(cues(first+1, 'lick').at(-1) < cues(first+1, 'kapow')[0])
  assert.ok(cues(first+1, 'yowl').length >= 3)
  assert.ok(cues(special, 'rake').at(-1) < cues(special, 'lick')[0])
})

test('Fan-Fucking-Tastic pulls half the seats, launches the same fans and clears them on impact', () => {
  const { fanFormation, fanParade } = vm.runInNewContext(`
    const { min, max, sin, cos, PI } = Math, tau = 2*PI
    const linear = (t,a,b) => Math.min(1, Math.max(0, (t-a)/(b-a)))
    const ramp = (t,a,b) => { const u=linear(t,a,b); return u*u*(3-2*u) }
    ${html.slice(html.indexOf('const add = (a, b, k = 1)'), html.indexOf('function unit(a)'))}
    ${html.slice(html.indexOf('const FAN_PULL ='), html.indexOf('const fanGusts ='))}
    ${html.slice(html.indexOf('function fanFormation('), html.indexOf('let nyxFans'))}
    ;({fanFormation,fanParade})
  `)
  const clip = clips[cast.find(f => f.name === 'Nyx').first+2]
  const cues = sound => Array.from(clip.beats).filter(([,kind]) => kind === sound).map(([at]) => at)
  const pull = cues('fanGust')[0], loaded = cues('gulp')[0]
  const launch = cues('fanRush')[0], impact = cues('kaboom')[0]
  assert.ok(cues('scream').filter(at => at >= pull && at < loaded).length >= 2)
  assert.equal(cues('evaporate')[0], impact)
  for (const count of [1620, 102, 51]) {
    const seats = Array.from({length: count}, (_, i) => ({origin: [i/count, 3, -8]}))
    const formation = fanFormation(count)
    const at = t => fanParade(seats, formation, t, [-4,2,0], [5,2,0])
    const half = Math.floor(count/2)
    const gathering = at((pull+loaded)/2).riders
    assert.ok(gathering.size > 0 && gathering.size < half)
    const packed = at(loaded).riders
    assert.equal(packed.size, half)
    assert.ok([...packed.values()].every(r => r === null))
    const flying = at(launch + (impact-launch)*0.75)
    assert.deepEqual([...flying.riders.keys()], [...packed.keys()])
    assert.ok(flying.front[0] - flying.tail[0] > 6)
    for (const [idx, fan] of flying.riders) {
      assert.ok(idx >= 0 && idx < count)
      assert.ok(fan.zoom > 0 && [...fan.pos,fan.angle].every(Number.isFinite))
    }
    assert.deepEqual(at(impact).riders, packed)
    assert.equal(at(0).riders.size, 0)
    assert.deepEqual(at((pull+loaded)/2).riders, gathering)
  }
})

test('the chase, stomp sequence, orbit and taunt follow the cinematic clock', () => {
  const cues = (i, name) => Array.from(clips[i].beats).filter(([, kind]) => kind === name)
  assert.equal(clips[28].duration, 6)
  assert.equal(cues(28, 'skewer').length, 6)
  assert.equal(cues(29, 'crush').length, 10)
  assert.equal(clips[29].duration - cues(29, 'orbit')[0][0], 2)
  const [line] = cues(30, 'taunt')
  assert.ok(line[0] > cues(30, 'scream').at(-1)[0])
  assert.ok(clips[30].duration - line[0] > 1.75)
})

test('Faris hits the selected rival on both wheel passes and fires the full camel volley', () => {
  const { ride, driveX, frontAt, rearAt, saddleHits } = vm.runInNewContext(
    simulation + ';({ ride, driveX, frontAt, rearAt, saddleHits })')
  for(const [t,axle] of [[frontAt,ride.axle],[rearAt,-ride.axle]]) {
    assert.ok(Math.abs(driveX(t)+axle-ride.victim)<1e-8)
  }
  assert.deepEqual(Array.from(clips.slice(32,35), c=>c.name),
    ['Hump Day Massacre','Smoke This, Bitch','Rich Prick Hit & Run'])
  for(const owner of [0,1]) for(const option of [0,2]) {
    const g = duel(owner,8,25)
    keyDown(g,keys[owner][4])
    advance(g,50)
    assert.ok(chooseFinisher(g,owner,option))
    assert.equal(cinematic(g.roster,32+option).currentClip().victim,g.finale.victim)
    const sounds=[]
    g.noise=(name,hero,kind)=>sounds.push([name,hero,kind])
    advance(g,Math.ceil((g.finale.impact+clips[g.finale.id].duration)*120)+2)
    const times=name=>sounds.filter(e=>e[0]===name).map(e=>e[2])
    assert.equal(g.winner,owner)
    if(option===0) {
      assert.deepEqual(times('rifle'),Array.from(saddleHits,h=>h.at-0.058))
    } else {
      assert.deepEqual(times('crush'),[frontAt,rearAt])
      assert.equal(times('cashRain').length,2)
    }
    assert.equal(times('hurt').filter(level=>level==='finish').length,1)
  }
})

test('Donny’s named finishers and the phone call follow the in-game timeline', () => {
  assert.deepEqual(Array.from(clips.slice(24, 27), x => x.name), ['Donny Butt', 'Ballroom Donny', 'Tantrum'])
  const g = duel(0, 6, 20)
  keyDown(g, keys[0][4])
  advance(g, 40)
  assert.ok(chooseFinisher(g, 0, 2))
  const heard = []
  g.noise = kind => {
    if (['call', 'whistle', 'boom'].includes(kind)) heard.push([kind, g.finale.elapsed])
  }
  advance(g, 120 * 12)
  assert.deepEqual(heard.map(([kind]) => kind), ['call', 'whistle', 'boom'])
  assert.ok(Math.abs(heard[1][1] - heard[0][1] - 2.08 - 1) < 1/120)
  assert.ok(Math.abs(heard[2][1] - heard[1][1] - 1.2) < 1/120)
})

const {newRumble, resetRumble, tickRumble, rumbleInput, releaseRumble, labGap,
  labTarget, rumblePose, LAB_RADIUS, LIMIT, MAX_HP, STEP} = vm.runInNewContext(simulation+
  ';({newRumble,resetRumble,tickRumble,rumbleInput,releaseRumble,labGap,labTarget,rumblePose,LAB_RADIUS,LIMIT,MAX_HP,STEP})')

function runLab(r,n){
  for(let step=0;step<n;step++)tickRumble(r)
}

test('between-tick rendering interpolates joints without editing the simulation',()=>{
  const g=duel(0,0,200), p=g.fighters[0]
  keyDown(g,keys[0][0])
  advance(g,5)
  const start=p.x,bank=p.motion.bank
  sampleMotion(g)
  tick(g)
  const snapshot=JSON.stringify(p)
  const frame=motionFrame(g,0.5), view=frame.fighters[0]
  assert.ok(Math.abs(view.x-(start+p.x)/2)<1e-9)
  assert.ok(Math.abs(view.motion.bank-(bank+p.motion.bank)/2)<1e-9)
  assert.notEqual(view.feet[0],p.feet[0])
  assert.equal(JSON.stringify(p),snapshot)
  g.hold=0.05
  assert.equal(motionFrame(g,0.5),g)
  g.hold=0
  g.paused=true
  assert.equal(motionFrame(g,0.5),g)
  startRound(g,true)
  assert.equal(motionFrame(g,0.1).fighters[0],g.fighters[0])
})

test('Rumble acceleration is radial and the first rendered sidestep is finite',()=>{
  function speeds(mask){
    const r=newRumble()
    r.roles=['human','human','off','off'];resetRumble(r)
    rumbleInput(r,0,mask)
    return Array.from({length:12},()=>{
      sampleMotion(r)
      tickRumble(r)
      const p=motionFrame(r,0.35).fighters[0]
      for(const f of p.feet)assert.ok(Object.values(f).every(Number.isFinite))
      return Math.hypot(p.vx,p.vz)
    })
  }
  const straight=speeds(1),diagonal=speeds(1|256)
  assert.ok(straight.every((v,i)=>Math.abs(v-diagonal[i])<1e-8))
  assert.ok(straight[7]>cast[0].speed*1.15)
})

test('a pure sidestep plants one foot without adding forward travel',()=>{
  const r=newRumble()
  r.roles=['human','human','off','off']
  // Match walk speeds so the line between the players stays horizontal.
  r.roster[1]=r.roster[0]
  resetRumble(r)
  const [p,q]=r.fighters
  Object.assign(p,{x:-3,z:0,yaw:0})
  Object.assign(q,{x:3,z:0,yaw:Math.PI})
  for(const id of [0,1])rumbleInput(r,id,256)
  let lifted=false
  for(let k=0;k<60;k++){
    const before=p.feet.map(f=>p.z+f.z)
    runLab(r,1)
    for(const foot of p.feet){
      assert.ok(Math.abs(foot.x)<1e-8)
      lifted||=foot.lift>0.25
    }
    if(p.stepping){
      const i=1-p.stepping.i
      assert.ok(Math.abs(p.z+p.feet[i].z-before[i])<1e-8)
    }
  }
  assert.ok(lifted)
  for(const id of [0,1])rumbleInput(r,id,0)
  runLab(r,100)
  for(const foot of p.feet)assert.ok(Math.abs(foot.z)<0.03)
})

test('double taps dash, holds do not retrigger, and guard brakes the dash',()=>{
  for(const side of [0,1]){
    const g=duel(side,0,200), p=g.fighters[side], key=keys[side][side]
    const start=p.x
    keyDown(g,key)
    advance(g,6)
    keyDown(g,key)
    assert.equal(p.dash,0)
    g.held.delete(key)
    keyDown(g,key)
    advance(g,14)
    assert.ok(p.dash>0&&p.dashLock>0)
    assert.ok((start-p.x)*p.s>1.23)
    keyDown(g,keys[side][3])
    advance(g,1)
    assert.ok(p.guard)
    assert.equal(p.dash,0)
    g.held.clear()
    advance(g,3)
    keyDown(g,key)
    g.held.clear()
    keyDown(g,key)
    assert.equal(p.dash,0)
    g.held.clear()
    advance(g,90)
    keyDown(g,key)
    assert.equal(p.dash,0)
  }
})

test('a successful deflection accepts a quick counter while guard is held',()=>{
  const g=duel(0,0,200)
  g.fighters[0].x=-1.87
  keyDown(g,keys[0][4]);advance(g,5)
  keyDown(g,keys[1][3]);advance(g,10)
  const [attacker,defender]=g.fighters
  assert.ok(defender.riposte>0&&attacker.stun>0)
  keyDown(g,keys[1][4]);advance(g,11)
  assert.ok(defender.attack?.counter)
  assert.equal(defender.riposte,0)
  advance(g,21)
  assert.equal(attacker.hp,190)
  assert.equal(defender.hp,200)
  advance(g,69)
  assert.ok(defender.guard)
  keyDown(g,keys[1][4]);advance(g,35)
  assert.equal(defender.attack,null)
})

test('only a clean quick hit opens the early heavy or wild follow-up',()=>{
  for(const move of [2,5])for(const state of ['hit','guard','miss']){
    const g=duel(0,15,200),[a,b]=g.fighters
    if(state==='miss')b.x=4.3
    if(state==='guard'){keyDown(g,keys[1][3]);advance(g,30)}
    keyDown(g,keys[0][4])
    advance(g,22)
    keyDown(g,keys[0][move])
    while(g.t< (state==='guard'?0.59:0.34))advance(g,1)
    assert.equal(a.attack?.kind,state==='hit'?(move===2?'wild':'heavy'):'jab')
    if(state==='hit'){
      advance(g,88)
      assert.equal(a.hitCount,2)
      assert.equal(b.hp,move===2?172:170)
    }
  }
})

test('a rumble dash follows either input source and normalizes diagonal direction',()=>{
  for(const source of ['phone','keyboard']){
    const r=newRumble()
    r.roles=['human','human','off','off'];resetRumble(r)
    const p=r.fighters[0]
    const diagonal=1|256
    rumbleInput(r,0,diagonal,source)
    runLab(r,4)
    rumbleInput(r,0,0,source);rumbleInput(r,0,diagonal,source)
    const {x,z}=p
    assert.ok(p.dash>0)
    assert.ok(Math.abs(Math.hypot(p.dashX,p.dashZ)-1)<1e-6)
    runLab(r,15)
    assert.ok(x-p.x>0.88&&Math.abs(x-p.x-(p.z-z))<1e-6)
    const {dash}=p
    r.paused=true;runLab(r,80)
    assert.equal(p.dash,dash)
  }
})

test('expanded duel limits and free movement in a twice-wide arena',()=>{
  const g=duel(0,0,200)
  keyDown(g,keys[0][0]);keyDown(g,keys[1][1])
  advance(g,300)
  assert.deepEqual(Array.from(g.fighters,p=>p.x),[-6,6])
  assert.equal(LAB_RADIUS,LIMIT*2)
  const r=newRumble()
  r.roles=['human','human','off','human']
  resetRumble(r)
  const [a,b,c,d]=r.fighters
  const {x,z}=a
  rumbleInput(r,0,128,'keyboard')
  rumbleInput(r,0,1)
  rumbleInput(r,2,16)
  rumbleInput(r,3,256)
  runLab(r,50)
  assert.ok(a.z<z&&a.x<x)
  assert.ok(Math.abs(a.z-z-(a.x-x))<0.001)
  assert.equal(c.hp,0)
  assert.equal(c.attack,null)
  assert.equal(d.mask,256)
  assert.equal(b.mask,0)
  rumbleInput(r,0,0)
  assert.equal(a.mask,128)
  runLab(r,620)
  for(const p of [a,d])assert.ok(Math.abs(Math.hypot(p.x,p.z)-LAB_RADIUS)<1e-5)
  releaseRumble(r);r.paused=true
  const time=r.t
  runLab(r,5)
  assert.equal(r.t,time)
  assert.equal(a.mask|d.mask,0)
  r.roles=['human','off','off','off']
  assert.equal(resetRumble(r),false)
})

test('Rumble eliminates only the nearest foe, disallows dead input, and ends on the last knockout',()=>{
  const r=newRumble()
  r.roles=['human','human','human','off']
  resetRumble(r)
  const [a,b,c]=r.fighters
  Object.assign(a,{x:0,z:0,yaw:Math.PI/2})
  Object.assign(b,{x:0,z:3.71,hp:1})
  Object.assign(c,{x:7,z:0})
  assert.equal(labTarget(r,a),b)
  rumbleInput(r,0,16);runLab(r,45)
  assert.equal(b.hp,0)
  assert.equal(r.phase,'fight')
  assert.equal(labTarget(r,a),c)
  assert.ok(r.stains[0].z>1&&Math.abs(r.stains[0].x)<0.01)
  rumbleInput(r,1,32)
  assert.equal(b.mask,0)
  assert.equal(c.hp,MAX_HP)
  Object.assign(c,{x:3.76,hp:1})
  rumbleInput(r,0,64);runLab(r,140)
  assert.equal(r.phase,'selecting')
  assert.equal(r.winner,0)
  assert.equal(r.finisherChoice.rival,2)
  assert.ok(chooseFinisher(r,0,2))
  assert.equal(r.finale.victim,c.hero)
  completeFinisher(r)
  assert.equal(r.phase,'over')
  resetRumble(r)
  assert.equal(r.winner,null)
  assert.equal(r.finale,null)
  assert.equal(r.fighters[1].hp,MAX_HP)
})

test('all 51 Rumble finishers use the last KO and keep the winner in any seat',()=>{
  const ids=new Set()
  for(let hero=0;hero<cast.length;hero++)for(let move=0;move<3;move++){
    const r=newRumble()
    const winner=(hero+move)%4, rival=(winner+2)%4
    r.roles.fill('human')
    r.roster[winner]=hero
    r.roster[rival]=(hero+4)%cast.length
    resetRumble(r)
    const events=[]
    r.noise=kind=>events.push(kind)
    for(const p of r.fighters)if(p.i!==winner&&p.i!==rival)p.hp=0
    Object.assign(r.fighters[winner],{x:0,z:0,yaw:0})
    Object.assign(r.fighters[rival],{x:3.75,z:0,hp:1})
    rumbleInput(r,winner,16);runLab(r,72)
    assert.equal(r.phase,'selecting',cast[hero].name)
    assert.equal(r.finisherChoice.owner,winner)
    assert.equal(r.finisherChoice.rival,rival)
    assert.ok(r.fighters.every(p=>p.mask===0))
    assert.equal(chooseFinisher(r,rival,move),false)
    assert.equal(chooseFinisher(r,winner,3),false)
    const now=r.t
    runLab(r,18)
    assert.equal(r.t,now)
    assert.ok(chooseFinisher(r,winner,move))
    assert.equal(chooseFinisher(r,winner,move),false)
    const id=cast[hero].first+move
    assert.equal(r.finale.id,id)
    ids.add(id)
    assert.equal(r.finale.victim,r.roster[rival])
    r.paused=true;runLab(r,36)
    assert.equal(r.finale.elapsed,0)
    r.paused=false;runLab(r,Math.ceil(clips[id].duration/STEP)+1)
    assert.equal(r.phase,'over')
    assert.equal(r.winner,winner)
    assert.equal(r.finale,null)
    assert.ok(r.fighters[winner].hp>0)
    assert.ok(events.includes('signature'))
    assert.equal(events.filter(k=>k==='end').length,1)
  }
  assert.equal(ids.size,51)
})

test('Rumble resolves simultaneous lethal hits as a draw and respects a fresh guard',()=>{
  const r=newRumble()
  r.roles=['human','human','off','off']
  for(const guard of [true,false]){
    resetRumble(r)
    const [a,b]=r.fighters
    a.hp=b.hp=1;a.x=-1.85;b.x=1.85
    rumbleInput(r,0,16)
    if(guard)runLab(r,8)
    rumbleInput(r,1,guard?8:16)
    runLab(r,38)
    if(guard){
      assert.equal(a.hp+b.hp,2)
      assert.ok(a.stun>0)
    }else{
      assert.equal(r.phase,'over')
      assert.equal(r.winner,-1)
    }
  }
})

test('three and four CPUs fight to completion, with legal distances and finite poses',()=>{
  for(const size of [3,4]){
    const r=newRumble()
    r.roles=['cpu','cpu',size===4?'cpu':'off','cpu']
    resetRumble(r)
    for(let i=0;i<120/STEP&&r.phase==='fight';i++){
      tickRumble(r)
      if(i%100!==0)continue
      const alive=r.fighters.filter(p=>p.hp>0)
      for(const p of alive){
        assert.ok(Math.hypot(p.x,p.z)<=LAB_RADIUS+1e-5)
        const [pose]=rumblePose(r,p)
        assert.ok(Number.isFinite(pose.x+pose.y+p.yaw))
        for(const q of alive)if(p!==q)assert.ok(labGap(p,q)>3.12)
      }
    }
    if(r.winner>=0){
      assert.equal(r.phase,'finishing')
      assert.equal(r.finale.owner,r.winner)
      assert.equal(r.finisherChoice,null)
      runLab(r,Math.ceil(clips[r.finale.id].duration/STEP)+1)
    }
    assert.equal(r.phase,'over')
    assert.ok(r.fighters.filter(p=>p.hp>0).length<=1)
  }
})

