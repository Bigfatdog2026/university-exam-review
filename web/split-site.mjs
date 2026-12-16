import vm from 'node:vm';
import path from 'node:path';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';

// Generate file:// compatible scripts from exactly the same objects as the standalone math build.
export function splitSite(bundle,groups) {
  const read=name=>readFileSync(path.join(bundle,name),'utf8');
  const write=(name,body)=>writeFileSync(path.join(bundle,name),body);
  const hash=body=>createHash('sha256').update(body).digest('hex');
  const manifest={};
  mkdirSync(path.join(bundle,'chunks'));
  function chunk(name,data){
    if(!/^[a-zA-Z0-9_-]+$/.test(name)||Object.hasOwn(manifest,name))throw Error('Invalid or duplicate chunk '+name);
    const body='(globalThis.reviewChunks??={})['+JSON.stringify(name)+']='+JSON.stringify(data)+';\n';
    const digest=hash(body);
    const file='chunks/'+name+'-'+digest.slice(0,12)+'.js';
    write(file,body);
    manifest[name]={file,sha256:digest,bytes:Buffer.byteLength(body),gzip:gzipSync(body).length};
    return file;
  }
  const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s/g,'');
  const api=vm.createContext({loadedSubject:{}});
  const routes={};
  for(const [id,files] of Object.entries(groups)){
    for(const file of files)vm.runInContext(read(file.split('?')[0]),api);
    const s=api.loadedSubject[id], route=routes[id]={};
    const {notes,customQuizBank,reviewTypes,reviewQuestionBank,papersIndex,archiveExamPapers,indexedExamPapers,
      archiveMethods,archiveSolutions,paperSuites,...info}=s;
    const isExample=n=>!n.legacy&&(/^example-\d/.test(n.id)||n.example||n.difficulty);
    const examples=notes.filter(isExample);
    const curated=reviewTypes.filter(t=>!examples.some(e=>e.id===t.id));
    const inline=archiveExamPapers.filter(p=>p.volume);
    const paperSearch=inline.flatMap(p=>p.questions.map(q=>{
      const title=`卷 ${p.volume} · ${q.label} · ${archiveMethods[q.method].title}`;
      const route='paper/'+p.id+'/'+q.id;
      return [route,title,normalize(title+' '+p.title+' '+route)];
    }));
    route.badge=info.badge;
    route.shortcuts=notes.filter(n=>n.level===2&&n.id!=='study-navigation'&&!info.intro.includes(n.id)&&!info.indexes.includes(n.id))
      .slice(0,3).map(n=>({id:n.id,title:n.title.replace(/^[一二三四五六七八九十]+、/,'')}));
    route.search=chunk(id+'-search',{
      notes:notes.filter(e=>!e.legacy&&e.id!=='study-navigation').map(e=>[e.id,e.title,normalize(e.id+' '+e.title+' '+e.text)]),
      types:curated.map(e=>['study-review/'+e.id,e.title,normalize(e.title+' '+e.cue)]),papers:paperSearch
    });
    const catalog=notes.map(({html,text,solution,answer,...meta})=>({...meta,html:'',solution:''}));
    const originals=new Map(notes.map(n=>[n.id,n]));
    const practice=new Set(customQuizBank.map(q=>q.id));
    const pieces=[];
    let batch=[],bytes=0;
    for(const [i,n] of notes.entries()){
      if(practice.has(n.id))continue;
      const size=Buffer.byteLength(JSON.stringify(n));
      if(!batch.length||bytes+size>(isExample(n)?380000:180000)||(!isExample(n)&&n.level<=3)||isExample(n)!==isExample(batch.at(-1))){
        batch=[];pieces.push(batch);bytes=0;
      }
      batch.push(n);bytes+=size;
      catalog[i].piece=pieces.length-1;
    }
    const noteFiles=pieces.map((items,i)=>chunk(id+'-note-'+i,items));
    const mathFiles={};
    for(let i=0;i<customQuizBank.length;i+=10){
      const part=customQuizBank.slice(i,i+10).map(q=>{
        const n=originals.get(q.id);
        const solution='<h4>答案</h4>'+q.answer+'<h4>解析</h4>'+q.solution;
        if(!n.html.startsWith(q.prompt)||!n.solution.startsWith(solution)||q.text!==n.text)
          throw Error('Custom note mismatch: '+q.id);
        return {...q,choicesHtml:n.html.slice(q.prompt.length),feedbackHtml:n.solution.slice(solution.length)};
      });
      const file=chunk(id+'-questions-'+i,part);
      for(const q of part)mathFiles[q.id]=file;
    }
    const paperCount=paperSuites.length+inline.length+papersIndex.length;
    const quizTopics=[...new Set([...reviewQuestionBank,...archiveExamPapers.flatMap(p=>p.questions.filter(q=>q.accepted)),
      ...customQuizBank.filter(q=>q.kind==='choice'&&!q.legacy)].map(q=>q.topic))];
    const archiveTopics=[...new Set([...papersIndex,...archiveExamPapers].flatMap(p=>p.questions.map(q=>q.topic)))];
    route.directory=chunk(id+'-directory',{...info,notes:catalog,noteFiles,mathFiles,quizTopics,archiveTopics,paperCount,
      examTitles:Object.fromEntries([...paperSuites,...archiveExamPapers,...indexedExamPapers].map(p=>[p.id,p.title])),
      reviewCount:curated.length+examples.filter(e=>!e.difficulty).length,
      customQuizBank:customQuizBank.map(({topic,conceptId})=>({topic,conceptId}))});
    const choices=customQuizBank.filter(q=>q.kind==='choice').map(({prompt,solution,text,options,answer,...q})=>({...q,options:options.map(()=>null)}));
    route.quiz=chunk(id+'-quiz',{reviewQuestionBank,customQuizBank:choices,
      archiveExamPapers:archiveExamPapers.map(({id,title,volume,questions})=>({id,title,volume,questions:questions.filter(q=>q.accepted)})),
      papersIndex:papersIndex.map(({id,questions})=>({id,questions:questions.map(({id,label})=>({id,label}))}))});
    route.examples=chunk(id+'-examples',examples.map(e=>[e.id,e.text]));
    route.review=chunk(id+'-review',{reviewTypes,papersIndex});
    const paperFiles={};
    for(const p of [...paperSuites,...inline,...papersIndex]){
      const volume=p.volume??p.id;
      const solutions=Object.fromEntries(Object.entries(archiveSolutions).filter(([key])=>key.startsWith(volume+'/')));
      paperFiles[p.id]=chunk(id+'-paper-'+p.id,{paperId:p.id,solutions,questions:paperSuites.includes(p)?p.questions:null});
    }
    const suites=paperSuites.map(p=>({...p,questions:p.questions.map(({id,label,topic,kind})=>({id,label,topic,kind}))}));
    route.papers=chunk(id+'-papers',{paperSuites:suites,papersIndex,archiveExamPapers,indexedExamPapers,archiveMethods,paperFiles});
    route.exam=chunk(id+'-exam',customQuizBank.map(({prompt,answer,solution,options,...meta})=>meta));
    if(id==='calculus')route.answers=files.find(f=>f.startsWith('paper-answer-pages.'));
    write('learn-'+id+'.js',read('learn-'+id+'.js')+'(reviewData.mathFiles??={}).'+id+'='+JSON.stringify(mathFiles)+';\n');
  }
  if(Object.keys(groups).length)write('course-index.js',read('course-index.js').replace(/globalThis\.coursePacks=.*?;\n/,'')+'globalThis.courseRoutes='+JSON.stringify(routes)+';\n');
  if(Object.keys(groups).length)for(const file of ['app.js','learn.js'])write(file,read('chunk-loader.js')+read(file));
  splitC(read,write,chunk);
  write('perf-manifest.json',JSON.stringify(manifest,null,2));
}

