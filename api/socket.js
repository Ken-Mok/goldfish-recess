'use strict';

const {AsyncLocalStorage} = require('node:async_hooks');
const {getCache} = require('@vercel/functions');
const {makeServer} = require('../server/main.js');

// Cache access needs the Vercel request context, including inside timer ticks.
function cacheForRequest() {
  const run=AsyncLocalStorage.snapshot();
  // See docs/room-checkpoints.md for supported shapes and the release checklist.
  const cache=getCache({namespace:'goldfish-recess-v2'});
  return {
    get:key=>run(()=>cache.get(key)),
    set:(key,value,options)=>run(()=>cache.set(key,value,options))
  };
}
module.exports=makeServer({page:'',vercel:true,cacheForRequest}).server;
