'use strict';

const assert=require('node:assert/strict');
const test=require('node:test');
const scoreAnnouncements=require('../src/score-announcer.js');

function announcer() {
  const writes=[];
  let text='';
  const region={
    get textContent() {return text;},
    set textContent(value) {text=value;writes.push(value);}
  };
  return {speech:scoreAnnouncements(region),writes};
}

test('rapid gains and losses stay in one net update and later bursts are spaced apart',()=>{
  const {speech,writes}=announcer();
  speech.reset(0);
  speech.update(2,100);
  speech.update(5,200);
  speech.update(4,600);
  speech.update(4,799);
  assert.deepEqual(writes,[]);
  speech.update(4,800);
  assert.deepEqual(writes,['加 4 分，而家 4 分。']);
  speech.update(6,1100);
  speech.update(1,2000);
  speech.update(1,3299);
  assert.equal(writes.length,1);
  speech.update(1,3300);
  assert.deepEqual(writes,['加 4 分，而家 4 分。','扣 3 分，而家 1 分。']);
});

test('a net-zero burst stays quiet and a warning holds the next message until it clears',()=>{
  const {speech,writes}=announcer();
  speech.reset(5);
  speech.update(8,100);
  speech.update(5,500);
  speech.update(5,1500);
  speech.update(2,1600,true);
  speech.update(1,2800,true);
  speech.update(1,3299);
  assert.deepEqual(writes,[]);
  speech.update(1,3300);
  assert.deepEqual(writes,['扣 4 分，而家 1 分。']);
});

test('reset cancels pending speech and silently starts at the score on the resumed board',()=>{
  const {speech,writes}=announcer();
  speech.reset(3);
  speech.update(5,100);
  speech.reset(5);
  speech.update(5,3000);
  assert.deepEqual(writes,[]);
  speech.update(4,3100);
  speech.update(4,4000);
  speech.update(8,4100);
  speech.reset();
  speech.update(13,5200);
  speech.update(13,7300);
  assert.deepEqual(writes,['扣 1 分，而家 4 分。','']);
  speech.update(14,7500);
  speech.update(14,8400);
  assert.equal(writes.at(-1),'加 1 分，而家 14 分。');
});
