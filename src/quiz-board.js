// Render only the quiz's public view. Update the visible clock separately from the cards.
function quizBoard(root,clock,{lang,theme}={}) {
  const letters=['A','B','C'];
  const wrongGag={scroll:'燈籠都擰晒頭。',airmail:'封信兜返轉頭。',lab:'燒瓶都呆咗。'};
  const reactions={
    'sole':'得一位答啱！','all-wrong':'全班估錯！'+(wrongGag[theme]||wrongGag.scroll),'all-timeout':'夠鐘！四張白卷。'
  };
  root.innerHTML='<div class="quiz-banner"><span class="quiz-ribbon" aria-hidden="true"></span><span class="quiz-number"></span><span class="quiz-ribbon" aria-hidden="true"></span></div>'+
    '<h3 class="quiz-question"></h3><div class="quiz-options">'+letters.map(letter=>
      '<div class="quiz-card"><b>'+letter+'</b><span></span></div>').join('')+'</div>'+
    '<div class="quiz-seats">'+[1,2,3,4].map(seat=>'<div><b>'+(seat===1?'你':seat+'P')+
      '</b><i class="quiz-face" hidden aria-hidden="true"></i><span></span></div>').join('')+'</div>'+
    '<p class="quiz-punchline" hidden></p>';
  const number=root.querySelector('.quiz-number');
  const prompt=root.querySelector('.quiz-question');
  const cards=Array.from(root.querySelectorAll('.quiz-card'));
  if(lang) {
    prompt.lang=lang;
    for(const card of cards) card.lastElementChild.lang=lang;
  }
  const seats=Array.from(root.querySelectorAll('.quiz-seats div')).map(tile=>({
    tile,face:tile.querySelector('i'),status:tile.querySelector('span')
  }));
  const punchline=root.querySelector('.quiz-punchline');
  const guide=root.closest('.screen').querySelector('.quiz-guide');
  const write=(el,text)=>{if(el.textContent!==text) el.textContent=text;};
  let shown;
  return {draw(s){
    const reveal=s.reveal;
    write(clock,reveal?'揭曉':Math.ceil(s.left/60)+' 秒');
    const key=s.id+':'+s.phase+':'+s.ready.map(Number).join('');
    if(key===shown) return;
    shown=key;
    root.dataset.phase=s.phase;
    if(reveal) root.dataset.outcome=reveal.outcome;
    else delete root.dataset.outcome;
    write(number,'第 '+(s.index+1)+' / '+s.count+' 題'+(s.index===s.count-1?'　雙倍分':''));
    write(prompt,s.prompt);
    for(const [i,card] of cards.entries()) {
      write(card.lastElementChild,s.options[i]);
      card.classList.toggle('correct',reveal?.correct===i);
    }
    for(const [i,{tile,face,status}] of seats.entries()) {
      face.hidden=!reveal;
      if(reveal) {
        const pick=reveal.picks[i];
        tile.dataset.reaction=pick===null?'timeout':pick===reveal.correct?'correct':'puzzled';
        write(status,(pick===null?'未答':letters[pick])+'　+'+reveal.gains[i]);
      } else {
        delete tile.dataset.reaction;
        write(status,s.ready[i]?'已揀':'未揀');
      }
    }
    punchline.hidden=!reveal;
    write(punchline,reveal?.punchline??'');
    write(guide,reveal?(reactions[reveal.outcome]||'啱嘅係 '+letters[reveal.correct]):
      s.ready[0]?'揀咗喇，等埋大家':'揀 A、B 或 C');
  }};
}
