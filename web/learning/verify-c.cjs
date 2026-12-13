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
    await run(ref,'样例通过 2 / 2',true);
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
    await run('int integerConcatenation(int a,int b,int n){return 0;}','第 1 行不同',true);
    assert.equal(await p.locator('#lab-output details[open]').count(),2);
    await click('#lab-record');
    await see('#card','未订正');
    await click('#redo');
    await run('int integerConcatenation(int a,int b,int n){int k=1;while(n-->0) k*=10;return (a%k)*k+b/k;}','样例通过 2 / 2',true);
    await click('#lab-record');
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
    const report=await p.evaluate(async()=>{
      const url=URL.createObjectURL(new Blob([cWorkerSource],{type:'text/javascript'}));
      let programs=0,samples=0;
      try {
        for(const [id,q] of Object.entries(reviewData.c)){
          if(!q.code)continue;
          const source=/\bmain\s*\(/.test(q.code)?q.code:q.judge+'\n'+q.code;
          const worker=new Worker(url);
          try {
            const results=await new Promise((resolve,reject)=>{
              const deadline=setTimeout(()=>reject(Error(id+' timeout')),10000);
              worker.onerror=e=>{clearTimeout(deadline);reject(Error(id+' '+e.message));};
              worker.onmessage=({data})=>{
                if(data.phase)return;
                clearTimeout(deadline);
                if(data.error)reject(Error(id+' '+data.error));
                else resolve(data.results);
              };
              worker.postMessage({source,inputs:q.samples.map(([input])=>input)});
            });
            if(results.length!==q.samples.length)throw Error(id+' sample count');
            for(const [i,{stdout,status}] of results.entries()){
              const verdict=reviewEngine(4,{expected:q.samples[i][1],stdout,status});
              if(!verdict.passed)throw Error(id+' #'+i+' diff at '+verdict.first_line);
              samples++;
            }
            programs++;
          } finally { worker.terminate(); }
        }
        return {programs,samples};
      }finally{URL.revokeObjectURL(url);}
    });
    assert.deepEqual(report,{programs:68,samples:87});
    assert.deepEqual(errors,[]);
    console.log(base,report);
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

