'use strict';

let coreReady,dispatch;
function studyCore(request){
  dispatch??=makeDispatcher();
  return dispatch(request);
}
function ensureCore(){
  if(typeof examCoreWasm!=='undefined')return Promise.resolve();
  return coreReady??=reviewAsset(globalThis.studyWasmURL).catch(e=>{coreReady=null;throw e;});
}
function makeDispatcher(){
  const bytes = Uint8Array.from(atob(examCoreWasm), character => character.charCodeAt(0));
  const core = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  const encode = new TextEncoder();
  const decode = new TextDecoder();
  return request => {
    const input = encode.encode(JSON.stringify(request));
    const pointer = core.prepare_exchange(input.length);
    new Uint8Array(core.memory.buffer, pointer, input.length).set(input);
    const reply = core.dispatch();
    const value = JSON.parse(decode.decode(new Uint8Array(core.memory.buffer, reply, core.reply_length())));
    if (value.error) throw new Error(value.error);
    return value;
  };
}

const normalizeStudyText = value => value.normalize('NFKC').toLowerCase().trim();
