const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const base = process.env.SITE_URL || pathToFileURL(path.resolve(__dirname,'../site')).href+'/';

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN});
  try {
    const context = await browser.newContext({colorScheme:'light',offline:base.startsWith('file:')});
    const p = await context.newPage();
    p.setDefaultTimeout(10000);
    const errors = [];
    p.on('pageerror', e=>errors.push(e.message));
    p.on('request', r=>{ if(/\/v1\/|\/sync\.js/.test(r.url()))errors.push(r.url()); });
    const sizes = [320,390,720,900,901,960,1360];
    const reference = new Map();
    const entries = ['index.html#calculus/topics','learn.html#course=linalg','c/index.html?nav=links#home','c/review.html','c/exam.html','c/paper-2026-midterm.html'];
    for (const entry of entries) {
      await p.goto(base+entry);
      await p.waitForSelector('#theme-toggle svg');
      assert.deepEqual(await p.locator('.course-options a').evaluateAll(links=>links.map(a=>a.dataset.subject)),['calculus','linalg','c']);
      if(entry.startsWith('c/index')){
        await p.waitForSelector('#course-guide h1');
        assert.equal(await p.locator('#main .hero,#study-path').count(),0);
        assert.equal(await p.locator('#top-catalog').getAttribute('aria-current'),'page');
        assert.equal(await p.getByText('复习首页',{exact:true}).count(),1);
        assert.ok(await p.locator('.home-topic').count()>0);
      }
      assert.equal(await p.locator('#account, #account-dialog, [name="review-sync"]').count(),0);
      for(const width of sizes){
        await p.setViewportSize({width,height:627});
        const layout=await p.evaluate(()=>{
          const rect=s=>document.querySelector(s).getBoundingClientRect();
          const button=rect('#theme-toggle');
          return {x:button.x,y:button.y,w:button.width,h:button.height,
            header:rect('.topbar').height,picker:rect('.subject-picker').x,
            overflow:Math.max(0,document.querySelector('.top-inner').scrollWidth-innerWidth),
            overlap:rect('#learn-link').right>rect('.subject-picker').left&&rect('#learn-link').top<rect('.subject-picker').bottom};
        });
        if(layout.overflow||layout.overlap||reference.has(width)&&JSON.stringify(reference.get(width))!==JSON.stringify(layout))
          errors.push({entry,width,layout,expected:reference.get(width)});
        if(!reference.has(width))reference.set(width,layout);
      }
      assert.equal(await p.locator('html').getAttribute('data-theme'),entry===entries[0]?'light':'dark');
      if(entry===entries[0])await p.click('#theme-toggle');
      assert.equal(await p.locator('#theme-toggle').getAttribute('aria-label'),'切换到浅色主题');
    }
    console.log('Header checks',entries.length*sizes.length,errors.slice(0,4));
    assert.deepEqual(errors,[]);
    await p.click('#learn-link');
    await p.waitForSelector('#card .meta');
    await p.keyboard.press('/');
    assert.equal(await p.evaluate(()=>document.activeElement.id),'q');
    const other=await context.newPage();
    await other.goto(base+'index.html#linalg/topics');
    await other.click('#theme-toggle');
    await p.waitForSelector('html[data-theme=light]');
    await p.click('#mistake');
    const download=p.waitForEvent('download');
    await p.click('#export-study');
    const file=await (await download).path();
    const fresh=await browser.newPage({viewport:{width:1280,height:700},offline:base.startsWith('file:')});
    fresh.on('dialog',d=>d.accept());
    await fresh.goto(base+'learn.html#course=c');
    await fresh.setInputFiles('#import-file',file);
    await fresh.waitForSelector('#mistake:disabled');
    await fresh.reload();
    await fresh.waitForSelector('#mistake:disabled');
    await fresh.setInputFiles('#import-file',file);
    await fresh.getByText('没有可新增的进度。').waitFor();
    await fresh.click('[data-tab=topics]');
    await fresh.waitForSelector('#top-catalog');
    await fresh.click('.subject-picker summary');
    await fresh.click('[data-subject=linalg]');
    await fresh.waitForSelector('.layout[data-course=linalg]');
    await fresh.click('.subject-picker summary');
    await fresh.click('[data-subject=c]');
    await fresh.waitForSelector('#course-guide h1');
    await fresh.click('.home-topic:first-child summary');
    await fresh.click('.home-topic:first-child li:first-child a');
    await fresh.waitForSelector('#main .article');
    await fresh.click('#top-catalog');
    await fresh.waitForSelector('#course-guide h1');
    await fresh.click('[data-tab=home]');
    await fresh.waitForSelector('.subject-grid.has-c-course');
    await fresh.goto(base+'learn.html#id=LA-001&subject=linalg');
    await fresh.waitForSelector('.meta');
    assert.equal(await fresh.locator('.current-subject').textContent(),'线性代数');
    assert.match(await fresh.locator('#count').innerText(),/100 题/);
    assert.match(await fresh.locator('.meta').first().innerText(),/LA-001/);
    await fresh.goto(base+'learn.html#id=custom-basic-limits-01&subject=calculus');
    await fresh.waitForSelector('.meta:has-text("custom-basic-limits-01")');
    assert.equal(await fresh.locator('.current-subject').textContent(),'数学分析');
    assert.match(await fresh.locator('#count').innerText(),/300 题/);
    assert.deepEqual(errors,[]);
    console.log('Theme, navigation and backup round trip OK');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
