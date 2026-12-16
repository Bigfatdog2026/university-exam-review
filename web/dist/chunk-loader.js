// Script transport also works for local files. Ignore payloads from a different build.
globalThis.reviewAsset=(()=>{
  const pending=new Map();
  return file=>{
    if(!pending.has(file)){
      const task=new Promise((resolve,reject)=>{
        const tag=document.createElement('script');
        const name=file.match(/chunks\/(.+)-[a-f0-9]{12}\.js$/)?.[1];
        tag.src=file;
        tag.onerror=()=>reject(Error('资源载入失败，请检查离线包或重试。'));
        tag.onload=()=>{
          const value=name?globalThis.reviewChunks?.[name]:true;
          if(value==null)reject(Error('资源版本不一致，请刷新。'));
          else resolve(value);
        };
        document.head.append(tag);
      }).catch(e=>{pending.delete(file);throw e;});
      pending.set(file,task);
    }
    return pending.get(file);
  };
})();
