// This file runs in a disposable Worker, never on the UI thread.
const encoder = new TextEncoder();
const decode = bytes => new TextDecoder().decode(bytes);
const bytesOf = raw => Uint8Array.from(atob(raw), c=>c.charCodeAt(0));

// XCC emits a single, non-shared Wasm32 memory. Give it a hard upper bound
// before instantiation, preserving the original initial size and any lower limit.
function boundedModule(bytes) {
  let pos = 8;
  function uint() {
    let n=0;
    for(let i=0;i<5 && pos<bytes.length;i++){
      const b=bytes[pos++];
      n+=(b&127)*2**(7*i);
      if(b<128)return n;
    }
    throw Error('模块格式错误');
  }
  while(pos<bytes.length){
    const at=pos, type=bytes[pos++], size=uint(), end=pos+size;
    if(end>bytes.length)throw Error('模块不完整');
    if(type===5){
      if(uint()!==1)break;
      const flags=uint(), start=pos, min=uint(), initial=bytes.slice(start,pos);
      const limit=Math.min(512,flags===1?uint():512);
      if(flags>1||pos!==end||min>limit)break;
      const max=limit<128?[limit]:[128|(limit&127),limit>>7];
      const section=[1,1,...initial,...max];
      const out=new Uint8Array(at+2+section.length+bytes.length-end);
      out.set(bytes.subarray(0,at));
      out.set([5,section.length,...section],at);
      out.set(bytes.subarray(end),at+2+section.length);
      return new WebAssembly.Module(out);
    }
    pos=end;
  }
  throw Error('程序超出 32 MiB 线性内存限制或使用了不支持的内存布局。');
}

// Bound sparse seeks and cumulative writes to in-memory files (including compiler output).
const writeFile = Shim.OpenFile.prototype.fd_write;
let fileBudget;
Shim.OpenFile.prototype.fd_write=function(data){
  if(this.file_pos<0n || this.file_pos+BigInt(data.length)>2097152n ||
     (fileBudget-=Math.max(0,Number(this.file_pos)-this.file.data.length)+data.length)<0){
    throw Error('临时文件超过限制。');
  }
  return writeFile.call(this,data);
};
function compile(source){
  fileBudget=4*1024*1024;
  const {Directory,File,OpenFile,PreopenDirectory,ConsoleStdout,WASI}=Shim;
  const root=new Map([['tmp',new Directory(new Map())]]);
  for(const [name,content] of Object.entries(xcc)){
    const parts=name.split('/'), file=parts.pop();
    let dir=root;
    for(const part of parts){
      if(!dir.has(part))dir.set(part,new Directory(new Map()));
      dir=dir.get(part).contents;
    }
    dir.set(file,new File(bytesOf(content),{readonly:true}));
  }
  const work=new Map([['main.c',new File(encoder.encode(source))]]);
  work.set('vfscanf.c',new File(encoder.encode(scanfSource),{readonly:true}));
  const log=[];
  let length=0;
  const sink=new ConsoleStdout(data=>{
    if((length+=data.length)>16384)throw Error('编译信息过长，请先修复前几处错误。');
    log.push(decode(data));
  });
  const wasi=new WASI(['/usr/bin/cc','--stack-size=1048576','-o','out.wasm','main.c','vfscanf.c'],[],[
    new OpenFile(new File(new Uint8Array())),sink,sink,
    new PreopenDirectory('/',root),new PreopenDirectory('.',work)
  ],{debug:false});
  const compiler=boundedModule(bytesOf(xcc['usr/bin/cc']));
  const result=wasi.start(new WebAssembly.Instance(compiler,{wasi_snapshot_preview1:wasi.wasiImport}));
  const wasm=work.get('out.wasm')?.data;
  const diagnostics=log.join('').replace(/\x1B\[[0-9;]*m/g,'').trim();
  if(result||!wasm?.length)throw Error(diagnostics||'没有生成可执行程序，请检查 main 函数。');
  if(wasm.length>1024*1024)throw Error('编译结果过大。');
  return {program:boundedModule(wasm), diagnostics};
}

function execute(program, input) {
  const {File,OpenFile,ConsoleStdout,WASI,PreopenDirectory}=Shim;
  fileBudget=2*1024*1024;
  const stdin=encoder.encode(input && !input.endsWith('\n') ? input+'\n' : input);
  let size=0;
  const output=[new Uint8Array(32768),new Uint8Array(32768)],used=[0,0];
  const stream=i=>new ConsoleStdout(data=>{
    if((size+=data.length)>32768)throw Error('输出超过 32 KiB，已停止。请检查循环。');
    output[i].set(data,used[i]);
    used[i]+=data.length;
  });
  const wasi=new WASI(['program'],[],[new OpenFile(new File(stdin,{readonly:true})),stream(0),stream(1),new PreopenDirectory('/tmp',new Map())],{debug:false});
  const imports=Object.create(null);
  for(const name of ['args_get','args_sizes_get','environ_get','environ_sizes_get','fd_read','fd_write','fd_close','fd_seek','fd_filestat_get','fd_fdstat_get','proc_exit','random_get','clock_time_get','fd_prestat_get','fd_prestat_dir_name']){
    imports[name]=wasi.wasiImport[name];
  }
  let opens=0;
  imports.path_open=(...args)=>{
    if(++opens>32)throw Error('打开临时文件次数过多。');
    return wasi.wasiImport.path_open(...args);
  };
  imports.path_unlink_file=wasi.wasiImport.path_unlink_file;
  for(const {module,name,kind} of WebAssembly.Module.imports(program)){
    if(module!=='wasi_snapshot_preview1'||kind!=='function'||!imports[name])throw Error('暂不支持此系统接口 '+name);
  }
  const status=wasi.start(new WebAssembly.Instance(program,{wasi_snapshot_preview1:imports}));
  const [stdout,stderr]=output.map((v,i)=>decode(v.subarray(0,used[i])));
  return {status,stdout,stderr};
}

self.onmessage=({data:{source,inputs}})=>{
  let phase='编译';
  try{
    if(source.length>24000||inputs.length>10||inputs.some(s=>s.length>16000))throw Error('代码或输入超长。');
    self.postMessage({phase:'ready'});
    const {program,diagnostics}=compile(source);
    phase='运行';
    self.postMessage({phase,diagnostics});
    const results=inputs.map(input=>execute(program,input));
    self.postMessage({results,diagnostics});
  }catch(error){
    self.postMessage({error:phase+'失败\n'+error.message});
  }
};
