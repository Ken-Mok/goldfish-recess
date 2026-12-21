// Presentation for a single phone viewer. Read the same public board for
// offline, hosted and guest play. Never send input or run a second clock here.
const Phone = (() => {
  'use strict';
  function text(el,value) {
    if(el.textContent!==value) el.textContent=value;
  }
  const answers=g=>['music','math','memory'].includes(g.id);
  // Only override instructions that refer to a keyboard symbol or rely
  // on a generic action button. Scoring and other tips stay in the catalog.
  const wording={
    shells:{rule:'推搖桿執貝殼。撳「吹泡泡」推開人，執到波撳「掟」打最近嘅對手。'},
    buns:{tip:'推搖桿撞開對手，撳「掟批」整人。見批飛嚟就走出紅圈。'},
    lights:{rule:'綠燈同黃燈都跑得，推搖桿搶金幣，撳「衝刺」加速，避開雪糕筒。'},
    fishing:{rule:'推搖桿沿池邊行，魚影有黃圈就撳「拋竿」。浮波沉低先撳「收絲」。'},
    flight:{rule:'左右移，向下急降，放手慢慢滑落。向上推唔會升！撳「飛高」升一截，撳實只升一次。'},
    hurdles:{rule:'推搖桿搶綠色捷徑，或者撳「跳起」過欄。'},
    balloons:{rule:'推搖桿喺水池走位，撳實「發射」向上射，射中對手會推開佢。'},
    treasure:{rule:'推搖桿去寶箱旁邊撳實「開箱」，未開完放手或者走開會中斷。'},
    math:{rule:'撳計出嚟大啲嗰邊嘅箭嘴，兩邊一樣就撳中間粒星。'},
    music:{rule:'圖案入白圈嗰陣，照圖案撳箭嘴或者星星。'},
    parcel:{rule:'揸彈撳實「傳彈」，推搖桿追人，入圈就傳。空手撳「開盾」擋炸彈。'},
    dragon:{rule:'推搖桿划去綠色箭嘴。靠近撳「潑水」，見浪撳「擋浪」，回氣緊都擋到。'},
    hoops:{rule:'跑去執波，貼住對手撳「偷波」。有波就撳實「儲力」，白線到綠色放手射籃。'},
    orders:{tip:'推搖桿行埋去就會拎，食材會補貨。撳「放蕉皮」跣人。'}
  };
  const instructions=game=>({...game,...wording[game.id]});
  function handLabel(part,leftHand) {
    if(part==='揀答案') return 'A、B、C 照排';
    if(part==='搖桿') return leftHand?'右手推搖桿':'左手推搖桿';
    return (leftHand?'左手':'右手')+part;
  }
  function preference(game,leftHand) {
    const part=game.quiz?'揀答案':game.steer?'搖桿':answers(game)?'整蠱':'出招';
    return '<div class="instructions hand-preference"><span>'+handLabel(part,leftHand)+'</span>'+
      '<button type="button" data-act="hand" data-part="'+part+'" aria-pressed="'+leftHand+'">'+
      '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M2 6h15l-4-4m5 12H3l4 4"/></svg>手掣調位</button></div>';
  }
  function showPreference(button,leftHand) {
    button.setAttribute('aria-pressed',leftHand);
    text(button.previousElementSibling,handLabel(button.dataset.part,leftHand));
  }
  function markup(game) {
    const meter=game.id==='hoops'?'<div class="power-track" role="meter" aria-label="你嘅力度" aria-valuemin="0" aria-valuemax="100">'+
      '<span class="power-goal"></span><span class="power-centre"></span><span class="power-pin"></span></div>':'';
    return '<div class="play-hint phone-guide"><span class="place"></span><span class="instruction"></span>'+
      (meter||'<span class="gap"></span>')+'</div>';
  }
  function hoops(s,p,track) {
    // Keep the bar in place while running for a rebound. An empty hand
    // should never preview the next target, even on the offline board.
    const idle=!p.hasBall && !p.cd;
    if(track.idle!==idle) {
      track.idle=idle;
      for(const mark of track.children) mark.hidden=idle;
      if(idle) {
        track.setAttribute('aria-hidden','true');
        track.removeAttribute('aria-valuenow');
        track.target=track.margin=track.value=undefined;
        for(const key of ['--target','--power','--margin','--perfect']) track.style.removeProperty(key);
      } else track.removeAttribute('aria-hidden');
    }
    if(idle) {
      const near=s.players.some(q=>q.hasBall && s.tick-q.catchTick>=33 && Math.hypot(q.x-p.x,q.y-p.y)<=32);
      if(s.tick<p.reachAt) return ['等一等','回氣中','推搖桿追波','wait'];
      return near?['偷波','快撳','對手貼身！而家偷波','go']:['偷波','貼近撳','跑去執波，埋身偷波',''];
    }
    const {range}=s.game;
    const narrow=p.cd?p.narrow:s.tick<p.hitUntil;
    const margin=narrow?range.narrow:range.normal;
    const target=p.cd?p.lastTarget:p.target;
    const power=p.cd?p.power:p.charge;
    const value=Math.round(power*100);
    if(track.target!==target || track.margin!==margin) {
      track.target=target;track.margin=margin;
      track.style.setProperty('--target',target*100+'%');
      track.style.setProperty('--margin',margin*100+'%');
      track.style.setProperty('--perfect',range.perfect*100+'%');
    }
    if(track.value!==value) {
      track.value=value;
      track.style.setProperty('--power',value+'%');
      track.setAttribute('aria-valuenow',value);
    }
    if(p.cd) {
      if(p.made) return ['入波！','+'+p.made+' 分',p.made===3?'正中黃線':'入咗！','go'];
      return power<target?['太輕','再試吓','遲少少放','wait']:['太重','再試吓','早少少放','wait'];
    }
    if(Math.abs(power-target)<margin) return ['放手','射籃','而家放手！','go'];
    if(power>target) return ['放手','再試吓','過咗綠色位','stop'];
    return ['儲力',power?'撳住':'撳實',narrow?'綠色收窄咗':'到綠色放手',''];
  }
  const lights={
    green:['衝刺','撳一下','綠燈！推搖桿搶金幣','go'],
    yellow:['仲衝得','黃燈','自己揀幾時停',''],
    red:['停手','紅燈','紅燈！放開搖桿，唔好衝刺','stop']
  };
  // A cue is [primary verb, gesture, one-line tip, tone]. For three-way
  // prompts, keep the printed symbols in place even after a player commits.
  const message=(tip,tone='')=>[null,null,tip,tone];
  const seconds=time=>Math.ceil(time)+' 秒';
  function beach(s,p) {
    if(p.wash) return ['上岸中',seconds((p.wash.end-s.tick)/Recess.FPS),'畀浪捲走咗，等一等','wait'];
    if(p.hurt) return ['暈咗','等一等','中招喇，好快行得','wait'];
    return p.hasBall?['掟','沙灘波','撳一下掟波打對手','go']:
      p.cd?['回氣中',seconds(p.cd),'繼續執貝殼，金色有 3 分','wait']:
        ['吹泡泡','撳一下','推搖桿執貝殼，撳掣吹泡泡',''];
  }
  function warning(s,p) {
    if(p.incoming) {
      if(s.id==='flight') return '番薯飛埋嚟！快撳「擋」';
      if(s.id==='buns') return '有批飛埋嚟，快閃開！';
      if(s.id==='dragon') return '有浪！即刻撳掣擋';
      return '快撳「擋」！有人整你';
    }
    if(s.id!=='shells' || p.wash || p.hurt) return;
    // Only repeat a warning that already exists on this frame.
    if(s.tide && s.tick<=s.tide.crest && p.y<=s.tide.limit) return '大浪嚟喇！向下走過紅線';
    if(s.throws.some(t=>t.to===p.i && Math.hypot(t.x-p.x,t.y-p.y)<=19)) return '紅圈瞄住你，快走開！';
  }
  function bomb(s,p) {
    if(s.burst) return ['爆咗','等一等',s.owner===p.i?'炸彈爆咗，你中招喇':'避過炸彈！','wait'];
    if(s.owner===p.i) {
      if(s.recipient>=0) return ['傳緊','等一等','炸彈飛緊，接到先安全','wait'];
      if(p.hurt) return ['彈返嚟','等一等','對手擋到！準備再傳','wait'];
      return s.passTo>=0?['傳彈','撳實','傳畀 '+(s.passTo+1)+'P！','go']:['傳彈','撳實','你有炸彈！追人入圈就傳',''];
    }
    const incoming=s.recipient===p.i;
    if(p.shield) return ['開盾中','擋一次','護盾開咗，可以擋炸彈','go'];
    const wait=Math.max(p.cd,(p.hitUntil-s.tick)/Recess.FPS);
    if(wait>0) return ['等回盾',seconds(wait),'暫時擋唔到炸彈','wait'];
    return ['開盾','撳一下',incoming?'炸彈飛過嚟！快開盾':'炸彈飛向你先開盾',incoming?'go':''];
  }
  function cue(s,p,track) {
    const cooldown=seconds((p.readyAt-s.tick)/Recess.FPS);
    switch(s.id) {
      case 'shells':return beach(s,p);
      case 'lights':return s.phase!=='red' && p.cd?
        ['回氣中',seconds(p.cd),s.phase==='green'?'綠燈，繼續搶金幣':'黃燈，準備停低','wait']:lights[s.phase];
      case 'hoops':return hoops(s,p,track);
      case 'balloons':return s.tick<p.hitUntil?
        ['塞咗喉','等一等','仲可以移動搶道具','wait']:
        [p.power==='rapid'?'連射':p.power==='spread'?'散彈':'發射','撳實',p.power?'強化中！仲有 '+seconds((p.powerUntil-s.tick)/Recess.FPS):'走位搶道具，撳實連射',p.power?'go':''];
      case 'hurdles':
        if(p.hurt) return ['絆親','稍等','企返穩先可以再跳','wait'];
        return p.cd?['等落地','稍等','落地先可以再跳','wait']:
          ['跳起','撳一下','搶綠色捷徑，或者跳過欄',''];
      case 'flight':
        if(s.tick<p.hitUntil) return ['飛高','撳一下','左右同急降慢一半　'+seconds((p.hitUntil-s.tick)/Recess.FPS),''];
        return s.tick<p.boostUntil?
          ['飛高','撳一下','加速中！仲有 '+seconds((p.boostUntil-s.tick)/Recess.FPS),'go']:
          ['飛高','撳一下','撳一下飛高，推落急降',''];
      case 'fishing':
        if(p.reel===1) return ['釣到！','等下竿','釣到魚喇！','go'];
        if(p.reel===-1 || s.phase==='end') return ['走甩咗','等下竿','等下一竿再試','wait'];
        if(p.cast<0) {
          if(s.phase==='bite') return ['等一等','等下竿','下一批魚影就嚟喇','wait'];
          return p.focus>=0?['拋竿','撳一下',s.objects[p.focus].gold?'金魚！快手拋竿':'撳掣向黃圈拋竿','go']:
            ['拋竿','靠近先','沿池邊行近魚影',''];
        }
        return s.phase==='bite'?['收絲！','撳一下','浮波沉咗！而家撳','go']:
          ['等一等','未咬鈎','等浮波沉先收絲','wait'];
      case 'buns':case 'dragon': {
        const boat=s.id==='dragon';
        if(boat && p.incoming) return ['擋浪','快撳！','有浪！即刻撳掣擋','stop'];
        const tip=boat?
          (s.tick<p.boostUntil?'順流加速！小心石頭':'划去綠色箭嘴，避開石頭'):'睇落點接包，避開炸彈';
        if(p.hurt) return ['暈咗','等一等','中招喇，等一等','wait'];
        if(p.readyAt>s.tick) return ['回氣中',cooldown,tip,'wait'];
        if(!Recess.canTrick(s,p)) return ['收招','就完喇',tip,'wait'];
        if(boat && !s.players.some(q=>q!==p && !q.incoming && s.tick>=q.safeUntil && Math.hypot(q.x-p.x,q.y-p.y)<=s.game.reach))
          return ['潑水','靠近先',tip,'wait'];
        return [boat?'潑水':'掟批','撳一下',tip,''];
      }
      case 'parcel':return bomb(s,p);
      case 'music':return message('圖案入白圈就撳同一粒掣');
      case 'orders': {
        if(p.hurt) return ['跣低','等一等','拎咗嘅嘢仲喺度','wait'];
        const item=({1:'魚蛋',4:'包',2:'凍飲'})[p.order[p.cursor]];
        const tip=item?'跟單去拎'+item+'　'+p.cursor+' / '+p.order.length:'拎齊喇！去綠色窗口交餐';
        return p.cd?['蕉皮',seconds(p.cd),tip,'wait']:['放蕉皮','撳一下',tip,item?'':'go'];
      }
      case 'memory':
        if(s.phase==='show') return message('記住次序，未使撳');
        if(s.phase==='reveal') return message('對答案！綠色啱，紅色錯');
        if(p.answers.length===s.sequence.length) return message('答完喇，等埋大家','wait');
        return message('照次序撳　'+p.answers.length+' / '+s.sequence.length,'go');
      case 'treasure': {
        const box=s.objects.find(o=>o.by===p.i);
        if(p.hurt) return ['暈咗','等一等','行返近啲再試','wait'];
        if(box?.warn) return ['放手！','假箱','有骷髏！快放手','stop'];
        if(box) return ['開緊','撳住','開緊箱，唔好走開','go'];
        return ['開箱','撳實','行近開箱，見骷髏就放手',''];
      }
      case 'math':
        if(s.phase==='reveal') return message('睇吓答啱未！');
        if(p.answer) return message('已揀好，等揭曉','wait');
        return message('揀大嗰邊，相等撳星星');
    }
  }
  function position(s,p,place,gap) {
    let higher=0,tied=false,closest=Infinity;
    for(const other of s.players) {
      if(other.i===p.i) continue;
      const diff=other.score-p.score;
      if(diff>0) {higher++;closest=Math.min(closest,diff);}
      if(diff===0) tied=true;
    }
    text(place,(tied?'並列':'')+'第'+(higher+1)+'名');
    if(gap) text(gap,higher?'差 '+closest+' 分追上':tied?'':'領先緊！');
  }
  function attach(root,seat,leftHand) {
    root.querySelector('.personal').classList.toggle('left-hand',leftHand);
    // Flip the groups while keeping answer arrows in physical left/right order.
    for(const key of root.querySelectorAll('[data-bit="1"],[data-bit="2"]')) {
      key.dataset.slot=(key.dataset.bit==='1')!==leftHand?'first':'last';
    }
    const guide=root.querySelector('.phone-guide');
    const hint=guide.querySelector('.instruction');
    const place=guide.querySelector('.place'),gap=guide.querySelector('.gap');
    const track=guide.querySelector('.power-track');
    const action=root.querySelector('.action-key');
    const symbol=action.querySelector('.symbol');
    const name=action.querySelector('.action-name');
    const prank=root.querySelector('.prank-key .symbol');
    return state=>{
      const player=state.players[seat];
      const [verb,gesture,tip,tone]=cue(state,player,track);
      const alert=warning(state,player);
      position(state,player,place,gap);
      text(hint,alert||tip);
      const mood=alert?'stop':tone;
      if(guide.dataset.tone!==mood) guide.dataset.tone=mood;
      if(prank) text(prank,player.incoming?'擋':state.tick<player.readyAt?Math.ceil((player.readyAt-state.tick)/Recess.FPS)+'秒':'整');
      if(!verb) return;
      text(symbol,verb);
      text(name,gesture);
      if(action.dataset.tone!==tone) action.dataset.tone=tone;
      const label=(seat+1)+'P '+verb+'，'+gesture;
      if(action.getAttribute('aria-label')!==label) action.setAttribute('aria-label',label);
    };
  }
  return {answers,instructions,preference,showPreference,markup,attach};
})();
