// Compare a local baseline with the new site. No typed terms or saved progress leave the test context.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path'),assert=require('node:assert/strict');
const terms=['极限','矩阵','积分','ＬＡ－００１','特征 值','x','１／２','custom-basic-limits-01','行列式','导数','一-1','卷 98','线性方程组','其他','分部积分','零命中0000'];
async function compare(browser,root){
  const p=await browser.newPage({offline:true,viewport:{width:390,height:844}});
  const cdp=await p.context().newCDPSession(p);
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  await p.goto(pathToFileURL(path.resolve(root,'index.html')).href+'#calculus/topics');
  await p.waitForSelector('#chapter-nav a',{state:'attached'});
  await p.click('.search-open');
  await p.selectOption('#search-scope','all');
  await p.fill('#search-query','极限');
  await p.waitForSelector('#search-results a[href*="linalg"],#search-results a[href*="calculus"]');
  await p.waitForFunction(()=>[...contexts.values()].every(c=>c.searchIndex||!c.subject.pending));
  const data=await p.evaluate(async terms=>{
    const snapshots=[],times=[];
    for(let run=0;run<4;run++)for(const term of terms){
      search.value=term;
      const start=performance.now();
      await updateSearch();
      if(run)times.push(performance.now()-start);
      else snapshots.push([searchEntries.map(e=>e.context.subject.id+'/'+e.entry.id),searchResults.innerHTML]);
    }
    return {snapshots,times};
  },terms);
  await p.close();
  const sorted=data.times.sort((a,b)=>a-b);
  console.log(root,'median / p95 (ms)',sorted[Math.floor(sorted.length/2)].toFixed(1),sorted[Math.ceil(sorted.length*.95)-1].toFixed(1));
  return data.snapshots;
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
 try{
   const before=await compare(browser,process.argv[2]),after=await compare(browser,process.argv[3]||'web/site');
   for(let i=0;i<terms.length;i++){
     assert.deepEqual(after[i][0],before[i][0],terms[i]+' order');
     assert.equal(after[i][1],before[i][1],terms[i]+' first page');
   }
   console.log('Search parity passed',terms.length,'queries');
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
