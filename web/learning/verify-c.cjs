const { chromium }=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const base=process.env.SITE_URL || pathToFileURL(path.resolve(__dirname,'../site')).href+'/';

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
  try{
    const errors=[], p=await browser.newPage({offline:base.startsWith('file:'),viewport:{width:960,height:627}});
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(15000);
    const click=sel=>p.locator(sel).first().click();
    const see=(sel,text)=>p.waitForFunction(([s,t])=>document.querySelector(s)?.innerText.includes(t),[sel,text]);
    const run=async (src,expect,judge=false)=>{
      await p.fill('#response',src);
      await click(judge?'#lab-check':'#lab-run');
      try{await see('#lab-output',expect);}
      catch(e){throw new Error(expect+' vs '+(await p.innerText('#lab-output')).slice(0,320)+errors.join(','));}
    };
    await p.goto(base+'learn.html#course=c&kind=lab&id=mid26-6-1');
    await see('#count','68 题');
    assert.equal(await p.evaluate(()=>typeof cWorkerSource),'undefined');
    await click('#lab-trace summary');
    for(const [name,expected] of [['pointer','p → a[1]'],['recursion','gcd(18, 12)'],['loop','i = 1']]){
      await p.selectOption('#trace-choice',name);
      await click('#trace-next');
      await see('#trace-cells',expected);
      assert.equal(await p.locator('#trace-src .running').count(),1);
      await click('#trace-prev');
      assert(await p.isDisabled('#trace-prev'));
    }
    await click('#lab-trace summary');
    await click('#lab-template');
    assert((await p.inputValue('#response')).includes('int integerConcatenation('));
    await p.fill('#lab-in','12 30');
    const sum='#include <stdio.h>\nint main(void){int a,b; scanf("%d%d",&a,&b); printf("%d",a+b);return 0;}';
    await run(sum,'42');
    await p.reload();
    await see('#count','68 题');
    assert.equal(await p.inputValue('#lab-in'),'12 30');
    assert.equal(await p.inputValue('#response'),sum);
    await click('[data-mode=read]');
    const ref=await p.inputValue('#response');
    await run(ref,'样例通过 5 / 5',true);
    assert.equal(await p.locator('#lab-record').count(),0);
    await p.fill('#response','int main(void){return 3;}');
    await click('[data-mode=test]');
    assert.equal(await p.inputValue('#response'),sum);
    await click('#redo');
    await run('int integerConcatenation(int a,int b,int n){\n bad statement;\n}','编译失败');
    await click('#lab-output button');
    assert.equal(await p.locator('#response').evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd)),' bad statement;');
    await p.fill('#lab-in',' x');
    await run('#include <stdio.h>\nint main(void){char c;scanf("%c",&c);printf("[%c]",c);return 0;}','[ ]');
    await run('int main(void){ for(;;){} }','超过 3 秒');
    await run('#include <stdio.h>\nint main(void){for(;;)puts("abc");}','输出超过');
    await click('#lab-run');
    await p.evaluate(()=>document.getElementById('lab-stop').click());
    await see('#lab-output','已停止');
    await run('int integerConcatenation(int a,int b,int n){return a%100*100+b/100;}','第 1 行不同',true);
    await run('int integerConcatenation(int a,int b,int n){return 0;}','第 1 行不同',true);
    assert.equal(await p.locator('#lab-output details[open]').count(),5);
    await click('#lab-record');
    await see('#card','未订正');
    await click('#redo');
    await run('int integerConcatenation(int a,int b,int n){int k=1;while(n-->0) k*=10;return (a%k)*k+b/k;}','样例通过 5 / 5',true);
    await click('#lab-record');
    await see('#card','公开样例通过 5 / 5');
    await see('#card','未订正');
    await click('#right');
    await see('#card','独立答对');
    assert(!(await p.innerText('#card')).includes('未订正'));
    await click('#theme-toggle');
    await p.setViewportSize({width:320,height:720});
    await click('#lab-trace summary');
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await click('#lab-filter');
    await see('#count','271 题');
    await click('#lab-filter');
    await see('#count','68 题');
    console.log('C editor, traces, diagnostics, limits, grading and draft checks passed');
    // Capture the actual Clipboard API payload. Paste it into the editor, then
    // exercise the same compiler, driver, result rendering and Rust checker as a user.
    await click('[data-mode=read]');
    await p.selectOption('#kind','lab');
    await p.evaluate(()=>{
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
        writeText:async text=>{window.copied=text;}
      }});
    });
    await click('.answer [data-copy]');
    const report=await p.evaluate(async()=>{
      const get=id=>document.getElementById(id);
      const seen=new Set();
      let samples=0;
      while(true){
        const id=document.querySelector('.meta span:nth-child(3)').textContent;
        if(seen.has(id))throw Error('Duplicate '+id);
        seen.add(id);
        const q=reviewData.c[id];
        window.copied=null;
        document.querySelector('.answer [data-copy]').click();
        if(window.copied!==q.code.replace(/\r\n/g,'\n'))throw Error(id+' clipboard mismatch');
        const box=get('response');
        box.value=window.copied;
        box.dispatchEvent(new Event('input',{bubbles:true}));
        get('lab-check').click();
        const start=Date.now();
        while(!get('lab-stop').hidden && Date.now()-start<12000)await new Promise(r=>setTimeout(r,15));
        const expected=q.samples.length;
        if(get('lab-output').querySelectorAll('summary.ok').length!==expected)
          throw Error(id+' '+get('lab-output').innerText.slice(0,160));
        samples+=expected;
        if(get('next').disabled)break;
        get('next').click();
      }
      Object.defineProperty(navigator,'clipboard',{value:undefined});
      const copy=document.querySelector('.answer [data-copy]');
      copy.click();
      await Promise.resolve();
      const field=copy.nextElementSibling;
      if(field.hidden||field.selectionEnd!==field.value.length||!field.value.includes('\n'))throw Error('Copy fallback');
      return {programs:seen.size,samples};
    });
    assert.deepEqual(report,{programs:68,samples:101});
    assert.deepEqual(errors,[]);
    console.log(base,report);
    console.log('Clipboard round trips passed:',report.programs);
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

