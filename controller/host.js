// Only the loopback game can request a pairing or supply a player's HUD.
export function attachControllers(api) {
  const {game,cast,clips,keys,mode,notify,rumble}=api
  const lab=()=>api.screen()==='rumble'
  const current=()=>lab()?rumble:game
  let capacity=2
  const style=document.createElement('link')
  style.rel='stylesheet'; style.href='/controller/host.css';document.head.append(style)
  const buttons=[0,1].map(i=>{
    const b=document.createElement('button')
    b.id='controller'+i; b.className='phoneButton'
    b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4"/></svg><span>Add controller</span>'
    document.querySelector('#fighter'+i+' .identity .wins').before(b)
    b.onclick=()=>show(i)
    return b
  })
  const panel=document.createElement('dialog')
  panel.id='controllerPairing'
  panel.setAttribute('aria-labelledby','pairTitle')
  panel.innerHTML=`
    <button class="pairClose" aria-label="Close pairing">×</button>
    <div class="pairPlayer"></div>
    <h2 id="pairTitle">Connect a phone</h2>
    <p class="pairInfo"></p>
    <div class="scan" hidden>
      <img alt="Scan with your phone camera" width="212" height="212">
      <p class="pairTime"></p>
      <div class="pairFallback">Or open <strong class="pairURL"></strong> on the phone and enter
        <b class="pairPIN"></b>
      </div>
    </div>
    <button class="pairAction primary" hidden></button>
    <button class="pairRemove secondary" hidden>Remove controller</button>`
  document.body.append(panel)
  const el=q=>panel.querySelector(q)
  let pads=[null,null],ws,active=-1,expiry=0,available=false,retry=0,closed=false
  const masks=[0,0,0,0],ready=[false,false,false,false]
  let lastMode=mode(),lastHero=game.roster.join(),offlineText='Connecting…'
  function send(msg){ if(ws?.readyState===1&&ws.bufferedAmount<32768)ws.send(JSON.stringify(msg)) }
  function updateButtons(unavailable=offlineText){
    offlineText=unavailable
    for(const [i,b] of buttons.entries()){
      const pad=pads[i]
      b.disabled=!available
      b.dataset.online=pad?.online?'yes':pad?'lost':'no'
      const text=!available?unavailable:pad?(pad.online?pad.device+(pad.ms==null?'':' · '+pad.ms+' ms'):'Reconnecting'):'Add controller'
      b.lastElementChild.textContent=text
      b.title='Player '+(i+1)+' · '+text
      b.setAttribute('aria-label',b.title)
    }
  }
  function contents(title,info,action,remove=false){
    el('#pairTitle').textContent=title
    el('.pairInfo').textContent=info
    el('.scan').hidden=true
    el('.pairAction').hidden=!action
    el('.pairAction').textContent=action||''
    el('.pairRemove').hidden=!remove
    expiry=0
  }
  function show(i){
    if(!available)return
    if(['fight','special','finishing'].includes(mode()))api.togglePause()
    active=i
    panel.dataset.p=i
    el('.pairPlayer').textContent='Player '+(i+1)+'   /   '+cast[current().roster[i]].arena
    const pad=pads[i]
    if(pad){
      contents(pad.online?'Controller connected':'Waiting for phone',pad.device+(pad.online?' is controlling this fighter.':' can reconnect by returning to the controller page.'),'Done',true)
    }else{
      contents('Connect a phone','Creating a new code…')
      send({type:'invite',slot:i})
    }
    if(!panel.open)panel.showModal()
  }
  function cancel(){
    if(active!==-1)send({type:'cancel',slot:active})
    active=-1;expiry=0
    el('img').removeAttribute('src');el('.pairPIN').textContent=''
    if(panel.open)panel.close()
  }
  panel.oncancel=e=>{e.preventDefault();cancel()}
  el('.pairClose').onclick=cancel
  el('.pairAction').onclick=()=>pads[active]?cancel():show(active)
  el('.pairRemove').onclick=()=>{send({type:'remove',slot:active});cancel()}
  function progress(){
    if(!expiry)return
    const s=Math.ceil((expiry-performance.now())/1000)
    if(s<=0){
      send({type:'cancel',slot:active})
      contents('Code expired','Get another code for this player.','New QR code')
      return
    }
    el('.pairTime').textContent='Waiting for phone  ·  '+Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
  }
  function input(i,mask){
    const was=masks[i]
    masks[i]=mask
    if(lab())return api.labInput(i,mask)
    if(i>=keys.length||mode()==='menu')return
    for(let k=0;k<keys[i].length;k++){
      const bit=1<<k
      if((was^mask)&bit)api.input(i,k,!!(mask&bit))
    }
  }
  function disconnect(i){
    input(i,0)
    ready[i]=false
    if(['fight','special','finishing'].includes(mode())&&(!lab()||rumble.fighters[i].hp>0))api.togglePause()
    notify('Player '+(i+1)+' controller disconnected.')
  }
  function control(i,action){
    if(document.hidden)return
    const phase=mode()
    if(phase==='menu'||(lab()&&(rumble.roles[i]!=='human'||(phase==='fight'&&!rumble.fighters[i].hp))))return
    if(phase==='selecting'){
      if(current().finisherChoice?.owner!==i||!/^finish[123]$/.test(action))return
      if(panel.open)cancel()
      api.pickMove(i,Number(action.slice(-1))-1)
      sync()
      return
    }
    if(panel.open)return
    if(phase==='ready'&&/^class[0-4]$/.test(action)){
      ready[i]=false
      api.pickArmy(i,Number(action.slice(-1)))
    }else if(phase==='ready'&&(action==='prev'||action==='next')){
      ready[i]=false;api.choose(i,action==='prev'?-1:1)
    }else if((action==='ready'&&phase==='ready')||(action==='rematch'&&phase==='over')){
      ready[i]=!ready[i]
      if(pads.every((p,j)=>!p||(p.online&&ready[j]))&&(!lab()||api.canStart()))api.mainAction()
    }else if(action==='pause'&&['fight','special','finishing'].includes(phase))api.togglePause()
    else if((phase==='paused'||phase==='over')&&pads.every(p=>!p||p.online)){
      if(action==='changeCharacter')api.changeFighters()
      else if(phase==='paused'&&action==='rematch')api.restartMatch()
      else if(phase==='paused'&&action==='resume')api.togglePause()
    }
    else if(action==='skip'&&['special','finishing'].includes(phase))api.skipCutscene()
    sync()
  }
  function sync(){
    const phase=mode()
    const match=current()
    const count=lab()?4:phase==='menu'?capacity:2
    if(count!==capacity){
      capacity=count
      send({type:'capacity',count})
    }
    if(lastMode!==phase){
      ready.fill(false)
      if(phase!=='fight')masks.forEach((_,i)=>input(i,0))
      lastMode=phase
    }
    if(lastHero!==match.roster.join()){
      for(let i=0;i<capacity;i++)if(lastHero.split(',')[i]!==String(match.roster[i]))ready[i]=false
      lastHero=match.roster.join()
    }
    api.padStatus(pads,ready,available,offlineText)
    if(!pads.some(p=>p?.online))return
    if(phase==='menu'){
      send({type:'state',players:Array.from({length:capacity},()=>({phase:'menu'}))})
      return
    }
    if(lab()){
      const alive=rumble.fighters.filter(p=>p.hp>0).length
      const choice=rumble.finisherChoice
      send({type:'state',players:rumble.fighters.map((p,i)=>{
        const hero=cast[p.hero],unit=p.hero===10?api.armyClasses[p.unit]:null
        return {rumble:true,phase:phase==='fight'&&!p.hp?'out':phase,alive,
          chooser:choice?.owner,moves:choice?.owner===i?choice.moves:undefined,
          chooserName:choice?cast[rumble.roster[choice.owner]].arena:undefined,
          chooserHero:choice?rumble.roster[choice.owner]:undefined,
          clip:rumble.finale?clips[rumble.finale.id].name:undefined,
          winner:rumble.winner,hp:p.hp,max:api.maxHP,hero:p.hero,name:hero.arena,
          ready:ready[i],waiting:pads.some(q=>q&&!q.online),
          army:unit&&{index:p.unit,beats:unit.beats.map(k=>api.armyClasses[k].name).join(' & ')},
          quick:unit?.quick??hero.quick??(p.hero===3?'Tongue':p.hero===2?'Bite':'Punch'),
          heavy:unit?.heavy??hero.heavy,wild:hero.wild,special:unit?.special??clips[hero.special].name,
          cooldown:Math.ceil(p.cooldown*10)/10,limit:api.cooldown}
      })})
      return
    }
    send({type:'state',players:game.fighters.map((p,i)=>{
      const fighter=cast[p.hero]
      const unit=fighter.attack==='siege'?api.armyClasses[p.unit]:null
      const choice=game.finisherChoice
      return {phase,round:game.round,hp:p.hp,max:api.maxHP,hero:p.hero,name:fighter.arena,
        war:game.war && api.armyStatus(game.war,i),
        army:unit && {index:p.unit,beats:unit.beats.map(k=>api.armyClasses[k].name).join(' & ')},
        chooser:choice?.owner,moves:choice?.owner===i?choice.moves:undefined,
        chooserName:choice?cast[game.fighters[choice.owner].hero].arena:undefined,
        chooserHero:choice?game.fighters[choice.owner].hero:undefined,
        ready:ready[i],waiting:pads.some(q=>q&&!q.online),score:game.score,
        quick:unit?.quick??fighter.quick??(p.hero===3?'Tongue':p.hero===2?'Bite':'Punch'),wild:fighter.wild,heavy:unit?.heavy??fighter.heavy,
        special:unit?.special??clips[fighter.special].name,cooldown:Math.ceil(10*p.cooldown)/10,limit:api.cooldown,
        clip:api.armyClasses[game.special?.clip.unit]?.special??clips[(game.special?.clip??game.finale)?.id]?.name,winner:game.winner}
    })})
  }
  function connect(){
    if(closed||ws?.readyState===0||ws?.readyState===1)return
    const current=ws=new WebSocket('ws://'+location.host+'/host')
    ws.onmessage=e=>{
      if(current!==ws)return
      const m=JSON.parse(e.data),i=m.slot
      if(m.type==='host'){
        retry=0;available=!!m.url;updateButtons('Wi-Fi offline')
        send({type:'capacity',count:capacity})
        if(!available){
          if(panel.open){
            el('img').removeAttribute('src')
            el('.pairPIN').textContent=''
            contents('Waiting for Wi-Fi','A new code will appear when this computer reconnects.')
          }else notify('Waiting for a local Wi-Fi or Ethernet connection.')
        }
      }else if(m.type==='invite'&&panel.open&&i===active){
        contents('Connect a phone','Join the same Wi-Fi, scan with your camera and tap the link.')
        el('img').src=m.qr
        el('.pairURL').textContent=m.url
        el('.pairPIN').textContent=m.pin.slice(0,3)+' '+m.pin.slice(3)
        el('.scan').hidden=false
        expiry=performance.now()+m.ttl;progress()
      }else if(m.type==='slots'){
        const prior=pads;pads=m.pads
        pads.forEach((p,j)=>{
          if(p?.online&&!prior[j]?.online){
            if(lab())api.join(j)
            if(active===j)cancel()
            notify('Player '+(j+1)+' · '+p.device+' connected')
            game.noise('select')
          }else if(!p?.online&&prior[j]?.online)disconnect(j)
          if(active===j&&prior[j]&&!p)cancel()
        })
        updateButtons();sync()
      }else if(pads[i]?.online){
        if(m.type==='input')input(i,mode()==='fight'&&!panel.open&&!document.hidden?m.mask:0)
        if(m.type==='control')control(i,m.action)
      }
    }
    ws.onclose=e=>{
      if(current!==ws)return
      available=false;cancel()
      for(let i=0;i<pads.length;i++)if(pads[i]?.online)disconnect(i)
      pads=[null,null]
      if(e.code===4005){
        updateButtons('Other tab hosting')
        if(!retry++)notify('Close the other arena tab to pair phones here.')
        if(!closed)setTimeout(connect,2500)
        return
      }
      updateButtons('Connecting…')
      if(!closed)setTimeout(connect,Math.min(4000,400*2**retry++))
    }
  }
  updateButtons();connect()
  setInterval(sync,80);setInterval(progress,250)
  window.addEventListener('pagehide',()=>{closed=true;ws.close()})
  window.addEventListener('pageshow',e=>{if(e.persisted){closed=false;connect()}})
  return {show,sync,remove:i=>send({type:'remove',slot:i})}
}
