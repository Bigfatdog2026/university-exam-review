const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const base=process.env.SITE_URL||pathToFileURL(require('node:path').resolve(__dirname,'../site')).href+'/';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
 try{
  const p=await browser.newPage({offline:base.startsWith('file:'),viewport:{width:390,height:844}});
  p.setDefaultTimeout(6500);
  let scripts=[],errors=[];
  p.on('pageerror',e=>{console.error(e);errors.push(e.message);});
  p.on('console',m=>{if(m.type()==='error')console.error(m.text());});
  p.on('request',r=>{if(r.resourceType()==='script')scripts.push(r.url().split('/').pop());});
  await p.addInitScript(()=>{
    window.reads=0;
    const get=Storage.prototype.getItem;
    Storage.prototype.getItem=function(key){window.reads++;return get.call(this,key);};
  });
  async function visit(path,sel){
    scripts=[];
    await p.goto(base+path);
    await p.waitForSelector(sel);
  }
  function forbid(re){assert.deepEqual(scripts.filter(s=>re.test(s)),[]);}
  await visit('index.html#home','.course-start');
  assert(await p.evaluate(()=>!!globalThis.courseRoutes));
  await p.click('.search-open');
  forbid(/directory|search-|questions|notes|toolchain/);
  await p.waitForFunction(()=>document.querySelectorAll('#search-results a').length===3);
  await p.evaluate(()=>{
    const input=document.querySelector('#search-query');
    input.dispatchEvent(new CompositionEvent('compositionstart'));
    input.value='ji';
    input.dispatchEvent(new InputEvent('input',{isComposing:true}));
  });
  await p.waitForTimeout(115);
  forbid(/directory|search-|questions|notes|toolchain/);
  await p.evaluate(()=>document.querySelector('#search-query').dispatchEvent(new CompositionEvent('compositionend')));
  await p.fill('#search-query','积分');
  await p.waitForSelector('#search-results a');
  forbid(/directory-|linalg|note-|questions-|papers-|review-|quiz-bank/);
  await p.selectOption('#search-scope','all');
  await p.fill('#search-query','ＬＡ－００１');
  await p.waitForSelector('#search-results a[href="#linalg/LA-001"]');
  await p.press('#search-query','Enter');
  await p.waitForSelector('a[href*="id=LA-001"]');
  for(const course of ['calculus','linalg']){
    await p.goto('about:blank');
    await visit('index.html#'+course+'/topics','main h1');
    assert(await p.locator('#chapter-nav a').count());
    forbid(/note-|questions-|papers-|review-|quiz-bank|search-/);
    await visit('index.html#'+course+'/quiz-small','#small-source');
    forbid(/note-|questions-|papers-|review-|quiz-bank/);
    await p.selectOption('#small-source','custom');
    await p.click('[data-quiz=start]');
    await p.waitForSelector('[data-option]');
    const before=await p.innerText('.quiz-options');
    assert(before.trim()&&!before.includes('undefined'));
    await p.reload();
    await p.waitForSelector('[data-option]');
    assert.equal(await p.innerText('.quiz-options'),before);
    await p.evaluate(async()=>{
      for(let i=0;i<10;i++){
        document.querySelector('[data-option]').click();
        if(!document.querySelector('.feedback details')?.innerText)throw Error('missing feedback');
        document.querySelector('[data-quiz=next],[data-quiz=submit]').click();
      }
    });
    await p.waitForSelector('.quiz-score-summary');
    forbid(/note-|papers-|review-|quiz-bank/);
    await visit('index.html#'+course+'/examples','.library-row');
    await visit('index.html#'+course+'/study-review','.flow-question');
    await p.goto('about:blank');
    await visit('index.html#'+course+'/quiz-exam','.exam-paper-row');
    forbid(/questions-|note-|-paper-\d/);
    await p.locator('.exam-paper-row').first().click();
    await p.waitForSelector('.exam-prompt-block');
    await p.click('[data-exam-action=submit]');
    await p.click('[data-exam-action=confirm-submit]');
    await p.waitForSelector('.answer-review details',{state:'attached'});
    await visit('index.html#'+course+'/quiz-exam/compose-manual','#exam-compose');
    await p.selectOption('[data-compose-filter=source]','custom');
    await p.locator('.compose-preview summary').first().click();
    await p.waitForSelector('.compose-preview[open] p');
    await p.locator('[data-compose-pick]').first().check();
    await p.click('#exam-compose [type=submit]');
    await p.waitForSelector('.exam-prompt-block p');
    await p.reload();
    await p.waitForSelector('.exam-prompt-block p');
    await visit('index.html#'+course+'/quiz-exam/custom-mock','.exam-prompt-block');
    assert.equal(await p.locator('.exam-prompt-block').count(),20);
    await visit('index.html#'+course+'/paper/'+(course==='calculus'?'1/一-1':'linalg-98/1'),'main .article details');
    assert(!/undefined/.test(await p.textContent('main')));
  }
  await visit('index.html#calculus/simplify-expand/point-1','#point-1');
  for(const course of ['calculus','linalg','c']){
  await p.goto('about:blank');
  await visit('learn.html#course='+course,'#next');
  const counts=await p.evaluate(()=>{
    reads=0;document.getElementById('next').click();
    const next=reads;
    reads=0;const el=document.getElementById('level');el.value='L1';el.dispatchEvent(new Event('change'));
    const filter=reads;
    reads=0;document.getElementById('save').click();
    const mark=reads;
    reads=0;document.querySelector('[data-flag=review]').click();
    const review=reads;
    reads=0;const q=document.getElementById('q');q.value='no-match-982121';q.dispatchEvent(new Event('input'));
    return {next,filter,mark,review,empty:reads};
  });
  console.log(course,'storage reads',counts);
  assert(counts.next<=15&&Math.max(...Object.values(counts))<=30);
  }
  await visit('c/index.html#home/course-guide','#course-guide h1');
  forbid(/wasm|library|exam-bank|c-note-|toolchain/);
  await p.click('#search-button');
  await p.fill('#search-input','bsearch');
  await p.waitForSelector('#search-results a');
  await visit('c/exam.html?nav=links','#exam-start-paper');
  forbid(/wasm|library|toolchain/);
  assert.equal(await p.locator('#exam-directory input').count(),0);
  await p.click('#exam-open-filters');
  await p.waitForSelector('#exam-directory input');
  assert.equal(await p.locator('#exam-directory input').count(),40);
  await p.click('#exam-directory button');
  assert.equal(await p.locator('#exam-directory input').count(),80);
  await p.click('#exam-start-paper');
  await p.waitForSelector('#exam-attempt [data-response]');
  const changed=await p.evaluate(()=>{
    const obs=new MutationObserver(()=>{});
    obs.observe(document.getElementById('exam-numbers'),{subtree:true,attributes:true,childList:true});
    const el=document.querySelector('#exam-attempt [data-response]');
    if(el.type==='radio')el.click();else{el.value='a';el.dispatchEvent(new Event('input',{bubbles:true}));}
    return new Set(obs.takeRecords().map(r=>r.target.closest('button'))).size;
  });
  console.log('Changed question numbers',changed);
  assert(changed<=1,'unrelated question numbers changed');
  assert.deepEqual(errors,[]);
  console.log('Loading and interaction budgets passed');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
