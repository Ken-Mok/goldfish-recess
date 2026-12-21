(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const {SEATS,catalog,rounds}=Recess;
  const {names,uniforms}=Classmates;
  const icon=Icons.html;
  const root=$('arcade'), home=$('home'), shade=$('shade'), dialog=$('dialog'), match=$('match');
  const campus=new Scenery.Home($('campus'));
  const title=new Pixels.Pen($('title-art'));
  const hub=new Controls.Hub(controlChanged);
  const scoreSpeech=scoreAnnouncements($('score-announcer'));
  const padKeys=[];
  const contacts=new Map();
  function clearControls(waitForPad=false) {
    for(const touch of contacts.values()) if(touch.stick) drawStick(touch.el,null);
    contacts.clear();hub.clear(waitForPad);
    for(const {el} of padKeys) el.classList.remove('held');
  }
  function controlChanged() {
    if(!isInGame()) return;
    if(round.game.quiz) {
      if(net && stage==='play') net.quizControl(hub.scanQuiz());
      return;
    }
    const held=hub.held(round.game.steer);
    for(const {el,bit} of padKeys) el.classList.toggle('held',!!(held&bit));
    // A guest can turn or fire between two display frames. Send the edge
    // while handling the event, without waiting for requestAnimationFrame.
    if(net && stage==='play') net.control(readInput(),performance.now());
  }
  function readInput() {
    if(round.game.quiz) return hub.scanQuiz();
    return hub.scan(round.id==='memory' && round.phase==='play',round.game.steer);
  }
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const touch=matchMedia('(pointer: coarse)');
  const settings={count:3,difficulty:1,order:[0,1,2,3]};
  let isPractice=false,stage='home',audio=true,keyboard=false,hasGamepad=false,storageOK=true,leftHand=false;
  let series=[],turn=0,stars=Array(SEATS).fill(0),round,renderer,phoneGuide,bests=[],roundPrizes=[];
  let elapsed=0,carry=0,lastFrame=0,lastPaint=-1,celebrateUntil=0;
  const version='goldfish-recess.v1';
  const book={played:0,won:0,scores:{}};
  const escapeTargets={
    online:'home',connecting:'cancel-room',lobby:'exit-room',onlineLeave:'stay-room',
    records:'home',help:'home',setup:'home',pick:'setup',brief:'return-brief',
    play:'pause',countdown:'pause',paused:'resume',leave:'cancel-leave',final:'home'
  };
  const descriptions=['輕鬆','普通','高手'];
  let wasPlaying='play',net=null,localOrder=null,dirty=false,moveAt=Infinity,lastRecorded='';
  // Solo Traffic Lights also offers a draggable joystick on desktop and hybrid devices.
  const overlayPad=game=>touch.matches || (!net && game.id==='lights');
  function instructions(game) {
    return overlayPad(game)?Phone.instructions(game):game;
  }
  // Solo always controls the first seat. A room assigns a seat to this device.
  const mySeat=()=>net?.seat??0;
  const isInGame=()=>stage==='play'||stage==='countdown';
  function loadBook() {
    try {
      const data=JSON.parse(localStorage.getItem(version)||'{}');
      const safe=n=>Number.isSafeInteger(n)&&n>=0;
      if(safe(data.played)) book.played=data.played;
      if(safe(data.won)) book.won=Math.min(data.won,book.played);
      for(const g of catalog) if(safe(data.scores?.[g.id])) book.scores[g.id]=data.scores[g.id];
      audio=data.audio!==false;
      leftHand=data.leftHand===true;
      save();
    } catch { storageOK=false; }
  }
  function save() {
    try {localStorage.setItem(version,JSON.stringify({...book,audio,leftHand}));storageOK=true;}
    catch { storageOK=false; }
  }
  const button=(act,text,kind='',picture='',attrs='')=>
    '<button type="button" data-act="'+act+'" class="arcade-btn '+kind+'" '+attrs+'>'+(picture?icon(picture):'')+'<span>'+text+'</span></button>';
  function playerTag(i) {
    if(!net) return i===0?'1P':'電腦';
    if(net.seat===i) return (i+1)+'P 你';
    return net.room.members[i]==='here'?(i+1)+'P':'電腦';
  }
  const avatar=(i,pose='idle')=>'<canvas class="portrait" width="60" height="66" aria-hidden="true" data-person="'+settings.order[i]+'" data-pose="'+pose+'"></canvas>';
  function decorate(target) {
    Icons.fill(target);
    target.querySelectorAll('[data-person]').forEach(el=>{
      const p=new Pixels.Pen(el);p.clear();
      p.image(Classmates.sprite(Number(el.dataset.person),el.dataset.pose),0,0);
    });
  }
  function focus(el) {
    root.querySelectorAll('.keyboard-focus').forEach(e=>e.classList.remove('keyboard-focus'));
    if(!el) return;
    if(keyboard) {
      el.classList.add('keyboard-focus');
      el.focus({preventScroll:true}); el.scrollIntoView({block:'nearest',inline:'center'});
    }
  }
  function decorateTool(id,name,label) {
    const el=$(id);
    if(!el) return;
    el.innerHTML=icon(name); el.setAttribute('aria-label',label); el.title=label;
    Icons.fill(el);
  }
  let soundCheck,soundNotice;
  function soundIcon() {
    const playing=Sound.active();
    for(const id of ['sound','game-sound','panel-sound']) {
      decorateTool(id,playing?'sound':'mute',playing?'靜音':'開聲');
    }
    if(playing) $('audio-note').hidden=true;
  }
  function toggleSound() {
    audio=!Sound.active();
    Sound.enable(audio);save();
    clearTimeout(soundCheck);clearTimeout(soundNotice);
    const note=$('audio-note');
    note.hidden=true;
    if(!audio) return;
    soundCheck=setTimeout(()=>{
      if(Sound.active()) return;
      note.textContent=window.AudioContext || window.webkitAudioContext?
        '未開到聲，請准許瀏覽器播放聲音，再撳「開聲」。':'呢個瀏覽器唔支援遊戲音效，請用 Safari 或 Chrome 開啟。';
      note.hidden=false;
      soundNotice=setTimeout(()=>{note.hidden=true;},4500);
    },1200);
  }
  function fullIcon() {
    const full=!!document.fullscreenElement;
    $('expand').hidden=!document.fullscreenEnabled;
    decorateTool('expand',full?'shrink':'expand',full?'退出全螢幕':'全螢幕');
  }
  function helpLine() {
    $('menu-help').innerHTML=hasGamepad?
      '<span><kbd>十字掣</kbd> 揀選</span><span><kbd>A</kbd> 確定</span>':
      touch.matches?'<span>單人挑戰　連機 2 至 4 人</span>':
      '<span><kbd>↑</kbd><kbd>↓</kbd> 選擇</span><span><kbd>Enter</kbd> 確認</span>';
  }
  const rooms=roomPanels({panel,button,icon,avatar,descriptions,decorate,focus});
  function toHome() {
    leaveRoom();
    const code=Online.invited();
    // Old QR codes ended in #online. They now open the same title screen.
    if(location.hash==='#online' || (code && !Online.valid(code))) Online.setHash();
    stage='home';lastPaint=-1;scoreSpeech.reset();
    clearControls(); match.hidden=shade.hidden=true;
    $('tools').hidden=home.hidden=false;
    match.replaceChildren();dialog.replaceChildren();
    const invitation=Online.valid(code)?'<small>加入房間 '+code+'</small>':'';
    $('main-menu').innerHTML=button('solo','一個人玩','primary','start')+
      button('online','連機對戰'+invitation,'network','network');
    decorateTool('help','book','玩法說明');
    decorateTool('records','trophy','成績冊');
    decorate(home);decorate($('tools'));soundIcon();fullIcon();helpLine();
    focus($('main-menu').firstElementChild);
  }
  function panel(type,heading,content,{back='',start='',wide=false,over=false}={}) {
    stage=type;lastPaint=-1;scoreSpeech.reset();clearControls();
    if(!over && round?.game.quiz && renderer) {
      renderer.draw(null);
      if(net) round=null;
    }
    $('tools').hidden=home.hidden=true;
    match.hidden=!over; match.inert=over;
    shade.hidden=false;shade.classList.toggle('over-game',over);
    dialog.className='panel-'+type+(wide?' wide':'');
    const speaker=['setup','online','lobby','roomQR','brief','paused'].includes(type)?
      '<button type="button" id="panel-sound" data-act="sound" class="utility" aria-label="開聲"></button>':'';
    dialog.innerHTML='<div class="panel-bar">'+(back?
      '<button type="button" class="utility" data-act="'+back+'" aria-label="返回">'+icon('back')+'</button>':'')+
      '<h2 id="dialog-title">'+heading+'</h2>'+speaker+'</div><div class="panel-body">'+content+'</div>';
    decorate(dialog);
    if(speaker) soundIcon();
    dialog.scrollTop=0; dialog.focus({preventScroll:true});
    focus((start && dialog.querySelector(start))||dialog.querySelector('.primary')||dialog.querySelector('button'));
  }
  function group(label,act,values,current,words=values) {
    return '<div class="option-row"><span>'+label+'</span><div class="options" role="group" aria-label="'+label+'">'+values.map((n,i)=>
      '<button type="button" data-act="'+act+'" data-value="'+n+'" aria-pressed="'+(current===n)+'">'+words[i]+'</button>').join('')+'</div></div>';
  }
  function setup(start='') {
    isPractice=false;
    const {difficulty,count,order}=settings;
    const people=order.map((who,i)=>'<button type="button" data-act="swap" data-value="'+i+'" class="person" style="--shirt:'+uniforms[who].main+';--tint:'+uniforms[who].tint+'" aria-label="'+names[who]+'，'+(i?'揀呢個角色':'你嘅角色')+'" aria-pressed="'+(i===0)+'">'+
      '<span class="tag">'+playerTag(i)+'</span>'+avatar(i)+'<span>'+names[who]+'</span></button>').join('');
    panel('setup','一個人玩',
      '<div class="roster"><div class="players">'+people+'</div><p class="subtle">撳角色揀你想做邊個，其餘三位由電腦控制。</p></div>'+
      group('電腦難度','difficulty',[0,1,2],difficulty,descriptions)+
      group('比賽關數','count',rounds,count,rounds.map(x=>x+' 關'))+
      '<div class="actions">'+button('begin','開始派對','primary','start')+button('practice','自由練習','','gamepad')+'</div>',
      {back:'home',start});
  }
  function gameTiles(pick) {
    return '<div class="games-grid">'+catalog.map(g=>{
      const el=pick?'button':'div';
      return '<'+el+' class="tile" data-id="'+g.id+'" '+(g.theme?'data-theme="'+g.theme+'" ':'')+(pick?'type="button" data-act="choose"':'')+'>'+
        icon(g.icon)+'<span>'+g.title+'</span>'+(!pick?'<small>'+(book.scores[g.id]===undefined?'未有紀錄':book.scores[g.id]+' 分')+'</small>':'')+'</'+el+'>';
    }).join('')+'</div>';
  }
  function pickGame() {
    panel('pick','揀小遊戲',gameTiles(true),{back:'setup',wide:true,start:'.tile'});
  }
  function records() {
    panel('records','成績冊','<div class="book-totals"><span>完成派對 <b>'+book.played+'</b> 場</span><span>我嘅冠軍 <b>'+book.won+'</b> 次</span></div>'+
      gameTiles(false)+'<p class="subtle">'+(storageOK?'呢部機會記低你每關嘅最高分。':'瀏覽器未能儲存，今次關閉遊戲後紀錄會消失。')+'</p>',
      {back:'home',wide:true});
  }
  function keyGuide(mask=Recess.LEFT|Recess.RIGHT|Recess.UP|Recess.DOWN|Recess.ACTION|Recess.TRICK,quiz=false) {
    if(touch.matches) return '';
    if(quiz) return '<p class="subtle">鍵盤：A／←、空白、D／→　手掣：←、A 掣、→</p>';
    const bits=Controls.layout(mask),keys=Controls.labels;
    const seat='<b>'+(mySeat()+1)+'P</b>';
    if(mask&Recess.DOWN) {
      const movement=[2,0,3,1].filter(n=>bits[n]&mask).map(n=>keys[n]).join(' ');
      return '<div class="key-list four-way'+(mask&Recess.TRICK?' moving-pranks':'')+'"><div>'+seat+
        '<span><kbd>'+movement+'</kbd> 移動</span><span><kbd>'+keys[4]+'</kbd> ★</span>'+
        (mask&Recess.TRICK?'<span><kbd>'+keys[5]+'</kbd> 整</span>':'')+'</div></div>';
    }
    return '<div class="key-list'+(mask&Recess.TRICK?' with-prank':'')+'"><div>'+seat+
      bits.map((bit,n)=>'<span><kbd>'+keys[n]+'</kbd> '+['左','右','★','整'][n]+'</span>').join('')+'</div></div>';
  }
  function help() {
    const guide=touch.matches?
      '<p>推搖桿移動，推得愈遠行得愈快。每關開始前可以撳「手掣調位」交換左右手。單人玩嗰陣可以撳暫停唞一唞。</p>':
      '<p>亦可以用方向鍵移動。記憶、計數同節拍關用 ←、空白鍵、→ 揀答案，撳 S 整蠱。手掣用十字掣、A 同 B。單人玩撳 Esc 暫停。</p>';
    panel('help','玩法說明',
      '<div class="copy"><h3>一個人玩</h3><p>同三位電腦同學比賽，或者揀「自由練習」專心玩一關。金黃色「你」就係自己。</p>'+
      '<h3>連機對戰</h3><p>2 至 4 人，每人用自己部機。開房後，朋友可以掃房間 QR Code，或者開邀請連結再揀「連機對戰」。空位由電腦補上。</p></div>'+
      keyGuide()+'<div class="copy">'+guide+'<p>「整」會瞄準高分對手。變紅就撳「擋」，回氣緊都擋到！</p>'+
      '<p>每關頭四名分別有 4、3、2、1 粒星。同分同名次，最後最多星就贏！</p></div>'+
      '<div class="actions">'+button('home','知道喇','primary')+'</div>',{back:'home'});
  }
  function begin(gameId) {
    const seed=Math.floor(Math.random()*4294967296);
    series=isPractice?[gameId]:Recess.playlist(settings.count,seed);
    turn=0;stars=Array(SEATS).fill(0);
    brief();
  }
  function prankGuide(g) {
    if(!g.prank) return '';
    return '<p class="prank-guide"><b>整 · '+g.prank.name+'</b> '+g.prank.tip+' 見紅撳「擋」！</p>';
  }
  function brief(previous) {
    const info=net?.room;
    const id=info?info.game:series[turn],g=instructions(catalog.find(game=>game.id===id));
    const heading=isPractice?'自由練習':'第 '+(turn+1)+' / '+(info?info.total:series.length)+' 關';
    const ready=info?.ready[net.seat];
    const readyCount=info?.ready.filter(Boolean).length;
    const total=info?.members.filter(m=>m==='here').length;
    const help=info && rooms.linkHelp(info,net.seat);
    const status=info && (help.hint||'你係 '+(net.seat+1)+'P '+names[net.seat]+'　·　'+readyCount+' / '+total+' 人準備好');
    // A friend's Ready may arrive while our finger is still down. Retain
    // the actual button, keyboard focus and scroll position for this run.
    if(stage==='brief' && previous?.stage==='brief' && previous.run===info.run &&
       previous.ready[net.seat]===ready && !help.hint && !rooms.linkHelp(previous,net.seat).hint) {
      dialog.querySelector('.ready-line span').textContent=status;
      return;
    }
    const cta=info?help.actions+button('ready-room',ready?'等緊朋友…':'準備好','primary',help.hint?'':'start',
      ready||help.hint?'disabled':''):button('launch','準備好','primary','start');
    const keys=[];
    if(g.keys&Recess.LEFT) keys.push(g.moveLabel||'左右移動');
    if(['music','math','memory'].includes(id)) keys[0]='左、右揀選';
    if(g.keys&Recess.ACTION) keys.push('★ '+g.action);
    panel('brief',heading,'<div class="intro-heading">'+icon(g.icon)+'<h3>'+g.title+'</h3></div>'+
      '<div class="brief-rules"><p>'+g.rule+'</p><p>'+g.tip+'</p>'+prankGuide(g)+'</div>'+
      (overlayPad(g)?Phone.preference(g,leftHand):g.quiz?'':'<div class="instructions">'+keys.join('　·　')+'</div>')+keyGuide(g.keys,g.quiz)+
      (info?'<p class="ready-line" role="status">'+(info.rematch?'房主斷咗線，今關重玩，保留之前嘅星星。<br>':'')+
        '<span>'+status+'</span></p>':
      touch.matches?'<p class="subtle">'+(g.glide?'可以一路推搖桿，一路撳「飛高」。':
        g.steer?'輕推慢行，推盡全速，放手就停。':'金黃色「你」就係自己。')+'</p>':
      g.quiz?'':'<p class="subtle">亦可以用 '+(g.keys&Recess.UP?'方向鍵同空白鍵':g.keys&Recess.DOWN?'← ↓ → 同空白鍵':'← → 同空白鍵')+(g.prank?(g.keys&Recess.DOWN?'，E 整蠱／擋招':'，↓ 整蠱／擋招'):'')+'</p>')+
      '<div class="actions">'+cta+'</div>',
      {back:net?'exit-room':'return-brief',start:help?.actions?'.actions button:enabled':''});
  }
  function pad(i,g,overlay) {
    if(g.quiz) return '<div class="pad quiz-pad seat-'+i+'">'+[Recess.LEFT,Recess.ACTION,Recess.RIGHT].map((bit,j)=>
      '<button type="button" class="pad-key" data-bit="'+bit+'" aria-label="揀 '+['A','B','C'][j]+'">'+['A','B','C'][j]+'</button>').join('')+'</div>';
    const map=Controls.labels;
    const analog=overlay && g.steer;
    const answers=overlay && Phone.answers(g);
    const free=g.steer&Recess.UP;
    const stick=analog?'<button type="button" class="stick'+(free?' free':' dive')+'" aria-label="'+(i+1)+'P '+(free?'360 度搖桿':'搖桿左右移動、向下急降')+'"><span class="stick-guide" aria-hidden="true"></span>'+
      '<span class="stick-arm"><span class="stick-cap"></span></span></button>':'';
    const layout=answers?[Recess.LEFT,Recess.ACTION,Recess.RIGHT,Recess.TRICK]:Controls.layout(g.keys);
    const controls=layout.map((bit,j)=>{
      if(!(g.keys&bit) || (analog&bit)) return '';
      const direction=({1:'左',2:'右',8:'上',16:'下',32:g.prank?.name})[bit]||g.action;
      const glyph=({1:'◀',2:'▶',8:'▲',16:'▼',32:'整'})[bit]||'★';
      const cls=bit===Recess.ACTION?'action-key':bit===Recess.TRICK?'prank-key':'';
      const label=bit===Recess.ACTION?'<span class="action-name">'+(g.id==='shells'?'吹泡泡':g.action.split('／')[0])+'</span>':'';
      const key=overlay?'':'<span class="key-name">'+map[j]+'</span>';
      return '<button type="button" data-bit="'+bit+'" class="pad-key '+cls+'" aria-label="'+(i+1)+'P '+direction+'"><span class="symbol">'+glyph+'</span>'+label+key+'</button>';
    }).join('');
    const kind=analog?'steering':answers?'answers':g.keys&Recess.LEFT?'choice':'action';
    return '<div class="pad seat-'+i+' '+kind+'"><span>'+(i+1)+'P</span>'+stick+controls+'</div>';
  }
  function launch() {
    round=Recess.create(series[turn],{difficulty:settings.difficulty,seed:Math.random()*4294967296});
    showField();
  }
  function showField() {
    const g=round.game;
    const overlay=overlayPad(g) && !g.quiz;
    hub.quiz=!!g.quiz;
    elapsed=0;carry=0;clearControls(g.quiz);stage='countdown';
    scoreSpeech.reset(round.players[mySeat()].score);
    shade.hidden=home.hidden=$('tools').hidden=true;
    match.inert=false;match.hidden=false;
    const moveHint=g.keys&Recess.UP?(overlay?'360° 搖桿':'上下左右')+'　':g.keys&Recess.DOWN?g.moveLabel+'　':g.keys&Recess.LEFT?'左右 ＋ ':'';
    const hint=moveHint+'★ '+g.action+(g.prank?'　整 · '+g.prank.name:'');
    const clock=g.quiz?'<div class="timer"><strong id="time">等緊</strong></div>':g.bombs || g.sets?'<div class="timer '+(g.bombs?'bombs':'sets')+'"><span>'+(g.bombs?'炸彈':'組別')+'</span><strong id="time">'+(round.index+1)+'/'+(g.bombs||g.sets)+'</strong></div>':
      '<div class="timer"><span>時間</span><strong id="time">'+Math.ceil(g.seconds)+'</strong></div>';
    const players=round.players.map((p,i)=>'<div class="score seat-'+i+(mySeat()===i?' mine':'')+'">'+avatar(i)+
      '<div><span id="tag-'+i+'">'+scoreTag(p)+'</span><strong id="score-'+i+'">0</strong></div></div>').join('');
    match.innerHTML='<div class="console'+(g.quiz?' quiz-console':overlay?' touch-console personal':'')+'"'+(g.theme?' data-theme="'+g.theme+'"':'')+'>'+
      '<div class="match-tools"><div class="caption">'+icon(g.icon)+'<h2>'+g.title+'</h2><span>'+(isPractice?'練習':(turn+1)+' / '+(net?net.room.total:series.length))+'</span></div>'+
      '<div class="utilities"><button type="button" id="game-sound" class="utility" data-act="sound" aria-label="靜音"></button>'+
      '<button type="button" class="utility" id="pause" data-act="pause" aria-label="'+(net?'離開房間':'暫停')+'">'+icon(net?'back':'pause')+'</button></div></div>'+
      '<div class="screen"><div class="score-strip">'+players+clock+'</div>'+
      '<div class="field">'+(g.quiz?'<div id="field" class="quiz-board"></div>':
        '<canvas id="field" width="384" height="216" role="img" aria-label="'+g.title+'遊戲畫面"></canvas>')+'<div id="count" role="status">3</div>'+
      (net?.direct?'<div id="host-status" role="status" hidden></div>':'')+'</div>'+
      (g.quiz?'<div class="quiz-guide"></div>':overlay?Phone.markup(g):'')+'</div>'+
      '<div class="playbar'+(overlay?' overlay':g.keys&Recess.DOWN?' beach-bar':'')+'">'+
      (overlay||g.quiz?'':'<div class="play-hint">'+hint+'</div>')+'<div id="pads" class="pads">'+pad(mySeat(),g,overlay)+'</div></div></div>';
    padKeys.length=0;
    for(const el of match.querySelectorAll('[data-bit]')) padKeys.push({el,bit:Number(el.dataset.bit)});
    decorate(match);soundIcon();
    phoneGuide=overlay?Phone.attach(match,mySeat(),leftHand):null;
    phoneGuide?.(round);
    renderer=g.quiz?quizBoard($('field'),$('time'),g,mySeat()):new Arena.Screen($('field'),round,settings.order,mySeat());
    drawBoard();
    $('announcer').textContent=g.title+'。'+instructions(g).rule;
    if(!net) Sound.effect('count');
  }
  function drawBoard() {
    const view=round.game.quiz?(net?round.quiz:RoundSync.frame(round,[],undefined,stage==='countdown').quiz):round;
    renderer.draw(view);
  }
  function updateScoreSpeech(now) {
    const p=round.players[mySeat()];
    const room=net?.room;
    if(document.hidden || (net && (!room || room.paused || net.direct?.waiting(now)))) {
      scoreSpeech.reset(p.score);
      return;
    }
    const chalk=round.game.quiz || round.id==='memory' || round.id==='math';
    const lights=round.id==='lights' && round.phase!=='green';
    const beach=round.id==='shells' && ((round.tide && round.tick<=round.tide.crest) ||
      round.throws.some(ball=>ball.to===p.i));
    const ending=Number.isFinite(round.remaining) && round.remaining<=1.5;
    const phase=round.quiz?.phase??round.phase;
    scoreSpeech.update(p.score,now,p.incoming || lights || beach || ending || (chalk && phase!=='reveal'));
  }
  function scoreTag(p) {
    return (p.i+1)+'P'+(mySeat()===p.i?' 你':p.cpu?' 電腦':'');
  }
  function prankStatus(p) {
    const {tick,game}=round,tag=$('tag-'+p.i);
    const reaction=tick<p.reactionUntil?p.reaction:'';
    const alert=p.incoming?'defend':tick<p.hitUntil?'hit':reaction;
    const status=({defend:'擋！',hit:game.prank.name,block:'擋到',dodge:'閃到'})[alert];
    // Touch users see the warning on the controller. Keep the score card
    // warning for keyboard users watching the field.
    const label=status && !(touch.matches && phoneGuide && p.i===mySeat())?(p.i+1)+'P '+status:scoreTag(p);
    const card=tag.closest('.score');
    if(tag.textContent!==label) tag.textContent=label;
    if((card.dataset.alert||'')!==alert) card.dataset.alert=alert;
    if(p.i!==mySeat()) return;
    const key=$('pads').querySelector('.seat-'+p.i+' .prank-key');
    const state=p.incoming?'defend':Recess.canTrick(round,p)?'ready':'charging';
    if(state!==key.dataset.state) {
      key.dataset.state=state;
      key.querySelector('.symbol').textContent=p.incoming?'擋':'整';
      key.setAttribute('aria-label',(p.i+1)+'P '+(p.incoming?'擋':'整蠱')+game.prank.name);
    }
    const fill=p.incoming?1-(tick-p.incoming.start)/Recess.TRICK_TICKS:
      p.readyAt>tick?1-(p.readyAt-tick)/Recess.RECHARGE_TICKS:0;
    const progress=Math.round(fill*100)+'%';
    if(key.style.getPropertyValue('--fill')!==progress) key.style.setProperty('--fill',progress);
  }
  function paintStatus() {
    const count=round.game.bombs||round.game.sets;
    const label=count?(round.index+1)+'/'+count:String(Math.ceil(round.remaining));
    if(!round.game.quiz && $('time').textContent!==label) {
      $('time').textContent=label;$('time').parentNode.classList.toggle('low',!count && round.remaining<=5);
    }
    for(const p of round.players) {
      const el=$('score-'+p.i);
      if(el.textContent!==String(p.score)) el.textContent=p.score;
      if(round.game.quiz) {
        const tag=$('tag-'+p.i),label=scoreTag(p);
        if(tag.textContent!==label) tag.textContent=label;
      }
      if(round.game.prank) prankStatus(p);
      if(round.id==='shells' && p.i===mySeat()) {
        const key=$('pads').querySelector('.seat-'+p.i+' .action-key');
        const state=p.wash || p.hurt?'stun':p.hasBall?'ball':p.cd?'charging':'bubble';
        if(key.dataset.state!==state) {
          key.dataset.state=state;
          key.querySelector('.symbol').textContent=state==='ball'?'掟':state==='stun'?'…':'★';
          key.setAttribute('aria-label',(p.i+1)+'P '+(state==='stun'?'暫停行動':p.hasBall?'掟波':'吹泡泡'));
        }
      }
      if(round.game.trick && p.i===mySeat()) {
        const key=$('pads').querySelector('.seat-'+p.i+' .action-key');
        const defend=round.game.trick==='splash' && !!p.incoming;
        const canFire=Recess.canTrick(round,p);
        const state=defend?'defend':p.hurt?'stun':canFire?'ready':'charging';
        if(key.dataset.state!==state) {
          key.dataset.state=state;
          key.querySelector('.symbol').textContent=defend?'擋':p.hurt?'…':'★';
          key.setAttribute('aria-label',(p.i+1)+'P '+(defend?'擋浪':p.hurt?'暫停行動':round.game.action));
        }
      }
    }
    phoneGuide?.(round);
  }
  function pause() {
    if(!isInGame()) return;
    if(net) return exitRoom();
    wasPlaying=stage; Sound.effect('pause');paused();
  }
  function paused() {
    const g=instructions(round.game);
    panel('paused','暫停中','<div class="copy"><p>'+g.rule+'</p><p>'+g.tip+'</p>'+prankGuide(g)+'</div>'+keyGuide(g.keys,g.quiz)+
      '<div class="actions">'+button('resume','繼續玩','primary','start')+button('leave','離開比賽')+'</div>',{over:true});
  }
  function resume() {
    clearControls(round.game.quiz);stage=wasPlaying;match.inert=false;shade.hidden=true;carry=0;
    scoreSpeech.reset(round.players[mySeat()].score);
    lastFrame=performance.now();Sound.effect('go');
  }
  function confirmLeave() {
    const over=stage==='paused';
    panel('leave','離開比賽？','<p>今場比賽嘅進度會消失。</p><div class="actions">'+button('cancel-leave','繼續比賽','primary')+button('home','離開','danger')+'</div>',{over});
    dialog.dataset.over=String(over);
  }
  function finishRound() {
    const scores=round.players.map(p=>p.score);
    roundPrizes=Recess.awards(scores);
    if(!isPractice) stars=Recess.addScores(stars,scores);
    const old=book.scores[round.id]??-1;
    const best=scores[0];
    bests=[best>old && best>0];
    book.scores[round.id]=Math.max(best,old);
    const end=turn===series.length-1;
    if(end && !isPractice) {
      book.played++;
      if(stars[0]===Math.max(...stars)) book.won++;
    }
    save();Sound.effect('end');
    const text=end?'睇總成績':'下一關';
    const lines=standings(scores,false);
    const next=isPractice?button('launch','再玩一次','primary','start')+button('pick','揀另一關'):
      button(end?'final':'next',text,'primary','start');
    panel('result',isPractice?'練習成績':'第 '+(turn+1)+' 關成績',
      '<div class="intro-heading small'+(round.game.quiz?' quiz-result-title':'')+'">'+icon(round.game.icon)+'<h3>'+round.game.title+'</h3></div>'+
      lines+'<div class="actions">'+next+'</div>'+(isPractice?'<button class="text-btn" data-act="home">返回主選單</button>':''));
    $('announcer').textContent=round.game.title+'完成。'+scores.map((n,i)=>(i+1)+'P '+n+' 分').join('，');
  }
  function standings(scores,final) {
    const ranks=Recess.ranks(scores);
    return '<div class="standings">'+scores.map((_,i)=>i).sort((a,b)=>ranks[a]-ranks[b]).map(i=>{
      const top=ranks[i]===1;
      return '<div class="standing seat-'+i+(top?' winner':'')+'"><b>'+ranks[i]+'</b>'+avatar(i,top?'yay':'idle')+'<div class="standing-name">'+names[settings.order[i]]+'<small>'+playerTag(i)+'</small></div>'+
        (!final && bests[i]?'<small class="best">新紀錄</small>':'')+
        '<strong>'+scores[i]+(final?' 粒星':' 分')+'</strong>'+
        (final||isPractice?'':'<div class="prize">'+icon('star')+'+'+roundPrizes[i]+'<small>共 '+stars[i]+' 粒</small></div>')+'</div>';
    }).join('')+'</div>';
  }
  function finalResults() {
    const high=Math.max(...stars);
    const winners=stars.map((n,i)=>n===high?names[settings.order[i]]:null).filter(Boolean);
    const who=winners.length===SEATS?'四位同學':winners.join('、');
    const again=net?(net.seat===net.room.host?button('back-lobby','返回房間','primary','network'):'<p class="waiting">等房主再開場…</p>'):button('begin','再玩一場','primary','start');
    celebrateUntil=performance.now()+6400;
    panel('final','派對頒獎禮','<div class="champ">'+icon('trophy')+'<h3>'+who+' <span>'+(winners.length>1?'並列冠軍！':'奪冠！')+'</span>'+'</h3></div>'+
      standings(stars,true)+'<div class="actions">'+again+button('home',net?'離開房間':'返回主選單')+'</div>');
    Sound.effect('win');
  }
  function leaveRoom() {
    if(!net) return;
    net.leave();
    net=null;settings.order=localOrder;dirty=false;
    match.replaceChildren();
  }
  function connect(code='',mode) {
    if(code && !Online.valid(code)) return rooms.entry('invalid');
    if(!Online.available()) return rooms.entry();
    leaveRoom();
    isPractice=false;lastRecorded='';
    localOrder=settings.order;
    settings.order=Array.from({length:SEATS},(_,i)=>i);
    rooms.connecting();
    net=new Online.Connection(code,{
      room:roomChanged,frame:networkFrame,count:networkCount,
      retry:()=>rooms.connecting(true),
      error:rooms.note,
      end:error=>{
        const retryCode=net.code;
        leaveRoom();
        rooms.entry(error,retryCode);
      }
    },mode);
    net.connect();
  }
  function routeInvitation() {
    const code=Online.invited(),scan=Online.scanned();
    // Consume the scan once. Refreshing the joined tab uses its private seat.
    if(scan) Online.setHash(Online.valid(code)?'#room='+code:'');
    if(code && net?.code===code) return;
    if(Online.valid(code) && (scan || Online.canResume(code))) {connect(code);return;}
    if(net) {
      leaveRoom();
      if(Online.valid(code)) Online.setHash('#room='+code);
    }
    toHome();
  }
  function exitRoom() {
    if(!net?.room || ['lobby','final'].includes(net.room.stage)) return toHome();
    net.control({held:0,pressed:0},performance.now());
    const hostPlaying=net.mode==='webrtc' && net.seat===net.room.host && ['play','countdown'].includes(net.room.stage);
    panel('onlineLeave','離開房間？',
      '<p>'+(hostPlaying?'另一位朋友會做房主，今關會重新開始。':'連線比賽會繼續。')+
      '離開後會由電腦接手，今場就返唔到嚟喇。</p>'+
      '<div class="actions">'+button('stay-room','繼續玩','primary')+button('home','離開房間','danger')+'</div>',{over:isInGame()});
  }
  function roomChanged(info,old) {
    turn=info.turn;stars=info.stars;
    const playing=info.stage==='countdown'||info.stage==='play';
    if(stage==='onlineLeave' && old && (old.stage===info.stage || playing)) return;
    if(info.stage==='lobby') {
      if(stage==='roomQR') rooms.updateCount(info);
      else rooms.lobby(net);
      return;
    }
    if(info.stage==='brief') {brief(old);return;}
    if(info.stage==='linking') {
      if(stage!=='brief' || info.links[net.seat]!=='ready') rooms.linking(net);
      return;
    }
    if(playing) {
      const reset=!isInGame() || old?.run!==info.run;
      networkFrame(info.round);
      if(reset) showField();
      if(info.paused || old?.paused || (!reset && info.epoch!==old?.epoch)) {
        clearControls(true);scoreSpeech.reset(round.players[mySeat()].score);
      }
      if(stage==='countdown' && info.stage==='play') {
        if(round.game.quiz) clearControls(true);else hub.scan();
      }
      stage=info.stage;
      for(const p of round.players) $('tag-'+p.i).textContent=scoreTag(p);
      $('count').hidden=stage==='play';
      if(stage==='countdown') networkCount(info.countdown,reset);
      if(net.direct) {
        $('pads').inert=info.paused;
        hostStatus(performance.now());
      }
      return;
    }
    if(info.stage==='result') onlineResult(info);
    else if(info.stage==='final') finalResults();
  }
  function hostStatus(now) {
    const status=$('host-status');
    const text=net.room.paused?'房主暫時離開，遊戲暫停緊':
      net.direct.waiting(now)?'等緊房主傳送最新畫面…':'';
    if(status.textContent!==text) {
      status.hidden=!text;
      status.textContent=text;
    }
  }
  function networkCount(ticks,initial=false) {
    if(stage!=='countdown') return;
    const text=ticks>96?'3':ticks>56?'2':ticks>17?'1':'開始！';
    if(!net.room.paused && (initial || $('count').textContent!==text)) Sound.effect(ticks>17?'count':'start');
    $('count').textContent=text;
  }
  function networkFrame(state) {
    if(state.quiz?.phase==='answer' && round?.quiz?.index!==state.quiz.index) clearControls(true);
    round=state;round.game=catalog.find(g=>g.id===state.id);
    dirty=true;
    const sounds=state.signals.filter(s=>s.seat===undefined || s.seat===net.seat);
    const shown=state.patterns?.[net.seat]?.[state.display];
    Sound.announce(shown?sounds.map(s=>s.type==='cue'?{type:'note',pitch:shown}:s):sounds,SEATS);
  }
  function onlineResult(info) {
    const {scores,game,run,code,host,total}=info;
    const g=catalog.find(entry=>entry.id===game);
    const end=turn===total-1;
    roundPrizes=Recess.awards(scores);
    const key=code+'.'+run;
    if(lastRecorded!==key) {
      const i=net.seat,value=scores[i];
      const old=book.scores[game]??-1;
      let recorded=false;
      try {recorded=sessionStorage.getItem('goldfish.lastRound')===key;} catch {}
      bests=scores.map((n,j)=>!recorded && !info.assisted[i] && i===j && value>old && value>0);
      if(!recorded) {
        if(!info.assisted[i]) book.scores[game]=Math.max(old,value);
        if(end) {
          book.played++;
          if(!info.partyAssisted[i] && stars[i]===Math.max(...stars)) book.won++;
        }
        save();
        try {sessionStorage.setItem('goldfish.lastRound',key);} catch {}
      }
      lastRecorded=key;Sound.effect('end');
    }
    const next=host===net.seat?button('next-room',end?'睇總成績':'下一關','primary','start'):'<p class="waiting">等房主繼續…</p>';
    panel('result','第 '+(turn+1)+' 關成績',
      '<div class="intro-heading small'+(g.quiz?' quiz-result-title':'')+'">'+icon(g.icon)+'<h3>'+g.title+'</h3></div>'+standings(scores,false)+
      '<div class="actions">'+next+'</div>',{back:'exit-room'});
  }
  function updateOnline(now) {
    if(net.direct) hostStatus(now);
    // Refresh a held direction after a countdown or a socket handoff.
    const held=hub.held(round.game.steer);
    if(stage==='play' && !round.game.quiz) net.control({held,pressed:0,stick:hub.stick},now);
    if(dirty) {
      drawBoard();paintStatus();dirty=false;
      const remote=net.mode==='server' || net.seat!==net.room.host;
      moveAt=remote && stage==='play' && !net.room.paused && round.game.steer?now+1000/Recess.FPS-1:Infinity;
    } else if(now>=moveAt) {
      // Fill a single gap, never keep walking through a network stall.
      const view=now-moveAt<1000/Recess.FPS?Recess.motionView(round,net.seat,held,hub.stick):null;
      if(view) renderer.draw(view);
      moveAt=Infinity;
    }
  }
  function act(name,el) {
    if(!name) return;
    if(!['pause','resume','sound','expand','paused','final','launch'].includes(name))
      Sound.effect(['home','return-brief','cancel-leave'].includes(name)?'back':'go');
    switch(name) {
      case 'home':toHome();break;
      case 'hand':
        leftHand=!leftHand;
        save();
        Phone.showPreference(el,leftHand);
        break;
      case 'online': {
        const code=Online.invited();
        if(Online.valid(code)) connect(code);else rooms.entry();
        break;
      }
      case 'visit-site':window.open(Online.site,'_blank','noopener');break;
      case 'mode-room':rooms.selectMode(el.dataset.value);break;
      case 'create-room':connect('',dialog.querySelector('[data-act="mode-room"][aria-pressed="true"]').dataset.value);break;
      case 'join-room': {
        const code=$('room-code').value.trim().toUpperCase();
        if(!Online.valid(code)) {rooms.note('invalid');$('room-code').focus();return;}
        connect(code);break;
      }
      case 'cancel-room':leaveRoom();rooms.entry();break;
      case 'copy-room':rooms.copy(net);break;
      case 'show-qr':rooms.showQR(net.room);break;
      case 'hide-qr':rooms.lobby(net,true);break;
      case 'exit-room':exitRoom();break;
      case 'retry-direct':net.send({type:'retry-direct'});break;
      case 'use-server':net.send({type:'use-server'});break;
      case 'stay-room':roomChanged(net.room);break;
      case 'start-room':net.send({type:'start'});break;
      case 'ready-room':net.send({type:'ready',run:net.room.run});break;
      case 'next-room':net.send({type:'next',run:net.room.run});break;
      case 'back-lobby':net.send({type:'lobby'});break;
      case 'practice':isPractice=true;pickGame();break;
      case 'solo':case 'setup':setup();break;
      case 'difficulty':case 'count':case 'swap': {
        const n=Number(el.dataset.value);
        if(name==='swap') {
          if(!n) return;
          [settings.order[0],settings.order[n]]=[settings.order[n],settings.order[0]];
        } else settings[name]=n;
        setup('[data-act="'+name+'"][aria-pressed="true"]');break;
      }
      case 'records':records();break;
      case 'help':help();break;
      case 'pick':pickGame();break;
      case 'choose':begin(el.dataset.id);break;
      case 'begin':begin();break;
      case 'launch':launch();break;
      case 'next':turn++;brief();break;
      case 'final':finalResults();break;
      case 'pause':pause();break;
      case 'resume':resume();break;
      case 'return-brief':if(isPractice) pickGame();else if(turn===0) setup();else confirmLeave();break;
      case 'leave':confirmLeave();break;
      case 'cancel-leave':if(dialog.dataset.over==='true') paused(); else brief();break;
      case 'sound':toggleSound();break;
      case 'expand':
        if(document.fullscreenElement) document.exitFullscreen?.().catch(()=>{});
        else document.documentElement.requestFullscreen?.().catch(()=>{});
        break;
    }
  }
  const gamepadMenu=code=>menuKey(code,true);
  function menuKey(code,fromGamepad=false) {
    keyboard=true;
    if(code==='Escape') {
      if(stage==='roomQR') act('hide-qr');
      else if(net && net.room && stage!=='onlineLeave') exitRoom();
      else act(escapeTargets[stage]);
      return;
    }
    if(isInGame()) return;
    const scope=stage==='home'?$('main-menu'):dialog;
    const buttons=Array.from(scope.querySelectorAll('button:not(:disabled)'));
    const selected=document.activeElement;
    let i=buttons.indexOf(selected);
    if(net?.room && stage!=='onlineLeave' && scope.querySelector('.primary:disabled,.waiting') && i<0) return;
    if(code==='Enter' || code==='Space') {
      // A gamepad should start the highlighted mode even after a tap on sound or fullscreen.
      const target=(!fromGamepad || i>=0) && root.contains(selected) && selected.tagName==='BUTTON' && selected.getClientRects().length?
        selected:scope.querySelector('.primary')||scope.querySelector('.tile')||buttons[0];
      target?.click();return;
    }
    if(!buttons.length) return;
    if(stage==='records' && (code==='ArrowDown'||code==='ArrowUp')) {
      dialog.scrollTop+=(code==='ArrowDown'?1:-1)*dialog.clientHeight*.6;
      return;
    }
    const forward=code==='ArrowRight'||code==='ArrowDown';
    if(i<0) {
      const fallback=scope.querySelector('.primary')||scope.querySelector('.tile')||buttons[0];
      i=buttons.indexOf(fallback);
    }
    let j=(i+(forward?1:-1)+buttons.length)%buttons.length;
    const grid=stage==='pick' && selected?.closest('.games-grid');
    if(grid && (code==='ArrowDown'||code==='ArrowUp')) {
      const tiles=Array.from(grid.querySelectorAll('button'));
      const columns=getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      const column=tiles.filter((_,n)=>n%columns===tiles.indexOf(selected)%columns);
      const row=column.indexOf(selected);
      j=buttons.indexOf(column[(row+(forward?1:-1)+column.length)%column.length]);
    }
    focus(buttons[j]);Sound.effect('move');
  }
  document.addEventListener('keydown',e=>{
    if(e.metaKey || e.ctrlKey || e.altKey) return;
    if(!(['Enter','Space'].includes(e.code) && e.target.closest('[data-act="sound"]'))) Sound.unlock();
    if(e.code==='Tab') {
      keyboard=true;
      root.querySelectorAll('.keyboard-focus').forEach(b=>b.classList.remove('keyboard-focus'));
      if(!shade.hidden) {
        const list=Array.from(dialog.querySelectorAll('button:not(:disabled),input:not([hidden]),select'));
        const i=list.indexOf(document.activeElement);
        if(i===-1 || (i===0 && e.shiftKey) || (i===list.length-1 && !e.shiftKey)) {
          e.preventDefault(); (e.shiftKey?list.at(-1):list[0])?.focus();
        }
      }
      return;
    }
    if(!isInGame() && e.target.matches('input,select') && e.code!=='Escape') {
      if(e.target.id==='room-code' && e.code==='Enter') {e.preventDefault();if(!e.repeat) act('join-room');}
      return;
    }
    if(isInGame()) {
      if(e.code==='Escape'||e.code==='KeyP') {e.preventDefault();if(!e.repeat) pause();return;}
      const command=Controls.lookup(e.code,round.game.keys);
      if(command) {
        e.preventDefault();
        if(!e.repeat && !net?.room?.paused) hub.set(e.code,command);
        return;
      }
    }
    if(['Escape','Enter','Space','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.code)) {
      if(isInGame() && e.code==='Enter' && document.activeElement?.tagName==='BUTTON') return;
      e.preventDefault(); if(!e.repeat) menuKey(e.code);
    }
  });
  document.addEventListener('keyup',e=>hub.release(e.code));
  // Touch activation can arrive on release. A dedicated sound button must
  // handle its own first tap so starting audio does not immediately mute it.
  function unlockSound(e) {
    if(!e.target.closest('[data-act="sound"]') && !Sound.active()) Sound.unlock();
  }
  root.addEventListener('pointerup',unlockSound);
  root.addEventListener('touchend',unlockSound,{passive:true});
  root.addEventListener('click',e=>{
    unlockSound(e);
    const el=e.target.closest('button[data-act]');
    if(el && !el.disabled) act(el.dataset.act,el);
    // Keyboard and assistive activation produce a click without a pointer edge.
    const choice=e.detail===0 && isInGame() && round.game.quiz && e.target.closest('.quiz-pad [data-bit]');
    if(choice) {
      hub.set('quiz-activate',Number(choice.dataset.bit));
      hub.release('quiz-activate');
    }
  });
  function drawStick(el,stick) {
    const [x,y]=stick||[0,0];
    el.classList.toggle('tilted',!!stick);
    el.querySelector('.stick-arm').style.transform='translate('+x*.31+'%,'+y*.31+'%)';
  }
  function moveStick({stick,el},e) {
    const vector=e?stick.move(e.clientX,e.clientY):null;
    drawStick(el,vector);
    hub.tilt(vector);
  }
  function startTouch(e,pad) {
    const btn=e.target.closest('button[data-bit]');
    const key=Number(btn?.dataset.bit)||0;
    const id='touch'+e.pointerId;
    const el=e.target.closest('.stick');
    if(el) {
      e.preventDefault();
      for(const active of contacts.values()) if(active.el===el) return;
      const contact={el,stick:new Controls.Stick(el.getBoundingClientRect(),round.game.steer)};
      el.setPointerCapture(e.pointerId);
      contacts.set(id,contact);
      return moveStick(contact,e);
    }
    if(!btn && pad.querySelector('.stick')) return;
    const slideKeys=round.game.steer;
    let value=key;
    let slide;
    if(slideKeys && (!btn || (slideKeys&key))) {
      const left=pad.querySelector('[data-bit="1"]');
      const right=pad.querySelector('[data-bit="2"]');
      slide=new Controls.Slide(left.getBoundingClientRect(),right.getBoundingClientRect(),slideKeys);
      if(!btn && !slide.contains(e.clientX,e.clientY)) return;
      value=slide.move(e.clientX,e.clientY);
    } else if(!btn) return;
    // A second thumb stays on its original action until lifted or cancelled.
    e.preventDefault();
    (btn||pad).setPointerCapture(e.pointerId);
    contacts.set(id,{slide});
    hub.set(id,value);
  }
  root.addEventListener('pointerdown',e=>{
    keyboard=false;
    root.querySelectorAll('.keyboard-focus').forEach(b=>b.classList.remove('keyboard-focus'));
    if(e.pointerType==='mouse') unlockSound(e);
    const pad=e.target.closest('.pad');
    if(pad && isInGame()) startTouch(e,pad);
  });
  root.addEventListener('pointermove',e=>{
    const id='touch'+e.pointerId;
    const contact=contacts.get(id);
    if(contact?.stick) return moveStick(contact,e);
    if(!contact?.slide) return;
    hub.set(id,contact.slide.move(e.clientX,e.clientY));
  });
  function releaseTouch(id) {
    const contact=contacts.get(id);
    contacts.delete(id);
    if(contact?.stick) moveStick(contact,null);
    else hub.release(id);
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])
    root.addEventListener(event,e=>releaseTouch('touch'+e.pointerId));
  document.addEventListener('fullscreenchange',fullIcon);
  let padWidth;
  function resize() {
    const width=root.clientWidth;
    // Orientation changes move the pads under the thumbs. Ignore stale
    // contacts until the next touch, leaving keyboard and gamepads alone.
    if(width!==padWidth) {
      for(const id of contacts.keys()) releaseTouch(id);
      padWidth=width;
    }
    campus.resize(width,root.clientHeight);
    lastPaint=-1;
  }
  window.addEventListener('resize',resize);
  function blur() {
    clearControls();
    if(net) net.control({held:0,pressed:0},performance.now());
    else if(isInGame()) pause();
  }
  window.addEventListener('hashchange',routeInvitation);
  window.addEventListener('pagehide',()=>{scoreSpeech.reset();net?.release();});
  window.addEventListener('pageshow',event=>{
    Sound.restore();
    if(event.persisted && net) net.connect();
  });
  window.addEventListener('focus',Sound.restore);
  window.addEventListener('blur',blur);
  document.addEventListener('visibilitychange',()=>{
    scoreSpeech.reset();
    // A guest sends its release while the link still accepts input.
    if(document.hidden) blur();
    else Sound.restore();
    net?.direct?.visibility(document.hidden);
  });
  function updateGame(dt) {
    if(stage==='countdown') {
      elapsed+=dt;
      const n=3-Math.floor(elapsed/.66);
      if(elapsed>=2.26) {
        // Preserve held directions but discard early taps before the first cue.
        if(round.game.quiz) clearControls(true);else hub.scan();
        stage='play';$('count').hidden=true;
        if(round.game.quiz) drawBoard();
      } else if(n<=0) {
        if($('count').textContent!=='開始！') {
          $('count').textContent='開始！';Sound.effect('start');
        }
      } else if($('count').textContent!==String(n)) {
        $('count').textContent=n;Sound.effect('count');
      }
      return;
    }
    carry+=dt;
    // Paint only after a new simulation step. Round away sub-nanosecond
    // timestamp errors at a display boundary such as 1000 / 60 ms.
    const ticks=Math.floor(carry*Recess.FPS+1e-8);
    if(!ticks) return;
    carry-=ticks*Recess.DT;
    for(let i=0;i<ticks;i++) {
      Recess.step(round,[readInput()]);
      Sound.announce(round.signals,1);
      if(round.done) break;
    }
    drawBoard();paintStatus();
    if(round.done) finishRound();
  }
  function frame(now) {
    const dt=Math.min(.12,Math.max(0,(now-lastFrame)/1000));lastFrame=now;
    const connected=hub.gamepad(isInGame(),gamepadMenu,net?.room?.paused?0:round?.game.keys);
    if(connected!==hasGamepad) {hasGamepad=connected;helpLine();}
    const celebrating=stage==='final' && now<celebrateUntil && !reduced.matches;
    if(lastPaint<0 || ((stage==='home'||celebrating) && !reduced.matches && now-lastPaint>=1000/24)) {
      const t=reduced.matches?0:now/1000;
      campus.draw(t,stage==='home',reduced.matches);
      if(stage==='home') TitleArt.frame(title,t,reduced.matches);
      if(celebrating) campus.confetti(6.4-(celebrateUntil-now)/1000);
      lastPaint=now;
    }
    if(isInGame()) {if(net) updateOnline(now);else updateGame(dt);}
    if(stage==='play') updateScoreSpeech(now);
    const quiet=document.hidden || net?.room?.paused || ['paused','leave','countdown'].includes(stage);
    Sound.music(quiet?'':stage==='play'?(['memory','music','lights'].includes(round.id)?'':'play'):'menu');
    requestAnimationFrame(frame);
  }
  document.querySelector('link[rel="icon"]').href=TitleArt.goldfish().toDataURL();
  loadBook();
  Sound.watch(soundIcon);
  if(!audio) Sound.enable(false);
  resize();
  routeInvitation();
  document.fonts.ready.then(()=>{lastPaint=-1;});
  requestAnimationFrame(frame);
})();
