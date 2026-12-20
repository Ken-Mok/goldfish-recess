'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Channel,offer,settle,peerInfo,iceSignal,peerBoundary}=require('./peer-boundary.js');

const input={type:'input',run:1,held:4,pressed:4};
const hello={type:'hello'};
const kinds=messages=>messages.map(m=>m.kind);
const wire=boundary=>boundary.sent.filter(m=>m.type==='wire').map(m=>[m.to,m.state]);
const packetTypes=channel=>channel.sent.map(raw=>JSON.parse(raw).type);
const relay=(packet,from,info)=>({...packet,from,peer:info.peers[from]});

async function readyOwner(owner,pc,signal) {
  const answer=owner.links.accept({...offer,kind:'answer',from:signal.to,peer:signal.peer,id:signal.id});
  pc.remote.resolve();
  await answer;
  pc.channel.open();
  pc.channel.message(hello);
}

function assertClosed(pc,channel) {
  assert.equal(pc.closes,1,'peer closed once');
  assert.equal(channel.closes,1,'channel closed once');
}

test('the host offers first and each end buffers ICE until its remote description is applied',async t=>{
  const hostLocal=Promise.withResolvers(),guestLocal=Promise.withResolvers();
  const owner=peerBoundary(t,0,{local:()=>hostLocal.promise});
  const guest=peerBoundary(t,1,{local:()=>guestLocal.promise});
  const info=peerInfo();
  owner.links.update(info);
  guest.links.update(info);
  assert.equal(guest.peers.length,0,'a guest waits for an offer');
  const [hostPC]=owner.peers;
  await settle();
  assert.deepEqual(hostPC.local,['offer']);
  assert.equal(hostPC.channel.label,'goldfish-v1');
  assert.equal(hostPC.ordered,true);
  hostPC.onicecandidate({candidate:iceSignal(0,1,offer.id,1)});
  assert.equal(owner.sent.length,0,'do not send candidates ahead of the offer');

  hostLocal.resolve();
  await settle();
  assert.deepEqual(kinds(owner.sent),['offer','ice']);
  const [sentOffer,hostICE]=owner.sent;
  const answering=guest.links.accept(relay(sentOffer,0,info));
  const [guestPC]=guest.peers;
  guestPC.onicecandidate({candidate:iceSignal(1,2,offer.id,2)});
  await guest.links.accept(relay(hostICE,0,info));
  assert.deepEqual(guestPC.candidates,[]);
  assert.equal(guest.sent.length,0);
  guestPC.remote.resolve();
  await settle();
  assert.equal(guestPC.candidates.length,1);
  assert.deepEqual(guestPC.local,['answer']);
  assert.equal(guest.sent.length,0,'do not send candidates ahead of the answer');

  guestLocal.resolve();
  await answering;
  assert.deepEqual(kinds(guest.sent),['answer','ice']);
  const [sentAnswer,guestICE]=guest.sent;
  await owner.links.accept(relay(guestICE,1,info));
  assert.deepEqual(hostPC.candidates,[]);
  const accepting=owner.links.accept(relay(sentAnswer,1,info));
  await owner.links.accept(relay(sentAnswer,1,info));
  hostPC.remote.resolve();
  await accepting;
  assert.deepEqual(hostPC.descriptions,['answer']);
  assert.equal(hostPC.candidates.length,1);

  const wrong=guestPC.incoming(new Channel('unrelated'));
  assert.equal(wrong.closes,1);
  hostPC.channel.open();
  hostPC.channel.message(input);
  assert.deepEqual(wire(owner),[]);
  assert.deepEqual(owner.received,[],'commands cannot precede the handshake');
  const channel=guestPC.incoming(new Channel('goldfish-v1','open'));
  const extra=guestPC.incoming();
  assert.equal(extra.closes,1);
  channel.onopen();
  assert.deepEqual(packetTypes(channel),['hello'],'an already-open guest channel sends one hello');
  const greeting=JSON.parse(channel.sent[0]);
  hostPC.channel.message(greeting);
  hostPC.channel.message(greeting);
  assert.deepEqual(wire(owner),[[1,'ready']],'duplicate hello cannot report readiness again');
  hostPC.channel.message(input);
  assert.deepEqual(owner.received.filter(([,type])=>type==='input'),[[1,'input']]);
  assert.equal(owner.timers.size,0);
  assert.equal(guest.timers.size,0);
  owner.advance(10000);
  guest.advance(10000);
  assert.equal(hostPC.closes+guestPC.closes,0,'ready links outlive the setup deadline');

  owner.links.close();
  guest.links.close();
  assertClosed(hostPC,hostPC.channel);
  assertClosed(guestPC,channel);
});

