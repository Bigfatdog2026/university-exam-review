const {chromium}=require(process.env.PLAYWRIGHT_MODULE ||'playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),gzip=require('node:zlib').gzipSync;
const root=path.resolve(process.argv[2]||'web/site'),prefix='/university-exam-review/';
const files=new Map();
const limits=[250000,250000,250000,400000,325000,300000,220000,280000,350000,100000];
let failed=false;
const server=http.createServer((req,res)=>{
 const file=decodeURIComponent(new URL(req.url,'http://localhost').pathname).slice(prefix.length);
 const p=path.resolve(root,file);
 if(!req.url.startsWith(prefix)||!p.startsWith(root+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile())return res.writeHead(404).end();
 if(!files.has(file)){const d=fs.readFileSync(p);files.set(file,{raw:d.length,body:gzip(d,{level:6})});}
 const {body}=files.get(file);
 res.writeHead(200,{'Content-Encoding':'gzip','Content-Length':body.length,'Content-Type':({'.css':'text/css','.js':'text/javascript','.html':'text/html','.woff2':'font/woff2'})[path.extname(p)]||'application/octet-stream'});res.end(body);
});
const cases=['index.html#calculus/topics','index.html#linalg/topics','index.html#calculus/quiz-small','learn.html#course=calculus','learn.html#course=linalg','learn.html#course=c','c/index.html#home/course-guide','c/exam.html','index.html#linalg/part-12','index.html#home'];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const results={};
 try{
 for(const route of cases.filter(s=>s.includes(process.env.PERF_FILTER||""))){
 let runs=results[route]=[];
 for(let i=0;i<Number(process.argv[3]||3);i++){
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true});
 const p=await ctx.newPage(),cdp=await ctx.newCDPSession(p);
 await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
 await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:200000,uploadThroughput:93750});
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 const paths=[];p.on('response',r=>{if(r.url().includes(prefix))paths.push(decodeURIComponent(new URL(r.url()).pathname.slice(prefix.length)));});
 p.on('pageerror',e=>{console.error(e.message);failed=true;});
 await p.addInitScript(()=>{window.long=[];new PerformanceObserver(l=>long.push(...l.getEntries().map(e=>e.duration))).observe({type:'longtask',buffered:true})});
 await p.goto('http://127.0.0.1:'+server.address().port+prefix+route,{waitUntil:'commit'});
 const sel=route.startsWith('learn')?'#next':route.endsWith('topics')?'#chapter-nav a':route.endsWith('small')?'#small-source':route.endsWith('#home')?'.course-start':route.endsWith('exam.html')?'#exam-start-paper':route.endsWith('12')?'main .katex':'main h1';
 await p.waitForSelector(sel,{state:'attached',timeout:50000});
 const ms=await p.evaluate(()=>Math.round(performance.now()));await p.waitForTimeout(1500);
 const stats=await p.evaluate(()=>({heading:document.querySelector('main h1')?.innerText,fcp:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime),long:long.reduce((a,b)=>a+b,0)}));
 runs.push({ms,...stats,raw:paths.reduce((a,n)=>a+(files.get(n)?.raw||0),0),gzip:paths.reduce((a,n)=>a+(files.get(n)?.body.length||0),0),paths});
 if(route.endsWith('quiz-small')){
   await p.selectOption('#small-source','custom');
   const start=await p.evaluate(()=>{const t=performance.now();document.querySelector('[data-quiz=start]').click();return t;});
   await p.waitForSelector('[data-option]');
   const delay=await p.evaluate(start=>performance.now()-start,start);
   await p.waitForTimeout(1200);
   const bytes=paths.reduce((a,n)=>a+(files.get(n)?.body.length||0),0);
   runs.at(-1).firstAnswer={delay,bytes};
   if(bytes>500000&&process.env.PERF_STRICT==='1')failed=true;
 }
 if(route.startsWith('learn')){
   runs.at(-1).warm=await p.evaluate(async()=>{
     const times=[];
     for(let i=0;i<8;i++){
       const button=document.getElementById(i%2?'prev':'next');
       const label=document.getElementById('count').textContent;
       const start=performance.now();
       button.click();
       await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
       if(label===document.getElementById('count').textContent)throw Error('Question did not advance');
       times.push(Math.round(performance.now()-start));
     }
     return times;
   });
 }
 await ctx.close();
 }
 const limit=limits[cases.indexOf(route)];
 const median=runs.map(r=>r.ms).sort((a,b)=>a-b)[Math.floor(runs.length/2)];
 console.log(route,runs.map(r=>r.ms),runs[0].gzip,runs[0].heading);
 if(runs.some(run=>run.gzip>limit)||(route.endsWith('/topics')&&median>2500)){
   console.warn('Over budget',route,'gzip limit',limit,'median ms',median);
   if(process.env.PERF_STRICT==='1')failed=true;
 }
 if(process.argv[4])fs.writeFileSync(process.argv[4],JSON.stringify(results,null,2));
 }
 }finally{await browser.close();server.close();}
 if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});