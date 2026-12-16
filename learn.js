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
(async () => {
'use strict';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const plain = value => '<div class="plain">'+esc(value)+'</div>';
const button = (id,label,attrs='') => `<button id="${id}" ${attrs}>${label}</button>`;
const names={calculus:'数学分析',linalg:'线性代数',c:'C 语言'};
const kinds={choice:'选择题',judge:'判断题',fill:'填空题',calculation:'解答题',proof:'证明题',code_blank:'程序填空',short:'简答题',function:'函数题',design:'算法设计',coding:'编程题'};
const labels={L1:'基础',L2:'进阶',L3:'压轴'};
const params=new URLSearchParams(location.hash.slice(1));
await globalThis.reviewEngineReady;
const engine=globalThis.reviewEngine;
const {catalog,chapters,notes,packs}=reviewData;
const {cLab}=globalThis;
cLab.walkthrough(engine);
const key = item=>item.course+':'+item.id;
const questions=new Map(catalog.questions.map(q=>[key(q),q]));
const units=catalog.units.map(u=>u.meta);
const maths=new Map(),banks=new Map();
const resources={calculus:['learn-calculus.js?v=e66a19b270f5','custom-quiz-bank.js?v=913d79e1d263'],linalg:['learn-linalg.js?v=78aca34e5ecb','custom-quiz-linalg.js?v=356a71c826a8'],c:['learn-c.js?v=eb012abb335c']};
function loadBank(id){
  if(!banks.has(id)){
    const task=Promise.all(resources[id].filter(src=>!globalThis.reviewAsset||src.startsWith('learn-')).map(src=>new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src=src;script.onload=resolve;
      script.onerror=()=>reject(Error('题库载入失败，请重新选择科目。'));
      document.head.append(script);
    }))).then(()=>{
      const bank=id==='c'||reviewData.mathFiles?.[id]?[]:id==='calculus'?globalThis.customQuizBank:globalThis.customQuiz_linalg;
      if(!bank||!packs[id])throw Error('题库内容无效');
      for(const q of bank)maths.set(id+':'+q.id,q);
      for(const q of packs[id].questions)questions.set(key(q),q);
    }).catch(e=>{banks.delete(id);throw e;});
    banks.set(id,task);
  }
  return banks.get(id);
}
const local=new Map();
function read(k,fallback){
  if(local.has(k))return local.get(k);
  try{return JSON.parse(localStorage.getItem(k))??fallback;}catch{return fallback;}
}
function save(k,v){
  try{localStorage.setItem(k,JSON.stringify(v));local.delete(k);}
  catch{
    local.set(k,structuredClone(v));
    $('notice').textContent='浏览器存储不可用，本次进度仅保留在当前页面。';
  }
}
const prefix='minner:learning:v1:';
const target=(q,unit)=>({entity:unit?'unit':'question',course:q.course,id:q.id});
const legacy={};
for(const course of Object.keys(names))legacy[course]=read('minner-math-review:'+course+':progress',{});
const cWrong=read('c-review-notes.exam.mistakes.v1',[]);
const cMastered=read('c-review-notes.pattern-mastery.v1',[]);
const records=new Map();
let railKey='',stored;
function resetRecords(){
  records.clear();
  railKey='';
  try{stored=new Set(Object.keys(localStorage).filter(k=>k.startsWith(prefix)));}
  catch{stored=null;}
}
resetRecords();
function record(q,unit=false,fresh=false){
  const k=prefix+(unit?'unit:':'question:')+key(q);
  if(fresh||!records.has(k)){
    const old=legacy[q.course];
    const has=list=>Array.isArray(list)&&list.includes(q.id);
    const wrong=!unit&&q.course==='c'&&has(cWrong);
    const mastered=unit?q.course==='c'&&has(cMastered):!wrong&&has(old.mastered);
    const state={mastery:mastered?'mastered':wrong||(!unit&&has(old.done))?'learning':'new',review:!unit&&has(old.saved),wrong};
    const fallback={state,streak:0,due_at:null,mistakes:0};
    records.set(k,!fresh&&stored&&!stored.has(k)&&!local.has(k)?fallback:read(k,fallback));
  }
  return records.get(k);
}
$('export-study').onclick=()=>{
  const items=[];
  for(const unit of [false,true]){
    for(const q of unit?units:catalog.questions){
      const data=record(q,unit,true);
      if(data.state.mastery!=='new'||data.state.review||data.state.wrong||data.mistakes||data.due_at){
        items.push({key:target(q,unit),record:data});
      }
    }
  }
  const link=document.createElement('a');
  const file=new Blob([JSON.stringify({format:'minner-study-1',items})],{type:'application/json'});
  link.href=URL.createObjectURL(file);
  link.download='minner-study-'+new Date().toISOString().slice(0,10)+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),10000);
};
$('import-study').onclick=()=>$('import-file').click();
$('import-file').onchange=async event=>{
  const file=event.target.files[0];
  event.target.value='';
  if(!file)return;
  const status=$('import-status');
  try{
    if(file.size>2*1024*1024)throw Error();
    const data=JSON.parse(await file.text());
    if(data.format!=='minner-study-1'||!Array.isArray(data.items)||data.items.length>5000)throw Error();
    const known=new Map([...units.map(u=>['unit:'+key(u),u]),...catalog.questions.map(q=>['question:'+key(q),q])]);
    const batch=new Map();
    for(const item of data.items){
      const {entity,course,id}=item.key;
      const ref=entity+':'+course+':'+id;
      const q=known.get(ref);
      if(!q||q.course!==course||q.id!==id||batch.has(ref))continue;
      const old=record(q,entity==='unit',true);
      if(old.state.mastery!=='new'||old.state.review||old.state.wrong||old.mistakes||old.due_at)continue;
      batch.set(ref,engine(3,item.record));
    }
    if(!batch.size){status.textContent='没有可新增的进度。已跳过 '+data.items.length+' 条已有或无法匹配的记录。';return;}
    if(!confirm(`导入 ${batch.size} 条练习进度？已有记录和草稿将保留。`))return;
    let count=0;
    for(const [ref,entry] of batch){
      const k=prefix+ref;
      try{localStorage.setItem(k,JSON.stringify(entry));}catch{break;}
      local.delete(k);
      railKey='';records.set(k,entry);
      count++;
    }
    filter(current&&key(current));
    status.textContent=`已导入 ${count} 条，跳过 ${data.items.length-count} 条。`+(count<batch.size?'请检查浏览器存储空间。':'');
  }catch{status.textContent='文件无效，请选择专项练习导出的 JSON 文件。';}
};
function change(q,action,unit=false){
  const k=prefix+(unit?'unit:':'question:')+key(q);
  const next=engine(2,{record:record(q,unit,true),action,now:Math.floor(Date.now()/1000)});
  railKey='';records.set(k,next);
  save(k,next);
}
function code(text){
  if(!text)return '';
  const lines=text.trimEnd().split('\n').map((line,i)=>`<span data-line="${i+1}">${esc(line).replace(/\b(int|long|size_t|return|if|else|while|for|void|char|const|struct|typedef|double|float|static|break|continue)\b/g,'<em>$1</em>')}</span>`);
  return '<div class="snippet"><button data-copy>复制代码</button><textarea class="copy-source" hidden readonly aria-label="可复制的原始代码">\n'+esc(text)+'</textarea><pre tabindex="0">'+lines.join('')+'</pre></div>';
}
function orderFor(q){
  const indexes=q.options.map((_,i)=>i);
  if(q.kind!=='judge')for(let i=indexes.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [indexes[i],indexes[j]]=[indexes[j],indexes[i]];
  }
  return indexes;
}
const narrow=matchMedia('(max-width:980px)');
$('rail').open=!narrow.matches;
narrow.onchange=()=>{$('rail').open=!narrow.matches;};
let mode=read(prefix+'mode','test');
// Older mixed-practice bookmarks stored the actual course in subject.
const initialCourse=[params.get('course'),params.get('subject')].find(id=>Object.hasOwn(names,id));
let course=initialCourse || catalog.questions.find(q=>q.id===params.get('id'))?.course || 'calculus';
let unit=units.find(u=>u.course===course&&u.id===params.get('unit'))?.id||'';
let chapter=units.find(u=>u.course===course&&u.id===unit)?.chapter||'';
if(!chapter&&Object.hasOwn(chapters[course]||{},params.get('chapter')))chapter=params.get('chapter');
let list=[],current,draft;
function updateLink(){
  const route=new URLSearchParams();
  for(const [name,value] of Object.entries({course,chapter,unit,id:current?.id,kind:$('kind').value,level:$('level').value})){
    if(value)route.set(name,value);
  }
  const range={course,chapter,unit,id:current?.id,kind:$('kind').value,level:$('level').value,
    q:$('q').value,mastery:$('mastery').value,flags:[...flags]};
  try{history.replaceState({range},'','#'+route);}catch{}
  if(current){
    save(prefix+'continue:'+course,{...range,title:current.title,position:list.indexOf(current)+1,total:list.length});
    if(range.q||range.mastery||flags.size||chapter||unit||range.kind||range.level)save(prefix+'scope:'+course,range);
  }
  $('resume-scope').hidden=!read(prefix+'scope:'+course,null);
  $('scope-note').textContent='专项记录独立于'+(course==='c'?'机考。另有 27 道回忆题可在原卷作答。':'随堂和整卷记录。');
}
// Internal question changes use replaceState. Reopen externally pasted bookmarks in this tab.
window.addEventListener('hashchange',()=>location.reload());
const flags=new Set();
const draftKey=()=>prefix+'draft:'+key(current);
let revision,draftConflict=false;
const revisionOf=value=>value?.revision??JSON.stringify(value);
function canWrite(){
  if(revision===revisionOf(read(draftKey(),null)))return true;
  draftConflict=true;
  $('notice').textContent='另一标签页已修改本题。当前改动未保存，请先复制你的答案，再刷新以载入新版。';
  $('notice').scrollIntoView({block:'nearest'});
  return false;
}
let pendingDraft;
function flushDraft(){
  return !pendingDraft||persist();
}
function scheduleDraft(){
  clearTimeout(pendingDraft);
  pendingDraft=setTimeout(persist,180);
}
$('card').addEventListener('focusout',flushDraft);
document.addEventListener('click',flushDraft,true);
window.addEventListener('pagehide',flushDraft);
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushDraft();});
function persist(){
  clearTimeout(pendingDraft);
  pendingDraft=null;
  if(!canWrite())return false;
  draftConflict=false;
  draft.revision=revision=crypto.randomUUID?.()??Date.now()+'-'+Math.random();
  save(draftKey(),draft);
  return true;
}
window.addEventListener('storage',event=>{
  const k=event.key;
  if(k===null){resetRecords();if(current)refreshProgress();return;}
  if(k.startsWith(prefix+'question:')||k.startsWith(prefix+'unit:')){
    if(event.newValue===null)stored?.delete(k);else stored?.add(k);
    records.delete(k);railKey='';
  }
  if(!current||!k?.startsWith(prefix))return;
  if(k===draftKey()){
    const newest=read(k,null);
    if(revision===revisionOf(newest))return;
    if(pendingDraft||draftConflict||($('card').contains(document.activeElement)&&document.activeElement.matches('textarea'))){
      canWrite();
      return;
    }
    if(!newest){$('notice').textContent='本题已在其他标签重置，请刷新。';return;}
    draft=newest;revision=revisionOf(draft);
    render();
  }else if(k.startsWith(prefix+'question:')||k.startsWith(prefix+'unit:')){
    sidebar();
    const u=units.find(x=>x.course===current.course&&x.id===current.unit);
    if(k===prefix+'question:'+key(current)||k===prefix+'unit:'+key(u))syncMarks(u);
  }
});
function syncMarks(u){
  const {state}=record(current);
  $('save').setAttribute('aria-pressed',state.review);
  $('mistake').disabled=$('master').disabled=state.wrong;
  $('master').setAttribute('aria-pressed',state.mastery==='mastered');
  $('unitMaster').setAttribute('aria-pressed',record(u,true).state.mastery==='mastered');
  $('marks').innerHTML=badges(state);
  queueNotice();
}
function badges(state){
  return (state.wrong?'<span class="badge wrong">未订正</span>':'')+(state.mastery==='mastered'?'<span class="badge correct">已掌握</span>':'');
}
function navigation(){
  const id=course;
  const links=id==='c'?['c/index.html?nav=links#home/course-guide','c/review.html?nav=links','c/exam.html?nav=links']:['topics','examples','quiz'].map(x=>'index.html#'+id+'/'+x);
  document.querySelector('.current-subject').textContent=names[course];
  for(const link of document.querySelectorAll('.course-options a')){
    if(link.dataset.subject===course)link.setAttribute('aria-current','true');
    else link.removeAttribute('aria-current');
  }
  for(const [i,tab] of ['topics','examples','quiz'].entries()){
    document.querySelector('[data-tab="'+tab+'"]').href=links[i];
  }
}
function refreshProgress(){
  if(document.hidden)return;
  resetRecords();
  if(!current){if(flags.has('due'))filter();return;}
  sidebar();
  const u=units.find(x=>x.course===current.course&&x.id===current.unit);
  if(u)syncMarks(u);
  if(flags.has('due')&&!pendingDraft&&!draftConflict&&!$('card').contains(document.activeElement))filter(key(current));
}
window.addEventListener('pageshow',e=>{if(e.persisted)refreshProgress();});
document.addEventListener('visibilitychange',refreshProgress);
function sidebar(){
  const range=JSON.stringify([course,chapter,unit]);
  if(railKey===range)return;
  railKey=range;
  const old=$('rail').scrollTop;
  let html=`<button data-chapter="" class="${chapter?'':'selected'}">全部章节</button>`;
  for(const [ch,title] of Object.entries(chapters[course])){
    const group=units.filter(u=>u.course===course&&u.chapter===ch);
    const done=u=>record(u,true).state.mastery==='mastered';
    const pending=catalog.questions.filter(q=>q.course===course&&group.some(u=>q.unit===u.id)&&record(q).state.wrong).length;
    const selected=chapter===ch;
    html+=`<button data-chapter="${ch}" class="${selected?'selected':''}">${esc(title)}<small aria-label="已掌握单元">${group.filter(done).length} / ${group.length}${pending?'<br><span class="error-count">'+pending+' 道错题</span>':''}</small></button>`;
    if(selected)for(const u of group)html+=`<button data-unit="${u.id}" class="unit ${unit===u.id?'selected':''}">${esc(u.title)}${done(u)?'<small>✓</small>':''}</button>`;
  }
  $('chapters').innerHTML=html;
  $('rail').scrollTop=old;
}
function setKinds(){
  $('lab-filter').hidden=$('lab-trace').hidden=course!=='c';
  const labOption=course==='c'?'<option value="lab">编程实训</option>':'';
  const present=new Set(catalog.questions.filter(q=>q.course===course).map(q=>q.kind));
  $('kind').innerHTML='<option value="">全部题型</option>'+labOption+Object.entries(kinds).filter(([k])=>present.has(k)).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');
}
function inQueue(q,now=Date.now()/1000){
  if(!flags.size&&!$('mastery').value)return true;
  const {state,due_at}=record(q);
  return (!$('mastery').value||state.mastery===$('mastery').value)&&
    (!flags.has('wrong')||state.wrong)&&(!flags.has('review')||state.review)&&
    (!flags.has('due')||(due_at&&due_at<=now));
}
function queueNotice(){
  $('queue-note').textContent=current&&!inQueue(current)?'本题已不符合筛选条件，切题时将移出当前队列。':'';
}
function restoreRange(range){
  unit=range.unit||'';chapter=range.chapter||'';
  for(const id of ['kind','level','mastery','q'])$(id).value=range[id]||'';
  flags.clear();
  for(const flag of range.flags||[])flags.add(flag);
  filter(course+':'+range.id);
}
$('resume-scope').onclick=()=>restoreRange(read(prefix+'scope:'+course,{}));
function filter(prefer){
  const now=Date.now()/1000;
  const labOnly=course==='c'&&$('kind').value==='lab';
  $('lab-filter').setAttribute('aria-pressed',labOnly);
  const query={q:$('q').value,entity:'question',course,chapter:chapter||null,unit:unit||null,kind:labOnly?null:$('kind').value||null,level:$('level').value||null};
  list=engine(1,query).map(k=>questions.get(key(k))).filter(q=>{
    if(labOnly&&!reviewData.c[q.id]?.code)return false;
    return inQueue(q,now);
  });
  for(const b of document.querySelectorAll('[data-flag]'))b.setAttribute('aria-pressed',flags.has(b.dataset.flag));
  openQuestion(list.find(q=>key(q)===prefer)||list[0]);
}
let openTicket=0;
function openQuestion(q){
  flushDraft();
  const ticket=++openTicket;
  const file=q&&reviewData.mathFiles?.[q.course]?.[q.id];
  if(file&&!maths.has(key(q))){
    $('card').setAttribute('aria-busy','true');
    $('card').inert=true;
    $('notice').textContent='正在载入题目…';
    return reviewAsset(file).then(items=>{
      for(const item of items)maths.set(q.course+':'+item.id,item);
      if(ticket===openTicket)return openQuestion(q);
    }).catch(e=>{
      if(ticket!==openTicket)return;
      $('card').removeAttribute('aria-busy');
      $('card').inert=false;
      $('notice').textContent=e.message;
      const retry=document.createElement('button');
      retry.textContent='重试';retry.onclick=()=>openQuestion(q);
      $('notice').append(retry);
    });
  }
  $('card').removeAttribute('aria-busy');
  $('card').inert=false;
  if(draftConflict&&!confirm('当前标签有未保存的答案。放弃本地改动并载入新版吗？'))return;
  draftConflict=false;
  current=q;
  queueNotice();
  $('notice').textContent='';
  if(q){
    draft=read(draftKey(),null);
    revision=revisionOf(draft);
    if(!draft||draft.prompt!==q.prompt||draft.options!==JSON.stringify(q.options)){
      draft={prompt:q.prompt,options:JSON.stringify(q.options),order:orderFor(q),text:'',choice:null,stage:0,used:false};
      persist();
    }
    if(mode==='read'&&!draft.outcome&&!draft.used){draft.used=true;persist();}
    save(prefix+'last:'+course,key(q));
  }
  updateLink();
  navigation();
  render();
}
function noteLink(u){
  return u.course==='c'?'c/index.html?nav=links'+notes[u.id]:'index.html#'+u.course+'/'+u.id;
}
function render(){
  cLab.stop();
  queueNotice();
  sidebar();
  for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',mode===b.dataset.mode);
  const q=current,i=list.indexOf(q);
  $('count').textContent=q?`第 ${i+1} / ${list.length} 题`:'0 道题';
  $('random').disabled=list.length<2;
  if(!q){
    $('card').innerHTML='<div class="empty"><h2>没有符合条件的练习</h2><p>可以取消一项筛选，或重置后查看本学科全部题目。</p></div>';
    return;
  }
  const u=units.find(x=>x.course===q.course&&x.id===q.unit);
  const lesson=packs[course].units.find(v=>v.meta.id===u.id);
  const e=q.explanation,m=maths.get(key(q)),extra=q.course==='c'?reviewData.c[q.id]:{};
  const {state}=record(q),us=record(u,true).state;
  const test=mode==='test',done=!!draft.outcome;
  const lab=!!extra.code;
  const isChoice=q.options.length>0;
  const locked=done||!test;
  const full=!test||draft.stage===3;
  const answer=m?m.answer:plain(e.answer);
  const featured=q.course==='c'?`<details class="walkthrough"><summary>配套例题 · ${esc(u.title)}</summary>${plain(lesson.example)}<div class="block">${plain(lesson.reasoning)}</div></details>`:'';
  const focus=!test?`<section class="brief"><h3>${esc(u.title)}</h3><p>${esc(lesson.rule)}</p><p>${esc(lesson.model)}</p>${featured}</section>`:'';
  const correct=q.options.indexOf(e.answer);
  const options=draft.order.map((idx,pos)=>{
    const selected=idx===draft.choice;
    const mark=full?(idx===correct?'correct':selected?'wrong':''):'';
    const letter=String.fromCharCode(65+pos);
    const label=q.options[idx].replace(/\$/g,'').replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g,'$2 分之 $1').replace(/\\(left|right)/g,'');
    const result=mark==='correct'?'正确选项':mark?'你的选择，错误':'';
    return `<label class="choice ${mark}"><input type="radio" name="answer" data-idx="${idx}" aria-label="${letter}，${esc(label)}${result?'，'+result:''}" ${selected?'checked':''} ${locked?'disabled':''}><b>${letter}</b><div>${m?m.options[idx].html:esc(q.options[idx])}</div>${result?'<strong>'+result+'</strong>':''}</label>`;
  }).join('');
  const outcome={independent:'独立答对',assisted:'借助提示答对',incorrect:'未答对，已加入错题'}[draft.outcome];
  const assessment=done?`<div role="status" id="verdict" tabindex="-1" class="block ${draft.outcome==='incorrect'?'wrong':'correct'}">${draft.bySamples&&draft.outcome!=='incorrect'?'旧记录 · 仅通过公开样例':(draft.sampleFailure?'样例未通过':isChoice?'判题结果':'自评结果')+' · '+outcome}</div>`:'';
  const selfGrade=test&&!done&&!isChoice&&draft.checked;
  const showAnswer=test&&!done&&!draft.checked;
  const samples=(extra.samples||[]).map(([input,output])=>`<div class="block">样例输入${plain(input)}${full?'样例输出'+plain(output):''}</div>`).join('');
  const givenCode=extra.questionCode
    ? `<div class="given-code${/^\(1\)/.test(extra.questionCode)?' numbered':''}">${code(extra.questionCode)}</div>`
    : '';
  const reasoning=`<div class="block correct"><h3>参考答案</h3>${answer}</div>
    ${m||e.answer!==e.solution?'<div class="solution"><h3>分步解析</h3>'+(m?m.solution:plain(e.solution))+'</div>':''}
    ${extra.diagram?'<pre>'+esc(extra.diagram)+'</pre>':''}${code(extra.code)}
    ${m&&draft.choice!=null&&m.options[draft.choice]?.reason?'<div class="block warning"><h3>选项辨析</h3>'+esc(m.options[draft.choice].reason)+'</div>':''}
    <div class="block warning"><h3>考点易错点</h3>${esc(e.pitfall)}</div>`;
  $('card').innerHTML=`<article>
    <div class="row meta"><span>${names[q.course]}</span><span>${esc(q.source)}</span><span>${esc(q.id)}</span><span class="badge ${q.level}">${q.level} ${labels[q.level]}</span><span>${kinds[q.kind]}</span>
    <span id="marks" class="row">${badges(state)}</span></div>
    ${focus}<h2>${esc(q.title)}</h2>
    <div class="row meta"><button id="scope">${esc(u.title)} · 练同类题</button><a href="${esc(noteLink(u))}">回看笔记 ↗</a></div>
    <div class="prompt">${m?m.prompt:plain(q.prompt)}${givenCode}
      ${extra.signature?'<h3>函数接口</h3>'+code(extra.signature):''}
      ${extra.instruction?plain(extra.instruction):''}
      ${extra.judge?'<details><summary>函数测试主程序</summary>'+code(extra.judge)+'</details>':''}${lab?'<details><summary>'+(extra.supplement?'补充样例':'公开样例')+' · '+extra.samples.length+' 组'+(full?'':'输入')+'</summary>'+samples+'</details>':samples}</div>
    ${isChoice?'<fieldset><legend>单选题</legend>'+options+'</fieldset>':''}
    ${lab?cLab.markup():!isChoice&&test?`<textarea id="response" maxlength="16000" class="${m?'':'code'}" ${done||draft.checked?'readonly':''} aria-label="我的答案" placeholder="写下答案或解题过程，核对后自评" rows="${q.kind==='fill'?2:5}">${esc(draft.text)}</textarea>`:''}
    ${showAnswer?'<div class="row actions">'+button('submit',isChoice?'提交答案':'核对答案','class="primary" '+((isChoice?draft.choice===null:!draft.text.trim())?'disabled':''))+'</div>':''}
    ${draft.sampleCount?'<div class="block">公开样例通过 '+draft.sampleCount+' / '+extra.samples.length+'。请再检查最小输入、极值和特殊分支。你还会补哪个边界用例？</div>':''}
    ${assessment}
    ${test&&draft.used&&!done?'<small>本轮已查看学习材料。独立重做答对后可移出错题。</small>':''}
    <div class="answer">
      ${[e.hint,e.step,reasoning].map((body,j)=>!test&&j<2?'':`<details data-stage="${j+1}" ${!test||draft.stage>=j+1?'open':''}><summary>${['思路提示','关键一步','答案与完整解析'][j]}</summary>${!test||draft.stage>=j+1?(j===2?body:'<div class="block">'+esc(body)+'</div>'):''}</details>`).join('')}
    </div>
    ${selfGrade?'<div class="row actions">核对结果'+button('right','答对了','class="primary"')+button('wrong','需要订正')+'</div>':''}
    <div class="row actions">${button('save','待复习','aria-pressed="'+state.review+'"')}${button('mistake','标为错题',state.wrong?'disabled':'')}${button('master','本题已掌握','aria-pressed="'+(state.mastery==='mastered')+'" '+(state.wrong?'disabled':''))}${button('unitMaster','考点已掌握','aria-pressed="'+(us.mastery==='mastered')+'"')}
    ${done||draft.used||draft.checked?button('redo','重新作答'):''}</div>
    <footer class="line">${button('prev','← 上一题',i?'':'disabled')}<span>${i+1} / ${list.length}</span>${button('next','下一题 →',i+1<list.length?'class="primary"':'disabled')}</footer>
  </article>`;
  if(lab)cLab.attach({extra,draft,test,locked:locked||draft.checked,persist:scheduleDraft,engine,
    grade:passed=>{
      if(!passed){draft.sampleFailure=true;grade(false);return;}
      draft.sampleCount=extra.samples.length;
      draft.checked=true;draft.stage=3;
      refresh('.answer details:last-child summary');
    }});
  fitMath();
}
function fitMath(){
  const inline=[...$('card').querySelectorAll('.katex')].filter(el=>!el.closest('.katex-display'));
  for(const el of inline){el.classList.remove('wide');el.removeAttribute('tabindex');}
  const wide=inline.filter(el=>el.offsetWidth>el.parentElement.clientWidth&&el.parentElement.clientWidth>0);
  for(const el of wide){
    el.classList.add('wide');
    el.tabIndex=0;
  }
}
let width=0;
new ResizeObserver(([entry])=>{
  if(entry.contentRect.width!==width){
    width=entry.contentRect.width;
    fitMath();
  }
}).observe($('card'));
document.fonts.addEventListener('loadingdone',fitMath);
$('card').addEventListener('toggle',fitMath,true);
function refresh(focus){
  if(!persist())return;
  render();
  if(focus)document.querySelector(focus)?.focus({preventScroll:true});
}
function grade(correct){
  if(draft.outcome||!canWrite())return;
  const outcome=correct?(draft.used?'assisted':'independent'):'incorrect';
  change(current,{type:'graded',outcome});
  draft.outcome=outcome;
  draft.stage=3;
  refresh('#verdict');
}
async function advance(q){
  const now=Date.now()/1000;
  list=list.filter(item=>item===q||inQueue(item,now));
  await openQuestion(q);
  if(current!==q)return;
  $('card').scrollIntoView({block:'start'});
  $('card').querySelector('h2')?.setAttribute('tabindex','-1');
  $('card').querySelector('h2')?.focus({preventScroll:true});
}
function reset(prefer){
  flags.clear();
  for(const id of ['q','kind','level','mastery'])$(id).value='';
  unit=chapter='';
  filter(prefer);
}
let switchId=0;
async function selectCourse(value){
  flushDraft();
  const token=++switchId;
  try{await loadBank(value);}catch(e){$('notice').textContent=e.message;return;}
  if(token!==switchId)return;
  if(!Object.hasOwn(names,value))return;
  engine(0,packs[value]);
  course=value;
  setKinds();
  unit=chapter='';
  reset(read(prefix+'last:'+course,''));
}
document.querySelector('.course-options').onclick=e=>{
  const link=e.target.closest('a[data-subject]');
  if(!link||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
  e.preventDefault();
  if(course!==link.dataset.subject)selectCourse(link.dataset.subject);else switchId++;
  document.querySelector('.subject-picker summary').focus({preventScroll:true});
  window.scrollTo(0,0);
};
function searchPractice(){
  $('q').focus({preventScroll:true});
  $('q').scrollIntoView({block:'center'});
  $('q').select();
}
document.querySelector('.search-open').onclick=searchPractice;
$('learn-link').onclick=e=>{e.preventDefault();$('card').scrollIntoView();};
document.addEventListener('keydown',e=>{
  if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target.closest('input,textarea,select,[contenteditable]')){
    e.preventDefault();
    searchPractice();
  }
});
$('reset').onclick=reset;
$('lab-filter').onclick=()=>{
  $('kind').value=$('kind').value==='lab'?'':'lab';
  filter(current&&key(current));
};
$('q').oninput=e=>{if(!e.isComposing)filter();};
$('q').oncompositionend=()=>filter();
for(const id of ['kind','level','mastery'])$(id).onchange=()=>filter();
$('flags').onclick=e=>{
  const f=e.target.dataset.flag;
  if(!f)return;
  if(flags.has(f))flags.delete(f);else flags.add(f);
  filter();
};
$('modes').onclick=e=>{
  const next=e.target.dataset.mode;
  if(!next||next===mode)return;
  mode=next;
  save(prefix+'mode',mode);
  if(current&&mode==='test'&&!draft.outcome&&!draft.checked){draft.stage=0;persist();}
  if(current&&mode==='read'){draft.used=true;persist();}
  render();
};
$('chapters').onclick=e=>{
  const b=e.target.closest('button');
  if(!b)return;
  if(b.dataset.unit){
    unit=b.dataset.unit;
    if(narrow.matches)$('rail').open=false;
  }else{chapter=b.dataset.chapter;unit='';}
  filter();
};
$('random').onclick=()=>{
  const rest=list.filter(q=>q!==current);
  if(rest.length)advance(rest[Math.floor(Math.random()*rest.length)]);
};
$('card').onkeydown=e=>{
  if(e.key==='Enter'&&e.target.matches('[data-idx]')){e.preventDefault();$('submit')?.click();}
};
$('card').oninput=e=>{
  if(e.target.matches('[data-idx]')){
    draft.choice=Number(e.target.dataset.idx);
    persist();
    $('submit').disabled=false;
    return;
  }
  if(e.target.id==='response'&&mode==='test'&&!draft.checked&&!draft.outcome){
    draft.text=e.target.value;
    delete draft.sampleCount;
    scheduleDraft();
    $('submit').disabled=!draft.text.trim();
  }
};
$('card').onclick=async e=>{
  const summary=e.target.closest('summary');
  if(summary&&mode==='test'&&summary.parentElement.dataset.stage){
    const stage=Number(summary.parentElement.dataset.stage);
    if(stage>draft.stage){
      e.preventDefault();
      draft.stage=stage;
      draft.used=true;
      refresh('[data-stage="'+stage+'"] summary');
    }
    return;
  }
  const b=e.target.closest('button');
  if(!b||!current)return;
  const q=current;
  const u=units.find(x=>x.course===q.course&&x.id===q.unit);
  if(b.hasAttribute('data-copy')){
    const source=b.nextElementSibling;
    try{await navigator.clipboard.writeText(source.value);b.textContent='已复制';}
    catch{
      source.hidden=false;
      source.rows=6;
      source.focus();source.select();
      b.textContent='已选中，请复制';
    }
    return;
  }
  switch(b.id){
    case 'submit':
      if(q.options.length){grade(q.options[draft.choice]===q.explanation.answer);return;}
      draft.checked=true;draft.stage=3;refresh('.answer details:last-child summary');return;
    case 'right':case 'wrong':grade(b.id==='right');return;
    case 'save':change(q,{type:'review',enabled:!record(q).state.review});break;
    case 'mistake':change(q,{type:'flag_wrong'});break;
    case 'master':change(q,{type:'mastered',enabled:record(q).state.mastery!=='mastered'});break;
    case 'unitMaster':change(u,{type:'mastered',enabled:record(u,true).state.mastery!=='mastered'},true);break;
    case 'redo':
      mode='test';save(prefix+'mode',mode);
      if(!canWrite())return;
      save(draftKey(),null);
      advance(q);return;
    case 'prev':case 'next':advance(list[list.indexOf(q)+(b.id==='prev'?-1:1)]);return;
    case 'scope':
      course=q.course;chapter=u.chapter;unit=u.id;
      setKinds();
      flags.clear();
      for(const field of ['q','mastery','level'])$(field).value='';
      filter(key(q));return;
    default:return;
  }
  syncMarks(u);sidebar();
};
await loadBank(course);
engine(0,packs[course]);
setKinds();
for(const field of ['kind','level']){
  const value=params.get(field);
  if(Array.from($(field).options).some(o=>o.value===value))$(field).value=value;
}
const saved=history.state?.range;
const resume=read(prefix+'continue:'+course,null);
if(saved?.course===course)restoreRange(saved);
else if(params.has('resume')&&resume)restoreRange(resume);
else{
  if(params.has('wrong'))flags.add('wrong');
  filter(params.get('id')?course+':'+params.get('id'):read(prefix+'last:'+course,''));
}
})().catch(error=>{
  document.getElementById('card').textContent='练习页未能载入，请刷新页面或重新构建离线版。';
  console.error(error);
});
