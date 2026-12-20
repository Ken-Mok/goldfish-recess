// Render only the quiz's public view. Update the visible clock separately from the cards.
function quizBoard(root,clock) {
  root.innerHTML='<div class="quiz-banner"><span class="quiz-ribbon" aria-hidden="true"></span><span class="quiz-number"></span><span class="quiz-ribbon" aria-hidden="true"></span></div>'+
    '<h3 class="quiz-question"></h3><div class="quiz-options">'+['A','B','C'].map(letter=>
      '<div class="quiz-card"><b>'+letter+'</b><span></span></div>').join('')+'</div>'+
    '<div class="quiz-seats">'+[1,2,3,4].map(seat=>'<div><b>'+(seat===1?'你':seat+'P')+'</b><span></span></div>').join('')+'</div>'+
    '<p class="quiz-punchline" hidden></p>';
  const number=root.querySelector('.quiz-number');
  const prompt=root.querySelector('.quiz-question');
  const cards=Array.from(root.querySelectorAll('.quiz-card'));
  const seats=Array.from(root.querySelectorAll('.quiz-seats span'));
  const punchline=root.querySelector('.quiz-punchline');
  const guide=root.closest('.screen').querySelector('.quiz-guide');
  const write=(el,text)=>{if(el.textContent!==text) el.textContent=text;};
  return {draw(s){
    const reveal=s.reveal;
    if(root.dataset.phase!==s.phase) root.dataset.phase=s.phase;
    write(number,'第 '+(s.index+1)+' / '+s.count+' 題'+(s.index===s.count-1?'　雙倍分':''));
    write(prompt,s.prompt);
    write(clock,reveal?'揭曉':Math.ceil(s.left/60)+' 秒');
    for(const [i,card] of cards.entries()) {
      write(card.lastElementChild,s.options[i]);
      card.classList.toggle('correct',reveal?.correct===i);
    }
    for(const [i,el] of seats.entries()) {
      const pick=reveal?.picks[i];
      write(el,reveal?(pick===null?'未答':['A','B','C'][pick])+'　+'+reveal.gains[i]:
        s.ready[i]?'已揀':'未揀');
    }
    punchline.hidden=!reveal;
    write(punchline,reveal?.punchline??'');
    if(guide) write(guide,reveal?'啱嘅係 '+['A','B','C'][reveal.correct]:s.ready[0]?'揀咗喇，等埋大家':'揀 A、B 或 C');
  }};
}
