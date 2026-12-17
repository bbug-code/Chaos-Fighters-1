'use strict'
const $=id=>document.getElementById(id)
const pad=$('pad'),pointers=new Map(),buttons=[...pad.querySelectorAll('[data-key]')]
const device=/iPhone|iPod/.test(navigator.userAgent)?'iPhone':
  /iPad/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1?'iPad':
  /Android/.test(navigator.userAgent)?'Android':'Browser'
function readInvite(){
  const invite=new URLSearchParams(location.hash.slice(1)).get('pair')
  try{if(location.hash)history.replaceState(null,'',location.pathname)}catch{}
  return invite
}
let token=readInvite()
let ticket='',pin='',socket=null,connected=false,seq=0,mask=0,phase='',action='',attempt=0
let timeout=0,wake=null,lastHealth=0,lastUpdate=0,lastInput=0
const cacheKey='gladiator-pad'
try{if(!token)ticket=sessionStorage.getItem(cacheKey)||''}catch{}
function remember(value){
  ticket=value
  try{if(value)sessionStorage.setItem(cacheKey,value);else sessionStorage.removeItem(cacheKey)}catch{}
}
function text(id,value){
  if($(id).textContent!==String(value))$(id).textContent=value
}
function joinScreen(title,info,manual){
  hideFinishers()
  if($('settings').open)$('settings').close()
  $('deck').hidden=true;$('connect').hidden=false
  text('headline',title);text('joinInfo',info)
  $('manual').hidden=!manual;$('reset').hidden=manual
}
function send(data){
  if(socket?.readyState===1&&socket.bufferedAmount<16384)socket.send(JSON.stringify(data))
}
function snapshot(){
  if(!connected)return
  lastInput=performance.now()
  send({type:'input',seq:++seq,mask})
}
function updateMask(){
  let next=0
  for(const bit of pointers.values())next|=bit
  if(next===mask)return
  mask=next
  for(const b of buttons)b.classList.toggle('held',!!(mask&(1<<Number(b.dataset.key))))
  snapshot()
}
function release(){
  pointers.clear();updateMask()
}
function buzz(ms){
  if(navigator.vibrate&&$('vibe').checked)navigator.vibrate(ms)
}
function hitTest(e){
  const b=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-key]')
  let bit=b?1<<Number(b.dataset.key):0
  // Slide one thumb between arrows to run diagonally while attacking.
  if(pad.classList.contains('rumble')&&(!b||b.closest('.move'))&&bit!==8){
    const rect=pad.querySelector('.move').getBoundingClientRect()
    const x=(e.clientX-rect.left)/rect.width-0.5,y=(e.clientY-rect.top)/rect.height-0.5
    if(Math.abs(x)<=0.5&&Math.abs(y)<=0.5){
      bit=(Math.abs(x)>0.162?(x<0?1:2):0)|(Math.abs(y)>0.162?(y<0?128:256):0)
    }
  }
  if(bit&&pointers.get(e.pointerId)!==bit)buzz(9)
  pointers.set(e.pointerId,bit)
  updateMask()
}
pad.onpointerdown=e=>{
  if(phase!=='fight'||!connected||e.button!==0)return
  e.preventDefault();pad.setPointerCapture(e.pointerId);hitTest(e)
}
pad.onpointermove=e=>{if(pointers.has(e.pointerId))hitTest(e)}
pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=e=>{
  pointers.delete(e.pointerId);updateMask()
}
pad.oncontextmenu=e=>e.preventDefault()
window.addEventListener('blur',release)
window.addEventListener('orientationchange',release)
function command(a){
  if(!connected||!a)return
  if(phase==='selecting' || (a==='skip' && performance.now()<skipLock))return
  release();send({type:'control',action:a});buzz(12)
}
for(const b of document.querySelectorAll('#interlude [data-command]'))b.onclick=()=>command(b.dataset.command)
const popup=$('finisherPopup'), moves=$('finishers'), moveButtons=[...moves.children]
let pendingMove=0,skipLock=0
function hideFinishers(){
  clearTimeout(pendingMove)
  pendingMove=0
  moves.hidden=true
  if(!popup.hasAttribute('open'))return
  if(popup.close)popup.close()
  else popup.removeAttribute('open')
  $('deck').removeAttribute('inert')
}
function showFinishers(s){
  const choosing=Array.isArray(s.moves)&&s.moves.length===3
  const fresh=!popup.hasAttribute('open')
  if(fresh){
    release()
    if($('settings').open)$('settings').close()
    popup.querySelector('use').setAttribute('href','#crest'+(s.chooserHero??s.hero))
    text('finishPlayer','Player '+(s.chooser+1)+' · '+(s.chooserName||s.name))
    text('finishTitle',choosing?'Choose your finisher':'Opponent choosing a finisher')
    text('finishHint',choosing?'Tap a move to finish the round.':'Watch the arena. Your controls will return automatically.')
    moves.hidden=!choosing
    if(choosing)moveButtons.forEach((button,i)=>{
      const move=s.moves[i]
      button.querySelector('span').textContent=move.name
      button.querySelector('small').textContent=move.seconds+' SEC'+(move.id===18&&!s.rumble?' · DRAW':'')
      button.disabled=false
      button.classList.remove('picked')
    })
    // Top layer on current mobile browsers, a fixed overlay on older ones.
    if(typeof popup.showModal==='function')popup.showModal()
    else popup.setAttribute('open','')
    $('deck').setAttribute('inert','')
    $('finishTitle').focus({preventScroll:true})
    if(choosing)buzz(65)
  }
}
popup.oncancel=e=>e.preventDefault()
for(const button of moveButtons)button.onclick=()=>{
  if(!connected||phase!=='selecting'||moves.hidden||pendingMove)return
  release()
  skipLock=performance.now()+700
  button.classList.add('picked')
  moveButtons.forEach(b=>b.disabled=true)
  text('finishHint','Sending '+button.querySelector('span').textContent+'…')
  send({type:'control',action:button.dataset.command})
  buzz(24)
  // The host changing phase acknowledges a choice. On a slow link allow
  // another tap without guessing a move or dismissing the prompt.
  pendingMove=setTimeout(()=>{
    pendingMove=0
    button.classList.remove('picked')
    moveButtons.forEach(b=>b.disabled=false)
    text('finishHint','Waiting for the game. Tap a move to retry.')
  },1400)
}
$('pause').onclick=()=>command('pause')
$('go').onclick=()=>command(action)
$('menu').onclick=()=>{
  release()
  if(['fight','special','finishing'].includes(phase))command('pause')
  $('settings').showModal()
}
$('return').onclick=()=>$('settings').close()
$('vibeRow').hidden=!navigator.vibrate
async function stayAwake(){
  if(!connected||document.hidden||wake)return
  text('wakeStatus','Keep this page open and the screen awake during play.')
  if(!navigator.wakeLock)return
  try{
    wake=await navigator.wakeLock.request('screen')
    wake.addEventListener('release',()=>{wake=null;text('wakeStatus','Keep your screen awake during play.')})
    text('wakeStatus','Screen stays awake while connected.')
  }catch{}
}
document.addEventListener('pointerdown',stayAwake)
function show(s,ms){
  if(phase!==s.phase){
    if(phase==='paused'&&$('settings').open)$('settings').close()
    release();phase=s.phase
    text('return',phase==='paused'?'Back to pause menu':'Back to gamepad')
  }
  if(phase==='menu'){
    lastUpdate=performance.now()
    joinScreen('Main menu','Pick a battle mode on the computer. Your phone is connected.',false)
    return
  }
  if(!lastUpdate)lastHealth=s.hp
  if(lastHealth>s.hp)buzz(lastHealth-s.hp>=18?48:24)
  lastHealth=s.hp;lastUpdate=performance.now()
  $('deck').hidden=false;$('connect').hidden=true
  if(document.body.dataset.hero!==String(s.hero)){
    document.body.dataset.hero=s.hero
    for(const icon of document.querySelectorAll('#bigCrest use,#crest use'))icon.setAttribute('href','#crest'+s.hero)
  }
  const war=s.war
  $('armyPick').hidden=phase!=='ready'||!s.army
  if(!$('armyPick').hidden)for(const [i,b] of [...$('armyPick').children].entries())
    b.setAttribute('aria-pressed',String(i===s.army.index))
  text('name',s.name);text('hp',war?war.count+' troops':s.hp+' HP')
  text('round',s.rumble?'Rumble':war?'Wave '+war.wave:'Round '+s.round)
  text('score',s.rumble?s.alive+' left':war?war.unit:s.score.join(' – '))
  text('latency',ms==null?'Linked':ms+' ms')
  pad.classList.toggle('war',!!war)
  pad.classList.toggle('rumble',!!s.rumble)
  for(const b of buttons) {
    const key=Number(b.dataset.key)
    b.hidden=key>6?!s.rumble:!!war&&(key===2||key===5)
    if(key<2)b.setAttribute('aria-label',key?'Move right':'Move left')
    b.classList.toggle('ordered',!!war&&key===(war.order==='Attack'?4:3))
  }
  text('guard',war?'Defend':'Guard')
  text('quick',war?'Attack':s.quick)
  for(const id of ['wild','heavy'])text(id,s[id])
  text('special',war?war.special:s.cooldown>0?s.cooldown.toFixed(1)+'s':s.special)
  $('warCharge').hidden=!war||war.siege===war.special
  if(war)text('warCharge',war.siege)
  text('chargeLabel',war?(war.loss?'−'+war.loss+' troops':war.order==='Attack'?war.event:'Defend'):s.cooldown>0?s.special:'Special ready')
  $('health').style.transform='scaleX('+s.hp/s.max+')'
  $('power').style.transform='scaleX('+(war?war.progress:Math.max(0,1-s.cooldown/s.limit))+')'
  $('pad').hidden=phase!=='fight';$('interlude').hidden=phase==='fight'
  $('pause').hidden=!['fight','special','finishing'].includes(phase)
  $('matchOptions').hidden=phase!=='paused'&&phase!=='over'
  $('rematch').hidden=phase!=='paused'
  $('rematch').disabled=$('changeCharacter').disabled=s.waiting
  if(phase==='selecting')showFinishers(s)
  else if(popup.hasAttribute('open'))hideFinishers()
  if(phase==='fight')return
  let title,context=s.rumble?'Royal Rumble':'Round '+s.round,button='',hint=''
  action=''
  document.querySelector('.choices').hidden=phase!=='ready'
  if(phase==='ready'){
    title=s.name;context=war?'50 vs 50 · Choose your army':'Choose your fighter';action='ready'
    button=s.ready?'Cancel ready':'Ready to fight'
    hint=s.ready?'Waiting for the other players…':s.rumble?'Move freely with four arrows. Attacks target the nearest fighter.':s.army?s.special+' · Strong against '+s.army.beats:'Turn sideways for two-thumb controls.'
  }else if(phase==='out'){
    title='Eliminated';hint=s.alive+' fighters remaining. Watch the arena.'
  }else if(phase==='selecting'){
    context='Player '+(s.chooser+1)+'  ·  Finisher'
    title=s.moves?'Choose your finisher':'Opponent choosing a finisher'
    hint='Watch the arena'
  }else if(phase==='paused'){
    title='Game paused';action='resume';button='Resume'
    hint=s.waiting?'Reconnecting the other controller…':'Rematch and Change Character reset the score.'
  }else if(phase==='special'||phase==='finishing'){
    context=phase==='special'?'Special attack':'Finisher'
    title=s.clip;button='Skip scene';action='skip'
  }else if(phase==='over'){
    title=s.rumble?(s.winner<0?'Draw':'P'+(s.winner+1)+' wins'):'Match complete'
    context=s.rumble?'Royal Rumble':war?war.count+' survivors':'Final score   '+s.score.join(' – ')
    button=s.ready?'Cancel rematch':'Rematch';action='rematch'
    hint=s.ready?'Waiting for the other players…':''
  }else if(phase==='cinema'){
    title='Cinematics';hint='Return to the duel on the computer.'
  }else{
    title=s.winner<0?'Draw':'Player '+(s.winner+1)+' wins'
    hint='Next round coming up'
  }
  text('caption',title);text('context',context);text('hint',hint);text('go',button)
  $('go').hidden=!button;$('go').disabled=s.waiting
  $('hint').hidden=!hint
}
function reset(info){
  clearTimeout(timeout)
  send({type:'leave'})
  const old=socket;socket=null;old?.close()
  ticket=token=pin=phase='';remember('');connected=false;attempt=0;release()
  wake?.release().catch(()=>{})
  $('pin').value=''
  joinScreen('Pair your phone',info||'Scan a fresh QR code or enter the six digits under it.',true)
}
function connect(){
  clearTimeout(timeout)
  if(document.hidden||socket||(!ticket&&!token&&!pin))return
  const help='Check that both devices are on the same Wi-Fi. If the computer changed networks, scan a new code.'
  joinScreen(ticket?'Reconnecting':'Joining arena',attempt?help:'Keep your phone on the same Wi-Fi as the game.',false)
  let ws
  try{ws=new WebSocket('ws://'+location.host+'/pad')}
  catch{reset('Unable to connect. Open the link in Safari or Samsung Internet and allow local network access.');return}
  socket=ws
  ws.onopen=()=>{
    if(ws!==socket)return
    send(ticket?{type:'resume',ticket}:{type:'pair',token:token||undefined,pin:pin||undefined,device})
  }
  ws.onmessage=e=>{
    if(ws!==socket)return
    const m=JSON.parse(e.data)
    if(m.type==='paired'){
      remember(m.ticket);token=pin='';connected=true;attempt=0;lastUpdate=0
      text('slot','P'+(m.slot+1));stayAwake();snapshot()
    }else if(m.type==='waiting'){
      release();phase='';lastUpdate=0
      joinScreen('Waiting for game','Return to the game on the computer.',false)
    }else if(m.type==='state'&&connected)show(m.data,m.ms)
  }
  ws.onclose=e=>{
    if(ws!==socket)return
    socket=null;connected=false;release()
    if(e.code===4001||e.code===4003||e.code===4004){
      reset(e.code===4004?'Too many tries. Wait one minute and try again.':
        e.code===4003?'Invalid or expired code. Get a new code on the computer.':'Controller disconnected. Pair again to play.')
      return
    }
    joinScreen('Reconnecting',help,false)
    timeout=setTimeout(connect,Math.min(2400,300*2**attempt++))
  }
  ws.onerror=()=>ws.close()
  timeout=setTimeout(()=>{if(socket===ws&&!connected)ws.close()},5000)
}
$('manual').onsubmit=e=>{
  e.preventDefault();pin=$('pin').value.trim()
  if(/^[0-9]{6}$/.test(pin))connect()
}
$('leave').onclick=$('reset').onclick=()=>reset()
function sleep(){
  clearTimeout(timeout);hideFinishers();release();send({type:'sleep'})
  const old=socket;socket=null;connected=false;old?.close()
}
window.addEventListener('pagehide',sleep)
window.addEventListener('pageshow',connect)
// A camera can reopen an existing controller tab by changing only its fragment.
// In that case the browser never reloads this script or fires pageshow.
window.addEventListener('hashchange',()=>{
  const invite=readInvite()
  if(!invite||connected)return
  reset()
  token=invite
  connect()
})
document.addEventListener('visibilitychange',()=>document.hidden?sleep():connect())
setInterval(()=>{
  if(!connected)return
  if(lastUpdate&&performance.now()-lastUpdate>3200){sleep();connect();return}
  // Touch changes go out immediately. Refresh holds at 30 Hz and idle less often.
  if(mask||performance.now()-lastInput>=200)snapshot()
},33)
connect()
