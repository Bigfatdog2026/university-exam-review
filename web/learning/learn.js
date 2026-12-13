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
const engine=globalThis.reviewEngine;
const {catalog,chapters,notes,c}=reviewData;
engine(0,catalog);
const {cLab}=globalThis;
cLab.walkthrough(engine);
const key = item=>item.course+':'+item.id;
const questions=new Map(catalog.questions.map(q=>[key(q),q]));
const units=catalog.units.map(u=>u.meta);
const maths=new Map([...customQuizBank.map(q=>['calculus:'+q.id,q]),...customQuiz_linalg.map(q=>['linalg:'+q.id,q])]);
const local=new Map();
function read(k,fallback){
  if(local.has(k))return local.get(k);
  try{return JSON.parse(localStorage.getItem(k))??fallback;}catch{return fallback;}
}
function save(k,v){
  local.set(k,v);
  try{localStorage.setItem(k,JSON.stringify(v));}
  catch{$('notice').textContent='浏览器存储不可用，本次进度仅保留在当前页面。';}
}
const prefix='minner:learning:v1:';
const target=(q,unit)=>({entity:unit?'unit':'question',course:q.course,id:q.id});
const legacy={};
for(const course of Object.keys(names))legacy[course]=read('minner-math-review:'+course+':progress',{});
const cWrong=read('c-review-notes.exam.mistakes.v1',[]);
const cMastered=read('c-review-notes.pattern-mastery.v1',[]);
const records=new Map();
function record(q,unit=false){
  const k=prefix+(unit?'unit:':'question:')+key(q);
  if(!records.has(k)){
    const old=legacy[q.course];
    const has=list=>Array.isArray(list)&&list.includes(q.id);
    const wrong=!unit&&q.course==='c'&&has(cWrong);
    const mastered=unit?q.course==='c'&&has(cMastered):!wrong&&has(old.mastered);
    const state={mastery:mastered?'mastered':wrong||(!unit&&has(old.done))?'learning':'new',review:!unit&&has(old.saved),wrong};
    records.set(k,read(k,{state,streak:0,due_at:null,mistakes:0}));
  }
  return records.get(k);
}
$('export-study').onclick=()=>{
  const items=[];
  for(const unit of [false,true]){
    for(const q of unit?units:catalog.questions){
      const data=record(q,unit);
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
      const old=record(q,entity==='unit');
      if(old.state.mastery!=='new'||old.state.review||old.state.wrong||old.mistakes||old.due_at)continue;
      batch.set(ref,engine(3,item.record));
    }
    if(!batch.size){status.textContent='没有可新增的进度。';return;}
    if(!confirm(`导入 ${batch.size} 条练习进度？已有记录和草稿将保留。`))return;
    let count=0;
    for(const [ref,entry] of batch){
      const k=prefix+ref;
      try{localStorage.setItem(k,JSON.stringify(entry));}catch{break;}
      local.set(k,entry);
      records.set(k,entry);
      count++;
    }
    filter(current&&key(current));
    status.textContent=`已导入 ${count} 条，跳过 ${data.items.length-count} 条。`+(count<batch.size?'请检查浏览器存储空间。':'');
  }catch{status.textContent='文件无效，请选择专项练习导出的 JSON 文件。';}
};
function change(q,action,unit=false){
  const k=prefix+(unit?'unit:':'question:')+key(q);
  const next=engine(2,{record:record(q,unit),action,now:Math.floor(Date.now()/1000)});
  records.set(k,next);
  save(k,next);
}
function code(text){
  if(!text)return '';
  const lines=text.trimEnd().split('\n').map((line,i)=>`<span data-line="${i+1}">${esc(line).replace(/\b(int|long|size_t|return|if|else|while|for|void|char|const|struct|typedef|double|float|static|break|continue)\b/g,'<em>$1</em>')}</span>`);
  return '<div class="snippet"><button data-copy>复制代码</button><pre tabindex="0">'+lines.join('')+'</pre></div>';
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
  try{history.replaceState(null,'','#'+route);}catch{}
}
// Internal question changes use replaceState. Reopen externally pasted bookmarks in this tab.
window.addEventListener('hashchange',()=>location.reload());
const flags=new Set();
const draftKey=()=>prefix+'draft:'+key(current);
const persist=()=>save(draftKey(),draft);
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
function sidebar(){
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
function filter(prefer){
  const labOnly=course==='c'&&$('kind').value==='lab';
  $('lab-filter').setAttribute('aria-pressed',labOnly);
  const query={q:$('q').value,entity:'question',course,chapter:chapter||null,unit:unit||null,kind:labOnly?null:$('kind').value||null,level:$('level').value||null};
  list=engine(1,query).map(k=>questions.get(key(k))).filter(q=>{
    if(labOnly&&!c[q.id]?.code)return false;
    const {state,due_at}=record(q);
    return (!$('mastery').value||state.mastery===$('mastery').value)&&
      (!flags.has('wrong')||state.wrong)&&(!flags.has('review')||state.review)&&
      (!flags.has('due')||(due_at&&due_at<=Date.now()/1000));
  });
  for(const b of document.querySelectorAll('[data-flag]'))b.setAttribute('aria-pressed',flags.has(b.dataset.flag));
  openQuestion(list.find(q=>key(q)===prefer)||list[0]);
}
function openQuestion(q){
  current=q;
  $('notice').textContent='';
  if(q){
    draft=read(draftKey(),null);
    if(!draft||draft.prompt!==q.prompt||draft.options!==JSON.stringify(q.options)){
      draft={prompt:q.prompt,options:JSON.stringify(q.options),order:orderFor(q),text:'',choice:null,stage:0,used:false};
      persist();
    }
    if(mode==='read'&&!draft.outcome){draft.used=true;persist();}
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
  const lesson=catalog.units.find(v=>v.meta===u);
  const e=q.explanation,m=maths.get(key(q)),extra=q.course==='c'?c[q.id]:{};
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
    return `<button data-idx="${idx}" aria-pressed="${selected}" class="choice ${mark}" ${locked?'disabled':''}><b>${String.fromCharCode(65+pos)}</b><div>${m?m.options[idx].html:esc(q.options[idx])}</div>${mark?'<b>'+(mark==='correct'?'✓':'×')+'</b>':''}</button>`;
  }).join('');
  const outcome={independent:'独立答对',assisted:'借助提示答对',incorrect:'未答对，已加入错题'}[draft.outcome];
  const assessment=done?`<div class="block ${draft.outcome==='incorrect'?'wrong':'correct'}">${draft.bySamples?'公开样例':isChoice?'判题结果':'自评结果'} · ${outcome}</div>`:'';
  const selfGrade=test&&!done&&!isChoice&&draft.checked;
  const showAnswer=test&&!done&&!draft.checked;
  const samples=(extra.samples||[]).map(([input,output])=>`<div class="block">样例输入${plain(input)}${full?'样例输出'+plain(output):''}</div>`).join('');
  const reasoning=`<div class="block correct"><h3>参考答案</h3>${answer}</div>
    ${m||e.answer!==e.solution?'<div class="solution"><h3>分步解析</h3>'+(m?m.solution:plain(e.solution))+'</div>':''}
    ${extra.diagram?'<pre>'+esc(extra.diagram)+'</pre>':''}${code(extra.code)}
    ${m&&draft.choice!=null&&m.options[draft.choice]?.reason?'<div class="block warning"><h3>选项辨析</h3>'+esc(m.options[draft.choice].reason)+'</div>':''}
    <div class="block warning"><h3>考点易错点</h3>${esc(e.pitfall)}</div>`;
  $('card').innerHTML=`<article>
    <div class="row meta"><span>${names[q.course]}</span><span>${esc(q.source)}</span><span>${esc(q.id)}</span><span class="badge ${q.level}">${q.level} ${labels[q.level]}</span><span>${kinds[q.kind]}</span>
    ${state.wrong?'<span class="badge wrong">未订正</span>':''}${state.mastery==='mastered'?'<span class="badge correct">已掌握</span>':''}</div>
    ${focus}<h2>${esc(q.title)}</h2>
    <div class="row meta"><button id="scope">${esc(u.title)} · 练同类题</button><a href="${esc(noteLink(u))}">回看笔记 ↗</a></div>
    <div class="prompt">${m?m.prompt:plain(q.prompt)}${extra.judge?'<details><summary>函数测试主程序</summary>'+code(extra.judge)+'</details>':''}${lab?'<details><summary>'+(extra.supplement?'补充样例':'公开样例')+' · '+extra.samples.length+' 组'+(full?'':'输入')+'</summary>'+samples+'</details>':samples}</div>
    ${options}
    ${lab?cLab.markup():!isChoice&&test?`<textarea id="response" maxlength="16000" class="${m?'':'code'}" ${done||draft.checked?'readonly':''} aria-label="我的答案" placeholder="写下答案或解题过程，核对后自评" rows="${q.kind==='fill'?2:5}">${esc(draft.text)}</textarea>`:''}
    ${showAnswer?'<div class="row actions">'+button('submit',isChoice?'提交答案':'核对答案','class="primary" '+((isChoice?draft.choice===null:!draft.text.trim())?'disabled':''))+'</div>':''}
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
  if(lab)cLab.attach({extra,draft,test,locked:locked||draft.checked,persist,engine,
    grade:passed=>{draft.bySamples=true;grade(passed);}});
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
  persist();
  render();
  if(focus)document.querySelector(focus)?.focus({preventScroll:true});
}
function grade(correct){
  if(draft.outcome)return;
  const outcome=correct?(draft.used?'assisted':'independent'):'incorrect';
  change(current,{type:'graded',outcome});
  draft.outcome=outcome;
  draft.stage=3;
  refresh('.answer details:last-child summary');
}
function advance(q){
  openQuestion(q);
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
function selectCourse(value){
  if(!Object.hasOwn(names,value))return;
  course=value;
  setKinds();
  unit=chapter='';
  reset(read(prefix+'last:'+course,''));
}
document.querySelector('.course-options').onclick=e=>{
  const link=e.target.closest('a[data-subject]');
  if(!link||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
  e.preventDefault();
  if(course!==link.dataset.subject)selectCourse(link.dataset.subject);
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
$('q').oninput=()=>filter();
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
$('card').oninput=e=>{
  if(e.target.id==='response'&&mode==='test'&&!draft.checked&&!draft.outcome){
    draft.text=e.target.value;
    persist();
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
    const pre=b.nextElementSibling;
    try{await navigator.clipboard.writeText(pre.textContent);b.textContent='已复制';}
    catch{
      const selection=window.getSelection();
      selection.selectAllChildren(pre);
      b.textContent='已选中，请复制';
    }
    return;
  }
  if(b.dataset.idx!==undefined){
    draft.choice=Number(b.dataset.idx);
    refresh('[data-idx="'+draft.choice+'"]');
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
  refresh('#'+b.id);
};
setKinds();
for(const field of ['kind','level']){
  const value=params.get(field);
  if(Array.from($(field).options).some(o=>o.value===value))$(field).value=value;
}
filter(params.get('id')?course+':'+params.get('id'):read(prefix+'last:'+course,''));
})().catch(error=>{
  document.getElementById('card').textContent='练习页未能载入，请刷新页面或重新构建离线版。';
  console.error(error);
});
