'use strict';
// Room panels only interpolate the server's six-character code and fixed game labels.
function roomPanels({panel,button,icon,avatar,descriptions,decorate,focus}) {
  const {roomCatalog,rounds}=Recess;
  const {names,uniforms}=Classmates;
  const messages={
    invalid:'房號係 6 個英文字母或數字，請再睇清楚。',
    missing:'搵唔到呢間房。請朋友再傳邀請連結畀你。',
    full:'已經有四位同學喇，等有人離開再試吓。',
    started:'朋友已經開咗場，等佢哋返到房間再加入啦。',
    busy:'依家太多人玩，等一陣再試吓。',
    alone:'等多一位朋友加入就可以開始。',
    linking:'等朋友駁好直連先可以開場。',
    host:'只有房主可以改設定同開始遊戲。',
    settings:'請重新揀遊戲設定。',
    expired:'留位時間已過，請重新加入。',
    replaced:'你嘅座位已經喺另一個分頁開咗。',
    idle:'間房太耐冇人玩，已經關咗。',
    network:'連唔到遊戲伺服器，睇吓網絡再試過。'
  };
  const modeLabel=mode=>mode==='webrtc'?'WebRTC 直連':'Vercel 伺服器';
  function selectMode(mode) {
    const can=PeerLinks.supported();
    if(!can) mode='server';
    for(const el of document.querySelectorAll('[data-act="mode-room"]'))
      el.setAttribute('aria-pressed',String(el.dataset.value===mode));
    document.getElementById('mode-hint').textContent=mode==='webrtc'?
      '由房主部機主持，玩嗰陣請保持畫面開啟。直連雙方可能見到對方嘅 IP。':
      can?'由 Vercel 主持遊戲。網絡唔支援直連，或者唔想同朋友交換 IP，就揀呢個。':
      '呢個瀏覽器唔支援 WebRTC，已揀 Vercel 伺服器。';
  }
  function modePicker() {
    const choices=['webrtc','server'].map(mode=>{
      const direct=mode==='webrtc';
      return '<button type="button" data-act="mode-room" data-value="'+mode+'" aria-pressed="false"'+
        (direct && !PeerLinks.supported()?' disabled':'')+'>'+icon(direct?'direct':'server')+
        '<span>'+modeLabel(mode)+'</span></button>';
    });
    return '<div class="transport-choice"><div class="options" role="group" aria-label="開房連線方式">'+
      choices.join('')+'</div><p class="subtle" id="mode-hint" role="status"></p></div>';
  }
  function entry(error='',code='') {
    const description='<div class="intro-heading">'+icon('network')+'<h3>約朋友一齊玩</h3></div>'+
      '<p>2 至 4 人連線，每人用自己部手機或電腦。</p>';
    if(!Online.available()) {
      panel('online','連機對戰',description+'<p>開網上版就可以開房同加入朋友嘅遊戲。</p>'+
        '<div class="actions">'+button('visit-site','開啟網上版','primary','start')+'</div>',{back:'home'});
      return;
    }
    panel('online','連機對戰','<div class="create-area">'+
      '<div class="intro-heading small">'+icon('network')+'<h3>揀開房連線方式</h3></div>'+
      modePicker()+'<div class="actions">'+button('create-room','開新房間','primary','start')+'</div></div>'+
      '<div class="divider">或者加入朋友嘅房間</div>'+
      '<div class="join-area"><div class="join-line"><input id="room-code" aria-label="六位房號" placeholder="六位房號" maxlength="6" autocapitalize="characters" autocomplete="off" spellcheck="false">'+
      button('join-room','加入房間')+'</div>'+
      '<p id="room-note" role="status" class="'+(error?'notice':'subtle')+'">'+(messages[error]||'2 至 4 人連線，加入時自動跟房主嘅設定。')+'</p></div>',{back:'home'});
    selectMode('webrtc');
    const input=document.getElementById('room-code');
    input.value=code;
    input.addEventListener('input',()=>{input.value=input.value.toUpperCase().replace(/[^A-Z0-9]/g,'');});
  }
  function note(error) {
    const el=document.getElementById('room-note');
    if(el) {el.className='notice';el.textContent=messages[error]||messages.network;}
  }
  function connecting(retry=false) {
    panel('connecting',retry?'重新連線中':'連線中',
      '<div class="intro-heading">'+icon('network')+'<h3>'+(retry?'幫你留咗位':'等一等…')+'</h3></div>'+
      '<p>'+(retry?'斷線後會留位 45 秒。比賽會繼續，電腦會暫時代你玩。':'準備緊房間，好快就可以玩。')+'</p>'+
      '<div class="actions">'+button('cancel-room','取消')+'</div>',{back:'cancel-room'});
  }
  function linkHelp(room,seat) {
    if(room.mode!=='webrtc') return {hint:'',actions:''};
    const {links,host}=room;
    const has=state=>links.includes(state);
    const first=state=>(links.indexOf(state)+1)+'P';
    const isHost=host===seat;
    const unsupported=has('unsupported');
    const failed=has('failed');
    if(!unsupported && !failed && !has('pending')) return {hint:'',actions:''};
    const hint=unsupported?first('unsupported')+' 嘅瀏覽器唔支援直連。':
      failed?first('failed')+' 直連唔到。':links[seat]==='pending'?'同房主建立直連中…':
      '等緊 '+first('pending')+' 連線…';
    const retry=failed && (isHost || links[seat]==='failed');
    const canSwitch=['lobby','brief'].includes(room.stage);
    return {
      hint:hint+(!isHost && (failed || unsupported) && canSwitch?'房主可以改用 Vercel。':''),
      actions:(retry?button('retry-direct','再試直連'):'')+
        (isHost && canSwitch?button('use-server','改用 Vercel','network'):'')
    };
  }
  function linking(connection) {
    const {room,seat}=connection;
    const help=linkHelp(room,seat);
    panel('linking','WebRTC 直連',
      '<div class="intro-heading">'+icon('direct')+'<h3>同步緊遊戲</h3></div>'+
      '<p role="status">'+(help.hint||'等房主傳送最新畫面…')+'</p>'+
      '<div class="actions">'+help.actions+button('exit-room','離開房間')+'</div>',{back:'exit-room'});
  }
  const option=(value,label)=>'<option value="'+value+'">'+label+'</option>';
  // Reuse the same symbol through lobby updates. The only input is the
  // public six-character room code. No seat credentials leave this tab.
  let lastLink='',symbol='';
  function roomQR(code) {
    const link=Online.scanLink(code);
    if(link!==lastLink) {
      const qr=qrcode(0,'Q');
      qr.addData(link);
      qr.make();
      symbol=qr.createSvgTag({scalable:true,cellSize:1,margin:4});
      lastLink=link;
    }
    return '<span class="qr-symbol" aria-hidden="true">'+symbol+'</span>';
  }
  function updateCount(room) {
    const count=room.members.filter(s=>s==='here').length;
    const reserved=room.members.filter(s=>s==='away').length;
    const status=reserved?count+' / 4 人　留位 '+reserved+' 個':
      count===4?'4 / 4 人　房間已滿':'已入房　'+count+' / 4 人';
    const trouble=room.links?.some(s=>s==='failed' || s==='unsupported');
    document.getElementById('qr-count').textContent=status+' · '+(trouble?'直連唔到，請返回房間':modeLabel(room.mode));
  }
  function showQR(room) {
    panel('roomQR','掃碼直接入房',
      roomQR(room.code)+'<div class="qr-details"><div class="room-id">房號 <b id="code">'+room.code+'</b></div>'+
      '<p id="qr-count" role="status"></p>'+button('hide-qr','返回房間','primary','back')+'</div>',
      {back:'hide-qr'});
    updateCount(room);
  }
  function setupFields(play,connection,isHost,n) {
    const {options}=connection.room;
    let picker=play.querySelector('.room-options');
    if(!isHost) {
      if(picker) picker.outerHTML='<div class="instructions"></div>';
      const label=options.game?roomCatalog.find(g=>g.id===options.game).title:'隨機 '+options.count+' 關';
      play.querySelector('.instructions').textContent=label+(n<4?'　·　電腦 '+descriptions[options.difficulty]:'');
      return;
    }
    if(!picker) {
      const games=rounds.map(count=>option(count,'隨機 '+count+' 關')).join('')+
        '<optgroup label="指定一關">'+roomCatalog.map(g=>option(g.id,g.title)).join('')+'</optgroup>';
      const levels=descriptions.map((d,i)=>option(i,d)).join('');
      play.querySelector('.instructions').outerHTML='<div class="room-options">'+
        '<label>玩法<select id="room-game">'+games+'</select></label>'+
        '<label>電腦難度<select id="room-level">'+levels+'</select></label></div>';
      picker=play.querySelector('.room-options');
      picker.addEventListener('change',()=>{
        const value=picker.querySelector('#room-game').value;
        connection.send({type:'configure',game:Number(value)?'':value,count:Number(value)||connection.room.options.count,
          difficulty:Number(picker.querySelector('#room-level').value)});
      });
    }
    const game=picker.querySelector('#room-game'),level=picker.querySelector('#room-level');
    game.value=options.game||options.count;
    level.value=options.difficulty;
    level.closest('label').hidden=n===4;
  }
  function openLobby(connection) {
    const {seat,room:{code,members}}=connection;
    const portraits=members.map((_,i)=>
      '<div class="person" style="--shirt:'+uniforms[i].main+';--tint:'+uniforms[i].tint+'">'+
        '<span class="tag"></span>'+avatar(i,seat===i?'yay':'idle')+
        '<span>'+(seat===i?'你·':'')+names[i]+'</span></div>').join('');
    panel('lobby','<span id="room-transport"></span>',
      '<div class="invite-line">'+
        '<button type="button" data-act="show-qr" class="qr-preview" aria-label="放大房間 QR Code">'+
          roomQR(code)+'<span class="qr-zoom">'+icon('expand')+'撳碼放大</span></button>'+
        '<div class="invite-details"><p class="qr-label">掃碼直接入房</p>'+
          '<div class="room-id">房號 <b id="code">'+code+'</b></div>'+
          button('copy-room','複製邀請連結','','network')+'</div>'+
      '</div><div class="room-play">'+
        '<input id="invite" aria-label="邀請連結" readonly hidden>'+
        '<div class="players">'+portraits+'</div><div class="instructions"></div>'+
        '<p class="subtle" id="room-note" role="status"></p><div class="actions"></div>'+
      '</div>',{back:'exit-room',start:'[data-act="show-qr"]'});
  }
  // Signaling changes the roster several times as friends arrive. Keep the
  // invitation, audio control and active settings mounted throughout.
  let lastActions='';
  function lobby(connection,returnToQR=false) {
    const {seat,room}=connection;
    const {members,host,code}=room;
    const isHost=host===seat;
    const help=linkHelp(room,seat);
    const n=members.filter(m=>m==='here').length;
    const initial=document.querySelector('.panel-lobby #code')?.textContent!==code;
    if(initial) openLobby(connection);
    document.getElementById('room-transport').textContent=modeLabel(room.mode);
    const play=document.querySelector('.panel-lobby .room-play');
    const status={pending:'連緊',failed:'斷線',unsupported:'唔支援',ready:'已連'};
    play.querySelectorAll('.person').forEach((el,i)=>{
      const state=members[i];
      const tag=state==='cpu'?'等朋友':state==='away'?'留位中':i===host?'房主':status[room.links?.[i]]||'玩家';
      el.className='person '+state;
      el.querySelector('.tag').textContent=(i+1)+'P '+tag;
    });
    setupFields(play,connection,isHost,n);
    const note=play.querySelector('#room-note');
    note.className='subtle';
    note.textContent=help.hint||(n<2?'等多一位朋友就可以開始，空位由電腦補上。':
      n<4?'未滿四人嘅空位由電腦補上。':'四位同學到齊，準備開場！');
    const controls=help.actions+(isHost?button('start-room','開始派對','primary',help.hint?'':'start',
      n<2||help.hint?'disabled':''):help.actions?'':'<p class="waiting">等房主開始…</p>');
    const actions=play.querySelector('.actions');
    if(initial || controls!==lastActions) {
      const restore=actions.contains(document.activeElement);
      actions.innerHTML=lastActions=controls;
      decorate(actions);
      if(restore || (initial && !returnToQR && isHost && n>=2))
        focus(actions.querySelector('button:enabled')||document.querySelector('[data-act="show-qr"]'));
    }
  }
  function showInvite(connection,select) {
    const el=document.getElementById('invite');
    if(!el) return;
    el.value=Online.invite(connection.code);el.hidden=false;
    if(select) {el.focus();el.select();}
  }
  async function copy(connection) {
    const label=document.querySelector('[data-act="copy-room"] span');
    try {
      await navigator.clipboard.writeText(Online.invite(connection.code));
      label.textContent='已複製連結！';
      const note=document.getElementById('room-note');
      if(note) note.textContent='將連結傳畀朋友，佢哋揀「連機對戰」就會加入呢間房。';
    } catch {
      showInvite(connection,true);
      const note=document.getElementById('room-note');
      if(note) note.textContent='請長撳上面條連結複製，再傳畀朋友。';
    }
  }
  return {entry,selectMode,connecting,linkHelp,linking,note,lobby,copy,showQR,updateCount};
}
