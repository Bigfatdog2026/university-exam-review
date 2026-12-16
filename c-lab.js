// Static C practice. The only data sent to the worker is the program and its input.
globalThis.cLab = (() => {
  const $=id=>document.getElementById(id);
  const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const plain=text=>'<pre>'+esc(text)+'</pre>';
  let loading, cancel;
  // Scratch changes made while reading never replace a test submission.
  const playgrounds=new WeakMap();
  function loadCompiler(){
    if(!loading)loading=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='c-toolchain.js?v=db7c8c384bf5';
      script.onload=()=>resolve(globalThis.cWorkerSource);
      script.onerror=()=>{
        loading=null;
        script.remove();
        reject(Error('未能载入编译工具，请确认已完整解压离线包或刷新网页。'));
      };
      document.head.append(script);
    });
    return loading;
  }

  const grammar=/\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|^\s*#\w+|\b(?:int|char|long|short|float|double|void|size_t|unsigned|signed|struct|typedef|enum|union|const|static|extern|return|break|continue|if|else|switch|case|default|for|while|do|sizeof|NULL|EOF|true|false)\b|\b(?:0x[\da-fA-F]+|\d+\.?\d*)\b|\b\w+(?=\s*\()/gm;
  function highlight(source){
    let html='',pos=0;
    for(const match of source.matchAll(grammar)){
      const t=match[0];
      const cls=t.startsWith('/')?'comment':/^['"]/.test(t)?'literal':/^\d/.test(t)?'number':'keyword';
      html+=esc(source.slice(pos,match.index))+'<i class="'+cls+'">'+esc(t)+'</i>';
      pos=match.index+t.length;
    }
    return html+esc(source.slice(pos));
  }

  function walkthrough(engine){
    let frame=0,trace;
    const select=$('trace-choice');
    function draw(){
      const [line,cells,note]=trace.frames[frame];
      $('trace-src').innerHTML=trace.code.split('\n').map((s,i)=>
        `<span data-line="${i+1}" class="${i+1===line?'running':''}">${esc(s)}</span>`).join('');
      $('trace-cells').innerHTML=cells.map(v=>'<code>'+esc(v)+'</code>').join('');
      $('trace-note').textContent=note;
      $('trace-pos').textContent=(frame+1)+' / '+trace.frames.length;
      $('trace-prev').disabled=frame===0;
      $('trace-next').disabled=frame===trace.frames.length-1;
    }
    select.onchange=()=>{trace=engine(5,select.value);frame=0;draw();};
    $('trace-prev').onclick=()=>{frame--;draw();};
    $('trace-next').onclick=()=>{frame++;draw();};
    select.onchange();
  }

  function markup(){
    return `<section class="lab" aria-label="C 语言编程实训">
      <div class="lab-head"><strong>main.c</strong><small>C · WebAssembly</small>
        <button type="button" id="lab-template">插入模板</button></div>
      <div class="lab-editor">
        <div class="lab-lines" aria-hidden="true"></div>
        <pre class="lab-highlight" aria-hidden="true"></pre>
        <textarea id="response" wrap="off" maxlength="16000" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" aria-label="C 代码编辑器" placeholder="输入 C 代码，或插入模板"></textarea>
      </div>
      <div class="lab-body">
        <p id="lab-help"></p>
        <div class="lab-input"><label for="lab-in">标准输入</label><select id="lab-example" aria-label="载入样例输入"></select></div>
        <textarea id="lab-in" rows="2" spellcheck="false" maxlength="16000" placeholder="无需输入时留空"></textarea>
        <div class="row"><button class="primary" id="lab-run">运行</button><button id="lab-check">检查全部样例</button>
          <button id="lab-stop" hidden>停止</button><small id="lab-key">Ctrl + Enter</small></div>
        <div id="lab-output" role="status"></div>
      </div></section>`;
  }

  function attach({extra,draft,test,locked,persist,engine,grade}){
    const box=$('response'), root=box.closest('.lab'), stdin=$('lab-in');
    const ink=root.querySelector('.lab-highlight'),lines=root.querySelector('.lab-lines');
    const run=$('lab-run'),check=$('lab-check'),stop=$('lab-stop'),out=$('lab-output');
    const picker=$('lab-example');
    let busy=false,passed=null;
    const frozen=test&&locked;
    if(!playgrounds.has(extra))playgrounds.set(extra,{text:extra.code});
    const workspace=test?draft:playgrounds.get(extra);
    box.value=workspace.text;
    box.readOnly=frozen;
    $('lab-template').hidden=frozen;
    $('lab-template').textContent=test?'插入模板':'恢复参考代码';
    $('lab-help').textContent=(!test?'阅读模式可试改参考代码，修改不会写入作答草稿。':frozen?'本轮已核对。可运行已交代码，重新作答后可编辑。':'代码仅保存在本浏览器。')+
      (extra.judge?'只写函数时自动附上测试主程序。':'请提交含 main 的完整程序。');
    picker.innerHTML='<option value="">自定义输入</option>'+extra.samples.map((_,i)=>`<option value="${i}">${extra.supplement?'补充样例':'样例'} ${i+1}</option>`).join('');
    picker.value=workspace.stdin==null?'0':workspace.sample??'';
    stdin.value=workspace.stdin??extra.samples[0][0];
    function scroll(){
      ink.scrollTop=box.scrollTop;
      ink.scrollLeft=box.scrollLeft;
      lines.scrollTop=box.scrollTop;
    }
    function buttons(){
      check.disabled=run.disabled=busy||!box.value.trim();
      stop.hidden=!busy;
    }
    function paint(){
      ink.innerHTML=highlight(box.value)+'\n ';
      lines.textContent=box.value.split('\n').map((_,i)=>i+1).join('\n')+'\n ';
      scroll();
      buttons();
    }
    function clear(){
      cancel?.();
      passed=null;
      out.replaceChildren();
    }
    function insert(text){
      box.setRangeText(text,box.selectionStart,box.selectionEnd,'end');
      box.dispatchEvent(new Event('input',{bubbles:true}));
      box.focus();
    }
    $('lab-template').onclick=()=>{
      if(box.value.trim()&&!confirm('替换编辑器中的代码？'))return;
      box.select();
      const prototype=extra.judge?.split('int main')[0].trim().split('#include <stdio.h>').pop().trim().replace(/;$/,'');
      insert(!test?extra.code:prototype?prototype+' {\n    // 在这里完成函数\n}\n':'#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n');
      box.scrollTop=0;
      const pos=box.value.indexOf('\n    ')+5;
      box.setSelectionRange(pos,pos);
    };
    box.onscroll=scroll;
    box.oninput=()=>{if(!test)workspace.text=box.value;clear();paint();};
    box.onkeydown=e=>{
      if(e.isComposing||e.key!=='Enter')return;
      if(e.ctrlKey||e.metaKey){e.preventDefault();run.click();return;}
      if(box.readOnly)return;
      const line=box.value.slice(0,box.selectionStart).split('\n').pop();
      const text='\n'+line.match(/^[ \t]*/)[0]+(line.trimEnd().endsWith('{')?'    ':'');
      if(box.value.length+text.length<=box.maxLength){e.preventDefault();insert(text);}
    };
    stdin.oninput=()=>{clear();picker.value='';workspace.stdin=stdin.value;workspace.sample=picker.value;if(test)persist();};
    picker.onchange=()=>{
      clear();
      stdin.value=picker.value===''?'':extra.samples[Number(picker.value)][0];
      workspace.stdin=stdin.value;workspace.sample=picker.value;if(test)persist();
      if(picker.value==='')stdin.focus();
    };
    function display({results,diagnostics},judge){
      const warnings=diagnostics?plain(diagnostics):'';
      if(!judge){
        const r=results[0];
        out.innerHTML=warnings+`<h3>标准输出 · 退出码 ${r.status}</h3>`+plain(r.stdout||'（无输出）')+(r.stderr?'<h3>标准错误</h3>'+plain(r.stderr):'');
        return;
      }
      const verdicts=results.map((r,i)=>engine(4,{expected:extra.samples[i][1],stdout:r.stdout,status:r.status}));
      const n=verdicts.filter(v=>v.passed).length;
      passed=n===results.length;
      out.innerHTML=warnings+`<h3>样例通过 ${n} / ${results.length}</h3>`+results.map((r,i)=>{
        const v=verdicts[i];
        const msg=r.status?'退出码 '+r.status:v.passed?'通过':'第 '+v.first_line+' 行不同';
        return `<details ${v.passed?'':'open'}><summary class="${v.passed?'ok':'fail'}">样例 ${i+1} · ${msg}</summary>
          输入${plain(extra.samples[i][0])}期望输出${plain(extra.samples[i][1])}实际输出${plain(r.stdout)}${r.stderr?plain(r.stderr):''}</details>`;
      }).join('')+'<p>仅检查公开样例，通过不会自动订正错题。保留空格、行序和对齐，允许最后少一个换行。仍需自行检查边界条件。</p>'+
        (!locked?'<button id="lab-record">'+(passed?'查看解析并自行评定':'记入错题并查看解析')+'</button>':'');
      if($('lab-record'))$('lab-record').onclick=()=>{if(passed!==null)grade(passed);};
    }

    async function start(judge){
      if(busy||!box.value.trim())return;
      passed=null;
      let source=box.value;
      if(extra.judge&&!/\bmain\s*\(/.test(source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,'')))source=extra.judge+'\n#line 1 "main.c"\n'+source;
      const inputs=judge?extra.samples.map(pair=>pair[0]):[stdin.value];
      const mark=phase=>{
        const name='clab:'+phase;
        performance.clearMarks(name);performance.mark(name);
      };
      mark('start');
      let worker,url,timer,active=true;
      function finish(message){
        mark('finished');
        active=false;
        clearTimeout(timer);
        worker?.terminate();
        if(url)URL.revokeObjectURL(url);
        cancel=null;
        busy=false;
        buttons();
        if(!message)return;
        out.innerHTML=plain(message);
        const match=message.match(/^main\.c\((\d+)\):/m);
        if(match&&!frozen){
          const row=Number(match[1]);
          const rows=box.value.split('\n');
          if(row<1||row>rows.length)return;
          const jump=document.createElement('button');
          jump.textContent='定位到第 '+row+' 行';
          jump.onclick=()=>{
            const offset=rows.slice(0,row-1).reduce((n,line)=>n+line.length+1,0);
            box.focus();
            box.setSelectionRange(offset,offset+rows[row-1].length);
            box.scrollTop=(row-1)*parseFloat(getComputedStyle(box).lineHeight)-box.clientHeight/2;
            scroll();
          };
          out.prepend(jump);
        }
      }
      cancel=()=>finish('已停止。');
      stop.onclick=cancel;
      busy=true;buttons();
      out.textContent='正在载入本地编译器…';
      timer=setTimeout(()=>finish('编译器载入超时，请重试。'),20000);
      try{
        const src=await loadCompiler();
        if(!active)return;
        clearTimeout(timer);
        url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));
        worker=new Worker(url);
        mark('compiler-ready');
        out.textContent='正在启动编译环境…';
        timer=setTimeout(()=>finish('编译超时，已停止。'),6000);
        worker.onerror=e=>{e.preventDefault();finish('运行环境启动失败，请检查浏览器对 Worker 和 WebAssembly 的支持。');};
        worker.onmessage=({data})=>{
          if(!active)return;
          if(data.phase==='ready'){
            mark('worker-ready');
            out.textContent='编译中…';
          }else if(data.phase){
            mark('running');
            clearTimeout(timer);
            out.textContent='运行中…';
            timer=setTimeout(()=>finish('运行超过 3 秒，已停止。请检查循环条件和输入结束判断。'),3000);
          }else{
            finish(data.error);
            if(data.results)display(data,judge);
          }
        };
        worker.postMessage({source,inputs});
      }catch(e){if(active)finish(e.message);}
    }
    run.onclick=()=>start(false);
    check.onclick=()=>start(true);
    paint();
  }
  return {attach,markup,walkthrough,stop:()=>cancel?.()};
})();