function splitC(read,write,chunk){
  const dir='c/assets/generated/';
  const {detailedLessons,examNoteLinks}=vm.runInNewContext(read(dir+'library.js')+';({detailedLessons,examNoteLinks})');
  const wasm='assets/generated/exam-core-wasm.js?v='+createHash('sha256').update(read(dir+'exam-core-wasm.js')).digest('hex').slice(0,12);
  const links='const examNoteLinks='+JSON.stringify(examNoteLinks)+';\nglobalThis.studyWasmURL='+JSON.stringify(wasm)+';\n';
  const lite=detailedLessons.map(({sections,...ch})=>({...ch,
    file:'../'+chunk('c-note-'+ch.id,sections),
    sections:sections.map(({id,title,subsections,examples})=>({id,title,subsections,examples}))}));
  const search=detailedLessons.map(ch=>ch.sections.map(s=>s.body.replace(/<[^>]*>/g,'')));
  write(dir+'note-links.js',links);
  write(dir+'note-catalog.js',links+'const detailedLessons='+JSON.stringify(lite)+';\n'+
    'globalThis.studyTextURL="../'+chunk('c-search',search)+'";\n');
  write(dir+'review-links.js',links+'const detailedLessons='+JSON.stringify(lite.filter(ch=>ch.id==='notes-pointer-course'))+';\n');
  for(const [name,file] of Object.entries({index:'note-catalog',exam:'note-links',review:'review-links'})){
    const page='c/'+name+'.html';
    write(page,read(page).replace('generated/library.js','generated/'+file+'.js')
      .replace(/<script src="assets\/generated\/exam-core-wasm\.js[^"]*" defer><\/script>/,'<script src="../chunk-loader.js" defer></script>'));
  }
}
