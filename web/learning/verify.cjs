const path=require('node:path'),{pathToFileURL}=require('url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url=process.env.SITE_URL || pathToFileURL(path.resolve(__dirname,'../site')).href+'/';
(async()=>{
const br=await chromium.launch({executablePath:process.env.CHROME_BIN});
try{
const p=await br.newPage({offline:url.startsWith('file:'),viewport:{width:1360,height:960}});

p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,100))});
p.setDefaultTimeout(8000);
const assert=require('node:assert/strict');
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
const click=s=>p.locator(s).first().click();
const pick=async id=>{await click('.subject-picker summary');await click('.course-options [data-subject="'+id+'"]');};
const has=async text=>p.waitForFunction(s=>document.body.innerText.includes(s),text);
const checkFit=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
await p.goto(url+'index.html#calculus/custom-basic-limits-01');
await click('[href*="learn.html"][href*="id=custom-basic-limits-01"]');
await has('消掉指数的线性项');
assert.equal(await p.locator('.solution').count(),0);
await click('[data-idx="1"]');
await p.reload();
assert(await p.isChecked('[data-idx="1"]'));
await click('#submit');await has('未答对');
await click('#save');await click('#redo');
await click('[data-stage="1"] summary');await has('找出真正趋于零的量');
await click('[data-idx="0"]');await click('#submit');await has('借助提示答对');await has('未订正');
await click('#redo');await click('[data-idx="0"]');await click('#submit');await has('独立答对');
await click('#unitMaster');await has('1 / 7');
await click('[data-flag="wrong"]');await has('没有符合条件');
await click('#reset');await click('[data-flag="review"]');await has('第 1 / 1 题');
await pick('linalg');await has('100 题');
await p.selectOption('#level','L3');await has('20 题');await p.reload();await has('20 题');
await p.selectOption('#kind','proof');
if(await p.locator('#response').count()){
 await p.fill('#response','proof');await click('#submit');await click('#right');await has('自评结果');
}
await pick('c');await has('271 题');
// Compare against the paper itself so losing a field during export fails the test.
const paper=require('node:vm').runInNewContext(require('node:fs').readFileSync(
  path.resolve(__dirname,'../../courses/c/docs/data/paper-2026-data.js'),'utf8')+'\nautumn2026Paper');
const items=paper.sections.flatMap(section=>section.questions);
const snippets=items.filter(item=>item.questionCode);
assert.ok(snippets.length>=2);
for(const item of snippets){
  await p.fill('#q','mid26-'+item.id);
  await has(item.stem);
  const lines=p.locator('.prompt .given-code pre [data-line]');
  await lines.first().waitFor({state:'visible'});
  assert.equal((await lines.allTextContents()).join('\n'),item.questionCode);
  assert.equal(await p.locator('.choice').count(),item.choices.length);
  assert.equal(await p.locator('.answer .correct,#response').count(),0);
  await checkFit();
  await click('[data-idx="'+item.correct+'"]');await click('#submit');await has('独立答对');
}
await p.fill('#q','exercise-factor-digits');await has('int factor_score(int n);');
await p.fill('#q','mid26-8-4');await has(items.find(item=>item.id==='8-4').instruction);
await p.fill('#q','mid26-6-1');await has('整数重组二');
await p.fill('#response','int main(){}');await p.reload();assert.equal(await p.inputValue('#response'),'int main(){}');
await click('#submit');await has('复制代码');await click('#wrong');await has('未答对');
await click('[data-mode="read"]');await has('配套例题');
await click('#theme-toggle');await p.setViewportSize({width:320,height:800});await checkFit();
await p.fill('#q','LA-001');await has('没有符合条件');
await pick('linalg');await has('100 题');
await p.fill('#q','LA-001');await has('先造零再展开');await checkFit();
await click('[data-mode="test"]');await p.goto(url+'c/review.html?nav=links#matrix-pointer');
await p.locator('[data-pattern="matrix-pointer"]').evaluate(el=>el.open=true);
await click('[data-pattern="matrix-pointer"] a[href*="learn.html"]');
await has('二维数组和数组指针');await checkFit();
await p.goto(url+'index.html#linalg/part-29');
await click('.study-practice [href*="learn.html"]');await has('矩阵的秩');await checkFit();
console.log('all UI flows passed',errors);assert.deepEqual(errors,[]);

// Use a fresh browser context to avoid the last question and theme of the interactive run.
const sweep=await br.newPage({offline:url.startsWith('file:'),viewport:{width:320,height:800}});
sweep.on('pageerror',e=>errors.push(e.message));
await sweep.goto(url+'learn.html');
await sweep.click('[data-mode="read"]');
await sweep.click('#theme-toggle');
const report=await sweep.evaluate(async()=>{
  const misses=[],broken=[],flags=[],visited=new Set();
  await document.fonts.ready;
  const n=reviewData.catalog.questions.length;
  for(const course of ['calculus','linalg','c']){
    document.querySelector('.course-options [data-subject="'+course+'"]').click();
    const deadline=Date.now()+15000;
    while(document.querySelector('.course-options [aria-current="true"]')?.dataset.subject!==course){
      if(Date.now()>deadline)throw Error('Switch timeout: '+course);
      await new Promise(r=>setTimeout(r,10));
    }
    const count=reviewData.catalog.questions.filter(q=>q.course===course).length;
    for(let i=0;i<count;i++){
      const id=document.querySelector('.meta span:nth-child(3)').textContent;
      visited.add(id);
      const width=document.documentElement.scrollWidth;
      if(width>320)misses.push([id,width]);
      if(!document.querySelector('.prompt')?.textContent.trim()||
         !document.querySelector('.answer .correct')?.textContent.trim()||
         document.querySelector('.katex-error')) broken.push(id);
      if(course==='c'){
        const {questionCode,signature,instruction}=reviewData.c[id];
        const prompt=document.querySelector('.prompt');
        if(questionCode&&Array.from(prompt.querySelectorAll('.given-code pre span'),el=>el.textContent).join('\n')!==questionCode.trimEnd())broken.push(id);
        for(const text of [signature,instruction])if(text&&!prompt.innerText.includes(text))broken.push(id);
      }
      if(document.querySelector('.choice')&&!document.querySelector('.choice.correct'))flags.push(id);
      if(i<count-1){
        document.querySelector('#next').click();
        const until=Date.now()+5000;
        while(document.querySelector('.meta span:nth-child(3)')?.textContent===id){
          if(Date.now()>until)throw Error('Next timeout '+id);
          await new Promise(r=>setTimeout(r,10));
        }
      }
    }
  }
  return {n,visited:visited.size,misses,broken,flags};
});
console.log(report);
assert.equal(report.n,671);
assert.equal(report.visited,report.n);
for(const key of ['misses','broken','flags'])assert.deepEqual(report[key],[]);
assert.deepEqual(errors,[]);
} finally {await br.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
