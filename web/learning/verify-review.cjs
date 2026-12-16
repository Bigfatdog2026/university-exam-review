const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {pathToFileURL}=require('node:url');
const base=process.env.SITE_URL||pathToFileURL(require('node:path').resolve(__dirname,'../site')).href+'/';
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
  try{
    const errors=[];
    const ctx=await browser.newContext({offline:base.startsWith('file:'),viewport:{width:360,height:800},isMobile:true,hasTouch:true});
    ctx.setDefaultTimeout(7500);
    ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
    const p=await ctx.newPage();
    const fit=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const scripts=[];
    p.on('request',r=>{if(r.resourceType()==='script')scripts.push(r.url());});
    await p.goto(base+'index.html');
    await p.waitForSelector('.course-start');
    assert(!scripts.some(src=>/notes-|quiz-bank|archive|subjects\.js/.test(src)));
    for(const course of ['calculus','linalg','c']){
      const card=p.locator('[data-course-card="'+course+'"]');
      assert.equal(await card.locator('.course-start').getAttribute('href'),'learn.html#course='+course);
      assert((await card.innerText()).includes('专项错题'));
    }
    await fit();
    console.log('Home scripts',scripts.length);
    scripts.length=0;
    await p.getByText('编程实训',{exact:true}).click();
    await p.waitForSelector('.lab');
    assert(!scripts.some(src=>/custom-quiz|learn-(calculus|linalg)|c-toolchain/.test(src)));
    await fit();
    const b=await ctx.newPage();
    const two=base+'learn.html#course=c&kind=lab&id=mid26-6-1';
    await p.goto(two);await p.waitForSelector('.meta:has-text("mid26-6-1")');
    await b.goto(two);await b.waitForSelector('#response');
    await p.fill('#response','int keep = 42;');
    await p.click('#mistake');
    await b.click('#save');
    for(const page of [p,b]){
      await page.reload();
      await page.waitForSelector('#mistake:disabled');
      assert.equal(await page.inputValue('#response'),'int keep = 42;');
      assert.equal(await page.getAttribute('#save','aria-pressed'),'true');
      const state=await page.evaluate(()=>JSON.parse(localStorage.getItem('minner:learning:v1:question:c:mid26-6-1')));
      assert(state.due_at&&state.state.wrong&&state.state.review);
    }
    await b.focus('#response');
    await p.fill('#response','int another = 17;');
    await b.waitForSelector('#notice:has-text("另一标签")');
    await b.fill('#response','int stale = 1;');
    await p.reload();await p.waitForSelector('#response');
    assert.equal(await p.inputValue('#response'),'int another = 17;');
    await b.close();
    await p.goto(base+'learn.html#course=calculus&id=custom-basic-limits-01');
    await p.waitForSelector('input[type=radio]');
    for(const theme of ['light','dark']){
      await p.click('#theme-toggle');
      for(const v of ['0','1','2','4'])assert.equal(await p.getByRole('radio',{name:new RegExp('^[A-D]，'+v+'$')}).count(),1);
    }
    await p.focus('#mastery');
    await p.keyboard.press('Tab');
    for(let i=0;i<24&&!await p.evaluate(()=>document.activeElement.matches('input[type=radio]'));i++)
      await p.keyboard.press('Tab');
    assert(await p.evaluate(()=>document.activeElement.matches('input[type=radio]')));
    await p.keyboard.press('ArrowRight');
    if(await p.isChecked('[data-idx="0"]'))await p.keyboard.press('ArrowRight');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#verdict:focus');
    await p.click('#save');
    await p.fill('#q','custom-basic-limits-01');
    await p.selectOption('#mastery','learning');
    await p.selectOption('#level','L1');
    await p.selectOption('#kind','choice');
    await p.click('[data-flag=wrong]');await p.click('[data-flag=review]');
    assert(!/wrong|review=|mastery|&q=/.test(p.url()));
    for(const action of ['reload','back','resume']){
      if(action==='reload')await p.reload();
      if(action==='back'){
        await p.click('.meta a');
        await p.waitForSelector('main h1');
        await p.goBack();
      }
      if(action==='resume'){await p.click('#reset');await p.click('#resume-scope');}
      await p.waitForSelector('#count:has-text("1 / 1 题")');
      assert.equal(await p.inputValue('#mastery'),'learning');
      assert.equal(await p.inputValue('#q'),'custom-basic-limits-01');
      assert.equal(await p.getAttribute('[data-flag=wrong]','aria-pressed'),'true');
      assert.equal(await p.getAttribute('[data-flag=review]','aria-pressed'),'true');
      await fit();
    }
    await p.click('#redo');await p.click('[data-idx="0"]');await p.click('#submit');
    await p.waitForSelector('#queue-note:has-text("移出")');
    for(const id of ['byr25cs','byr25ee','byr25com']){
      await p.goto(base+'c/exam.html?source='+id);
      await p.click('#exam-start-paper');
      await p.click('#exam-submit');
      const summary=await p.innerText('#exam-summary');
      assert(summary.includes(id==='byr25cs'?'自动判分 0 / 20':'尚未自评'));
      assert(!summary.includes('得分 0 / 0'));
      await p.click('[data-action=pending]');
      const grade='[data-action=self-correct]';
      p.once('dialog',d=>d.dismiss());
      await p.click(grade);
      assert.equal(await p.innerText('#exam-summary'),summary);
      p.once('dialog',d=>d.accept());
      await p.click(grade);
      await p.waitForSelector('#exam-summary:has-text("已评题得分")');
    }
    await p.goto(base+'c/review.html#pointer-cases');
    await p.waitForSelector('.pointer-cases[open]');
    assert.equal(await p.locator('.pointer-cases a:visible').count(),19);
    await p.fill('#pattern-search','bsearch');
    const link=p.locator('.pointer-cases a:visible').filter({hasText:'bsearch'});
    await link.click();
    await p.waitForSelector('#pointer-example-18');
    assert(p.url().endsWith('#notes-pointer-course/pointer-example-18'));
    assert(await p.locator('#pointer-example-18').evaluate(el=>el.getBoundingClientRect().top<innerHeight));
    const cases=p.locator('.pointer-example');
    assert.equal(await cases.count(),19);
    assert.equal(await p.locator('.pointer-example details[open]').count(),0);
    for(const card of await cases.all()){
      await card.locator('summary').click();
      const detail=await card.locator('details').innerText();
      assert(detail.includes('答案 ')&&detail.includes('解析 '));
    }
    for (const width of [320,360,1280]) {
      await p.setViewportSize({width,height:800});
      await fit();
      await p.click('#theme-toggle');
      await fit();
    }
    await p.setViewportSize({width:360,height:800});
    console.log('Pointer course examples, search and layout passed');
    assert.deepEqual(errors,[]);
    console.log('Review checks passed: lazy loading, two tabs, keyboard, queues, 3 exam reports.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
