// Batch only the viewer's score. The caller supplies the display clock, so
// there is no pending timer that can speak after a pause or a result.
function scoreAnnouncements(region) {
  // Keep the batch shorter than the maths reveal.
  const batchMs=700,spacingMs=2500,warningGapMs=500;
  let lastScore,batchAt=Infinity,nextSpeechAt=0,quietUntil=0;
  function reset(score) {
    lastScore=score;batchAt=Infinity;nextSpeechAt=quietUntil=0;
    if(region.textContent) region.textContent='';
  }
  function update(score,now,priority=false) {
    if(priority) quietUntil=now+warningGapMs;
    if(lastScore===undefined) lastScore=score;
    if(score===lastScore) {batchAt=Infinity;return;}
    if(batchAt===Infinity) batchAt=now+batchMs;
    if(now<Math.max(batchAt,nextSpeechAt,quietUntil)) return;
    const delta=score-lastScore;
    region.textContent=(delta>0?'加 ':'扣 ')+Math.abs(delta)+' 分，而家 '+score+' 分。';
    lastScore=score;batchAt=Infinity;nextSpeechAt=now+spacingMs;
  }
  return {reset,update};
}
if(typeof module!=='undefined' && module.exports) module.exports=scoreAnnouncements;