test('a pending link reaches its setup deadline once and ignores late browser callbacks',async t=>{
  for(const seat of [0,1]) {
    const boundary=peerBoundary(t,seat);
    const info=peerInfo();
    boundary.links.update(info);
    const pending=seat?boundary.links.accept(relay(offer,0,info)):null;
    await settle();
    const [pc]=boundary.peers;
    const channel=seat?pc.incoming():pc.channel;
    const [deadline]=boundary.timers;
    boundary.advance(9999);
    assert.equal(pc.closes,0);
    pc.connectionState='disconnected';
    pc.onconnectionstatechange();
    assert.equal(boundary.timers.size,2,'one connection deadline and one disconnect timer');
    const grace=[...boundary.timers].at(-1);
    boundary.advance(1);
    assertClosed(pc,channel);
    assert.equal(boundary.timers.size,0);
    assert.equal(boundary.sent.at(-1)[seat?'kind':'state'],'failed');
    const signals=boundary.sent.length;
    deadline();
    grace();
    channel.onopen();
    channel.message(input);
    pc.onconnectionstatechange();
    pc.onicecandidate({candidate:iceSignal(0,1,offer.id,1)});
    if(seat) {
      const late=pc.incoming();
      assert.equal(late.closes,1);
      pc.remote.resolve();
      await pending;
    }
    assert.equal(boundary.sent.length,signals);
    assert.deepEqual(boundary.received,[]);
    assertClosed(pc,channel);
  }
});

test('a brief interruption cancels its grace timer and a lasting interruption replaces a ready link once',async t=>{
  const owner=peerBoundary(t,0);
  owner.links.update(peerInfo());
  await settle();
  const [old]=owner.peers;
  await readyOwner(owner,old,owner.sent[0]);

  old.iceConnectionState='disconnected';
  old.oniceconnectionstatechange();
  assert.equal(owner.timers.size,1);
  owner.advance(2999);
  old.iceConnectionState='connected';
  old.oniceconnectionstatechange();
  assert.equal(owner.timers.size,0);
  owner.advance(3000);
  assert.equal(owner.peers.length,1);

  old.connectionState='disconnected';
  old.onconnectionstatechange();
  const [grace]=owner.timers;
  old.oniceconnectionstatechange();
  assert.equal(owner.timers.size,1,'both event sources still leave one grace timer');
  owner.advance(2999);
  assert.equal(old.closes,0);
  owner.advance(1);
  await settle();
  assert.equal(owner.peers.length,2);
  assertClosed(old,old.channel);
  assert.deepEqual(wire(owner),[[1,'ready'],[1,'pending']]);
  assert.equal(owner.timers.size,1,'only the replacement setup deadline remains');
  grace();
  old.channel.onerror();
  old.channel.message(input);
  old.onconnectionstatechange();
  assert.equal(owner.peers.length,2);
  assert.deepEqual(owner.received,[]);

  const fresh=owner.peers[1];
  await readyOwner(owner,fresh,owner.sent.findLast(m=>m.kind==='offer'));
  assert.deepEqual(wire(owner),[[1,'ready'],[1,'pending'],[1,'ready']]);
  assert.equal(owner.timers.size,0);
  fresh.channel.message(input);
  assert.deepEqual(owner.received,[[1,'input']]);
  owner.links.close();
  assertClosed(fresh,fresh.channel);
});

