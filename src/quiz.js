// The bank stores the correct option's original index. Only view() supplies a board.
const cantoneseQuiz={
  id:'quizZh',title:'爆笑中文版',icon:'quiz',
  bank:[
    ['zh-01','「日」加一豎，只凸出個頂，會變咩字？',['由','甲','申'],0,'係「由」！頂上條天線收到小息鐘喇。'],
    ['zh-02','兩個「木」拍住膊頭，合埋係咩字？',['本','林','森'],1,'兩棵樹排好隊，第三棵仲喺樹蔭瞓緊。'],
    ['zh-03','圖書館叫大家細聲啲。點同朋友打招呼最靜？',['拍枱兩下','敲杯叫佢','寫低「你好」'],2,'鉛筆冇嗌過，只係寫到個筆尖都踮起腳。'],
    ['zh-04','擦膠幫手擦走鉛筆字。枱面會多咗咩？',['一把長間尺','一堆擦膠碎','一盒新鉛筆'],1,'擦膠做完嘢，留低一堆自己嘅碎髮。'],
    ['zh-05','「人」靠住棵「木」唞氣，合埋係咩字？',['休','何','體'],0,'棵樹今日代班做靠背，唔使搬櫈喇。'],
    ['zh-06','「你食咗飯未」係問題，句尾用咩符號？',['。','、','？'],2,'問號條尾彎到似把匙羹，睇嚟佢都肚餓。'],
    ['zh-07','「問」行出道門。拎走外面個「門」，剩低咩字？',['日','口','目'],1,'道門收工喇，個口仲有問題想問。'],
    ['zh-08','「好」送走左邊個「女」，右邊仲有咩字？',['了','小','子'],2,'個「子」仲等緊接放學，所以遲一步走。'],
    ['zh-09','想知一本故事書每一章由第幾頁開始，睇邊度最快？',['目錄','封底','空白頁'],0,'目錄係紙做嘅帶路同學，最叻就係指路唔出聲。'],
    ['zh-10','黑板淨係寫住「我冇留低任何字」。上面有幾多個中文字？',['零個','八個','七個'],2,'七個字留低張字條，話自己冇留低。']
  ]
};
function schoolQuiz({choices,FPS,flag},{bank,...identity}=cantoneseQuiz) {
  const answerTicks=480,revealTicks=192,questions=10;
  const game={
    ...identity,quiz:true,keys:7,
    seconds:questions*(answerTicks+revealTicks)/FPS,
    rule:`共 ${questions} 題，每題 ${answerTicks/FPS} 秒。撳 A、B 或 C，揀咗就鎖定。`,
    tip:'答啱 100 分，最快答啱加 50，連續答啱每三題再加 50。尾題雙倍！'
  };
  function shuffle(items,rng) {
    for(let i=items.length-1;i>0;i--) {
      const j=Math.floor(rng()*(i+1));
      [items[i],items[j]]=[items[j],items[i]];
    }
    return items;
  }
  function question(s) {
    s.phase='answer';s.phaseAt=s.tick;
    const card=s.deck[s.index];
    for(const p of s.players) {
      p.pick=null;p.pickAt=null;p.gain=0;
      if(!p.cpu) continue;
      const top=[410,307,214][s.difficulty];
      p.answerAt=45+Math.floor(s.botRng()*(top-44));
      const offset=s.botRng()<[.35,.56,.75][s.difficulty]?0:1+Math.floor(s.botRng()*2);
      p.plan=choices[(card.correct+offset)%choices.length];
    }
  }
  const init=s=>{
    s.deck=shuffle(bank.slice(),s.rng).slice(0,questions).map(([id,prompt,options,key,punchline])=>{
      const order=shuffle([0,1,2],s.rng);
      return {id,prompt,options:order.map(i=>options[i]),correct:order.indexOf(key),punchline};
    });
    for(const p of s.players) {p.streak=0;p.previousHeld=0;}
    s.index=0;question(s);
  };
  function reveal(s,elapsed) {
    const {correct}=s.deck[s.index];
    const fastest=Math.min(...s.players.filter(p=>p.pick===correct).map(p=>p.pickAt));
    for(const p of s.players) {
      if(p.pick!==correct) {p.streak=0;continue;}
      p.streak++;
      p.gain=(100+(p.pickAt===fastest?50:0)+(p.streak%3===0?50:0))*(s.index===questions-1?2:1);
      p.score+=p.gain;
    }
    s.skipped=(s.skipped||0)+answerTicks-elapsed;
    s.phase='reveal';s.phaseAt=s.tick;
  }
  function bot(s,p) {
    return flag(s.phase==='answer' && s.tick-s.phaseAt===p.answerAt?p.plan:0);
  }
  function tick(s,inputs) {
    const elapsed=s.tick-s.phaseAt;
    for(const p of s.players) {
      const cmd=inputs[p.i],held=cmd.held??cmd.pressed??0;
      // The hub supplies ordered physical edges, including taps released
      // between steps. The scalar form requires an unambiguous rising edge.
      const presses=Array.isArray(cmd.taps)?cmd.taps:cmd.pressed&p.previousHeld?[]:[cmd.pressed];
      p.previousHeld=held;
      if(s.phase!=='answer' || p.pick!==null) continue;
      const bit=presses.find(bit=>choices.includes(bit));
      if(bit) {p.pick=choices.indexOf(bit);p.pickAt=s.tick;}
    }
    if(s.phase==='answer') {
      if(elapsed===answerTicks || s.players.every(p=>p.pick!==null)) reveal(s,elapsed);
    } else if(elapsed===revealTicks && s.index<questions-1) {
      s.index++;question(s);
    }
  }
  function view(s) {
    const {id,prompt,options,correct,punchline}=s.deck[s.index];
    const revealed=s.phase==='reveal';
    const board={id,prompt,options:options.slice(),phase:s.phase,index:s.index,count:questions,
      left:Math.max(0,(revealed?revealTicks:answerTicks)-(s.tick-s.phaseAt)),
      ready:s.players.map(p=>p.pick!==null)};
    if(revealed) board.reveal={correct,punchline,picks:s.players.map(p=>p.pick),gains:s.players.map(p=>p.gain)};
    return board;
  }
  return {game,init,bot,tick,view};
}
if(typeof module!=='undefined' && module.exports) module.exports=schoolQuiz;
