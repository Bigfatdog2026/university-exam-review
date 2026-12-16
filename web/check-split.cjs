// Compare serialized objects after assembly with the original static source scripts.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const assert=require('node:assert/strict');
const src=vm.createContext({}),out=vm.createContext({});
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
const scripts=read('dist/index.html').split('subject-storage.js')[0];
for(const [,file] of scripts.matchAll(/<script defer src="([^"?]+\.js)/g)){
  vm.runInContext(read('dist/'+file),src);
}
vm.runInContext(read('site/course-index.js'),out);
const manifest=JSON.parse(read('site/perf-manifest.json'));
const byPath=new Map(Object.entries(manifest).map(([key,{file}])=>[file,key]));
function chunk(file){
  const key=byPath.get(file);
  assert(key,'Unlisted chunk '+file);
  if(!out.reviewChunks?.[key])vm.runInContext(read('site/'+file),out);
  return out.reviewChunks[key];
}
function same(x,y,name){
  if(JSON.stringify(x)!==JSON.stringify(y))throw Error('Content mismatch at '+name);
}
assert.equal(src.studySubjects.length,2);
for(const subject of src.studySubjects){
  const {id,notes,customQuizBank,paperSuites,archiveSolutions}=subject;
  const r=out.courseRoutes[id],catalog=chunk(r.directory),lib=chunk(r.papers);
  same(catalog.notes.map(n=>n.id),notes.map(n=>n.id),id+' notes order');
  for(const q of customQuizBank){
    const {choicesHtml,feedbackHtml,...item}=chunk(catalog.mathFiles[q.id]).find(a=>a.id===q.id);
    same(item,q,q.id);
  }
  for(const [i,entry] of notes.entries()){
    const meta=catalog.notes[i];
    let data;
    if(catalog.mathFiles[entry.id]){
      const q=chunk(catalog.mathFiles[entry.id]).find(q=>q.id===entry.id);
      data={...meta,text:q.text,html:q.prompt+q.choicesHtml,solution:'<h4>答案</h4>'+q.answer+'<h4>解析</h4>'+q.solution+q.feedbackHtml};
    }else data=chunk(catalog.noteFiles[meta.piece]).find(n=>n.id===entry.id);
    for(const k of Object.keys(entry))same(data[k],entry[k],entry.id+' '+k);
  }
  for(const key of ['papersIndex','archiveExamPapers','indexedExamPapers','archiveMethods'])same(lib[key],subject[key],id+' '+key);
  for(const p of paperSuites)same(chunk(lib.paperFiles[p.id]).questions,p.questions,p.id);
  const all=Object.assign({},...Object.values(lib.paperFiles).map(file=>chunk(file).solutions));
  for(const [key,value] of Object.entries(archiveSolutions))same(all[key],value,key);
  console.log(id,'matched notes / custom questions / explanations',notes.length,customQuizBank.length,Object.keys(archiveSolutions).length);
}
const cnotes=vm.runInNewContext(read('../courses/c/docs/assets/generated/library.js')+';detailedLessons');
const index=vm.runInNewContext(read('site/c/assets/generated/note-catalog.js')+';detailedLessons');
for(const [i,ch] of index.entries()){
  assert.equal(ch.id,cnotes[i].id);
  same(chunk(ch.file.slice(3)),cnotes[i].sections,ch.id);
}
assert.equal(index.length,cnotes.length);
console.log('C chapters matched',index.length);