test('a replacement occupant keeps other seats connected and discards stale local descriptions and events',async t=>{
  const making=Promise.withResolvers();
  const owner=peerBoundary(t,0,{local:pc=>pc===owner.peers[0]?making.promise:undefined});
  owner.links.update(peerInfo(0,[1,2,3]));
  await settle();
  const [old,other]=owner.peers;
  assert.deepEqual(old.local,['offer']);
  await readyOwner(owner,other,owner.sent.find(m=>m.to===2));
  assert.equal(owner.timers.size,1);
  const [oldDeadline]=owner.timers;
  owner.links.update(peerInfo(0,[1,4,3]));
  making.resolve();
  await settle();
  const replacement=owner.peers[2];
  assert.equal(owner.peers.length,3);
  assertClosed(old,old.channel);
  assert.equal(other.closes,0);
  assert.equal(owner.sent.filter(m=>m.kind==='offer' && m.to===1).length,1,'only the current occupant gets an offer');

  const currentOffer=owner.sent.findLast(m=>m.kind==='offer' && m.to===1);
  assert.equal(currentOffer.peer,4);
  await owner.links.accept({...offer,kind:'answer',from:1,peer:2,id:currentOffer.id});
  assert.deepEqual(replacement.descriptions,[],'the previous occupant cannot answer the new offer');
  oldDeadline();
  old.channel.message(input);
  old.channel.onopen();
  old.channel.onclose();
  old.onicecandidate({candidate:iceSignal(1,2,offer.id,1)});
  assert.deepEqual(owner.received,[]);
  assert.equal(owner.peers.length,3);
  await readyOwner(owner,replacement,currentOffer);
  replacement.channel.message(input);
  other.channel.message(input);
  assert.deepEqual(owner.received,[[1,'input'],[2,'input']]);
  assert.deepEqual(wire(owner),[[2,'ready'],[1,'ready']]);
  assert.equal(owner.timers.size,0);
  owner.links.close();
  owner.links.close();
  assertClosed(other,other.channel);
  assertClosed(replacement,replacement.channel);
});

test('on host transfer the old channels and timers retire and only the new host starts negotiation',async t=>{
  const promoted=peerBoundary(t,1),remainingGuest=peerBoundary(t,2);
  const oldInfo=peerInfo(0,[1,2,3]);
  const nextInfo=peerInfo(1,[null,2,3]);
  const oldChannels=[];
  const oldTimers=[];
  for(const boundary of [promoted,remainingGuest]) {
    boundary.links.update(oldInfo);
    const answer=boundary.links.accept(relay(offer,0,oldInfo));
    const [oldPC]=boundary.peers;
    oldPC.remote.resolve();
    await answer;
    oldChannels.push(oldPC.incoming(new Channel('goldfish-v1','open')));
    oldPC.connectionState='disconnected';
    oldPC.onconnectionstatechange();
    oldTimers.push([...boundary.timers][0]);
    assert.equal(boundary.timers.size,1);
  }

  promoted.links.update(nextInfo);
  remainingGuest.links.update(nextInfo);
  for(const [i,boundary] of [promoted,remainingGuest].entries()) {
    const [oldPC]=boundary.peers;
    const prior=boundary.sent.length;
    assertClosed(oldPC,oldChannels[i]);
    oldTimers[i]();
    oldChannels[i].message(input);
    oldChannels[i].onopen();
    oldPC.onconnectionstatechange();
    const late=oldPC.incoming();
    assert.equal(late.closes,1);
    await boundary.links.accept(relay(offer,0,oldInfo));
    assert.deepEqual(boundary.received,[]);
    if(i) assert.equal(boundary.sent.length,prior,'the remaining guest waits for its new host');
    assert.equal(boundary.timers.size,i?0:1);
  }
  const newOffer=promoted.sent.findLast(m=>m.kind==='offer');
  assert.equal(newOffer.to,2);
  const pending=remainingGuest.links.accept(relay(newOffer,1,nextInfo));
  const guestPC=remainingGuest.peers[1];
  guestPC.remote.resolve();
  await pending;
  const hostPC=promoted.peers[1],sentAnswer=remainingGuest.sent.findLast(m=>m.kind==='answer');
  const accepting=promoted.links.accept(relay(sentAnswer,2,nextInfo));
  hostPC.remote.resolve();
  await accepting;
  hostPC.channel.open();
  const guestChannel=guestPC.incoming(new Channel('goldfish-v1','open'));
  hostPC.channel.message(JSON.parse(guestChannel.sent[0]));
  assert.deepEqual(wire(promoted),[[2,'ready']]);
  assert.deepEqual(packetTypes(guestChannel),['hello']);
  hostPC.channel.message(input);
  assert.deepEqual(promoted.received,[[2,'input']]);
  for(const boundary of [promoted,remainingGuest]) {
    assert.equal(boundary.timers.size,0);
    boundary.links.close();
    assert.equal(boundary.timers.size,0);
  }
  assertClosed(hostPC,hostPC.channel);
  assertClosed(guestPC,guestChannel);
});
