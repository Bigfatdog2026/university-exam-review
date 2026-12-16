'use strict';

const examKeys = {
  mistakes: 'c-review-notes.exam.mistakes.v1',
  favorites: 'c-review-notes.exam.favorites.v1',
  seen: 'c-review-notes.exam.seen.v1',
  session: 'c-review-notes.exam.session.v1'
};
const difficultyLabels = { basic: '基础', intermediate: '进阶', advanced: '挑战' };

function savedExamValue(key, fallback) {
  try { return JSON.parse(getPreference(key) ?? 'null') ?? fallback; }
  catch { return fallback; }
}

async function mountQuiz() {
  const root = select('exam-quiz');
  const bank = buildExamBank();
  const byId = new Map(bank.map(question => [question.id, question]));
  const knownSet = key => {
    const value = savedExamValue(key, []);
    return new Set(Array.isArray(value) ? value.filter(id => byId.has(id)) : []);
  };
  const mistakes = knownSet(examKeys.mistakes);
  const favorites = knownSet(examKeys.favorites);
  const seen = knownSet(examKeys.seen);
  const selected = new Set();
  const params = new URLSearchParams(location.search);
  let scope = reviewQuestionIdsByPattern.get(params.get('pattern')) ?? null;
  let view, eligible = [];
  const options = entries => entries.map(([id, title]) => `<option value="${htmlEscape(id)}">${htmlEscape(title)}</option>`).join('');
  const sources = options(examPaperSources.map(({id, title}) => [id, title]));
  const papers = options(examPaperSources.filter(({stage}) => stage !== 'practice').map(({id, title}) => [id, title]));
  const finals = examPaperSources.filter(({collectionLabel}) => collectionLabel);
  root.innerHTML = `
    <div id="exam-modes" class="exam-mode-grid">
      <section class="exam-mode-card">
        <h2>一键做整套卷</h2>
        <label>试卷 <select id="exam-paper">${papers}</select></label>
        <label>计时 <select id="exam-clock-mode">
          <option value="0">正计时</option><option value="30">倒计时 30 分钟</option>
          <option value="60">倒计时 60 分钟</option><option value="90">倒计时 90 分钟</option>
          <option value="custom">自定倒计时</option>
        </select></label>
        <label id="exam-clock-custom-label" hidden>分钟 <input type="number" id="exam-clock-custom" min="1" max="600" value="45"></label>
        <button type="button" id="exam-start-paper" class="button primary">开始整卷模拟</button>
        <small id="exam-paper-size"></small>
      </section>
      <section class="exam-mode-card">
        <h2>随机抽题</h2>
        <label>题量 <input id="exam-random-count" type="number" min="1" max="${bank.length}" value="10"></label>
        <label>优先顺序 <select id="exam-priority">
          <option value="none">随机</option><option value="mistakes">错题优先</option><option value="unseen">未做题优先</option>
        </select></label>
        <button type="button" id="exam-random" class="button primary">随机开刷</button>
        <a href="#exam-filters" id="exam-open-filters">调整抽题范围</a>
      </section>
    </div>
    <nav class="exam-actions exam-lists" aria-label="25–26 上期末卷">
      <strong>25–26 上期末卷</strong>
      ${finals.map(({id, collectionLabel}) => `<a class="button" href="exam.html?nav=links&source=${encodeURIComponent(id)}">${htmlEscape(collectionLabel)}</a>`).join('')}
    </nav>
    <div class="exam-actions exam-lists">
      <button type="button" class="button" data-list="all">全部题目</button>
      <button type="button" class="button" data-list="mistakes">机考错题本</button><a class="button" href="../learn.html#course=c&wrong=1">专项错题</a>
      <button type="button" class="button" data-list="favorites">收藏夹</button>
      <button type="button" class="button" id="exam-resume" hidden>继续上次作答</button>
    </div>
    <details class="exam-filter-panel" id="exam-filters">
      <summary>筛选题库与手动组卷</summary>
      <p id="exam-pattern-link" ${scope ? '' : 'hidden'}><a href="review.html?nav=links#${encodeURIComponent(params.get('pattern') ?? '')}">返回关联题型</a></p>
      <div class="exam-toolbar">
        <label>知识块 <select id="exam-topic"><option value="">全部</option>${options(examTopics)}</select></label>
        <label>题型 <select id="exam-type"><option value="">全部</option>${options(Object.entries(examQuestionTypes))}</select></label>
        <label>难度参考 <select id="exam-difficulty"><option value="">全部</option>${options(Object.entries(difficultyLabels))}</select></label>
        <label>范围 <select id="exam-stage"><option value="">全部</option><option value="midterm">期中</option><option value="final">期末</option><option value="practice">课程实训</option></select></label>
        <label>题目来源 <select id="exam-source"><option value="">全部</option>${sources}</select></label>
        <label>状态 <select id="exam-history"><option value="all">全部</option><option value="unseen">未做</option><option value="mistakes">错题</option><option value="favorites">收藏</option></select></label>
        <label>搜索 <input id="exam-search" type="search" placeholder="题名、题号或出处"></label>
        <label>组卷反馈 <select id="exam-mode"><option value="practice">逐题核对</option><option value="mock">整卷提交</option></select></label>
      </div>
      <div class="exam-actions">
        <button class="button" id="exam-start-filtered">做筛选结果</button>
        <button class="button" id="exam-start-selected">做已选题</button>
        <button class="button" id="exam-clear-selection">清空已选</button>
        <button class="button" id="exam-clear-pattern" ${scope ? '' : 'hidden'}>解除关联考点筛选</button>
      </div>
      <p id="exam-selection-status" class="progress-text" role="status"></p>
      <div id="exam-directory" class="exam-directory"></div>
    </details>
    <section id="exam-station" class="exam-station" hidden aria-labelledby="exam-work-heading">
      <div class="exam-station-header">
        <div><h2 id="exam-work-heading" tabindex="-1"></h2><p id="quiz-score" class="progress-text" role="status"></p></div>
        <div class="exam-actions"><time id="exam-timer" aria-label="计时"></time>
          <button type="button" class="button primary" id="exam-submit">交卷</button>
          <button type="button" class="button" id="exam-restart">重做</button></div>
      </div>
      <div id="exam-summary" role="region" aria-label="交卷报告" hidden></div>
      <details class="exam-nav-panel" open>
        <summary>题号导航</summary>
        <nav id="exam-numbers" aria-label="题号"></nav>
        <p class="exam-nav-key">○ 未做　◐ 已答　✓ 正确　× 错误　? 存疑　★ 收藏</p>
      </details>
      <div id="exam-attempt"></div>
      <div class="exam-station-footer">
        <button type="button" class="button" id="exam-prev">上一题</button>
        <span id="exam-position"></span>
        <button type="button" class="button" id="exam-next">下一题</button>
        <small>快捷键 Alt + ← / →</small>
      </div>
    </section>
    <p id="exam-notice" class="progress-text" role="status"></p>`;

  let initialized=false,request=0;
  async function ready(){
    if(initialized)return true;
    try{
      await ensureCore();
      if(!initialized)studyCore({op:'load',items:compiledCoreItems});
      initialized=true;
      return true;
    }catch{
      notice('考试组件载入失败，请重试。');
      return false;
    }
  }
  const activeForm = select('exam-attempt');
  const filterPanel = select('exam-filters');
  const history = select('exam-history');
  const notice = message => { select('exam-notice').textContent = message; };
  const updateSet = (key, values) => setPreference(key, JSON.stringify([...values]));
  const choiceQuestion = question => ['choice', 'judge'].includes(question.type);
  const objective = question => choiceQuestion(question) || (question.type === 'blank' && !question.manual);

  function currentPaper() {
    const source=select('exam-paper').value;
    return compiledCoreItems.filter(q=>source&&q.source===source&&!q.missing).map(q=>q.id);
  }

  function showPaperSize() {
    const selectedPaper = examPaperSources.find(({id}) => id === select('exam-paper').value);
    select('exam-paper-size').textContent = `${currentPaper().length} 道可作答${selectedPaper?.coverage ? ' · ' + selectedPaper.coverage : ''}`;
  }

  let matches=[],shown=0;
  filterPanel.addEventListener('toggle',()=>{if(filterPanel.open)filter();});
  async function filter() {
    const ticket=++request;
    if(!filterPanel.open)return;
    if(!initialized){
      select('exam-start-filtered').disabled=select('exam-random').disabled=true;
      if(!await ready()||ticket!==request)return;
    }
    const state = history.value;
    const limits = state === 'mistakes' ? [...mistakes] : state === 'favorites' ? [...favorites] :
      state === 'unseen' ? bank.filter(({id}) => !seen.has(id)).map(({id}) => id) : null;
    const ids = studyCore({op: 'filter', filter: {
      source: select('exam-source').value, stage: select('exam-stage').value, topic: select('exam-topic').value,
      kind: select('exam-type').value || null, difficulty: select('exam-difficulty').value || null,
      query: normalizeStudyText(select('exam-search').value),
      scope: scope && limits ? limits.filter(id => scope.includes(id)) : scope ?? limits
    }});
    eligible = ids.filter(id => !byId.get(id).sourceMissing);
    matches=ids;
    shown=0;
    select('exam-directory').replaceChildren();
    showMore();
    select('exam-start-filtered').disabled = select('exam-random').disabled = !eligible.length;
    selectionStatus();
    root.querySelectorAll('[data-list]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.list === state)));
  }
  function showMore(){
    const directory=select('exam-directory');
    directory.querySelector('button')?.remove();
    const page=matches.slice(shown,shown+40);
    shown+=page.length;
    directory.insertAdjacentHTML('beforeend',page.length ? page.map(id => {
      const q = byId.get(id);
      const label = q.title || q.prompt.split('\n')[0];
      return `<label class="exam-directory-row"><input type="checkbox" value="${htmlEscape(id)}" ${selected.has(id) ? 'checked' : ''} ${q.sourceMissing ? 'disabled' : ''}>
        <span><strong>${htmlEscape(label)}</strong><small>${examQuestionTypes[q.type]} · ${topicTitle(q.topic)} · ${difficultyLabels[q.difficulty]}${q.paper ? ' · ' + htmlEscape(q.paper.title + ' ' + q.location) : ''}${q.sourceMissing ? ' · ' + htmlEscape(q.missingReason ?? '缺题图') : ''}</small></span></label>`;
    }).join('') : '<p>当前范围无题。</p>');
    if(shown<matches.length){
      const more=document.createElement('button');
      more.type='button';more.className='button';
      more.textContent='加载更多（'+shown+' / '+matches.length+'）';
      more.onclick=showMore;
      directory.append(more);
    }
  }

  function selectionStatus() {
    const count=matches.length;
    select('exam-selection-status').textContent = `${count} 题符合条件 · 已选 ${selected.size} 题`;
    select('exam-start-selected').disabled = !selected.size;
  }

  // Apply edits to the timed Rust session immediately. Coalesce only the storage writes.
  let saveTimer;
  function saveSession(){
    clearTimeout(saveTimer);
    saveTimer=null;
    if(view)setPreference(examKeys.session,JSON.stringify(view.snapshot));
  }
  const flushSession=()=>{if(saveTimer)saveSession();};
  activeForm.addEventListener('focusout',flushSession);
  window.addEventListener('pagehide',flushSession);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)flushSession();});
  function keep(recordResults,defer=false) {
    if(defer&&!recordResults){
      clearTimeout(saveTimer);
      saveTimer=setTimeout(saveSession,180);
      return;
    }
    saveSession();
    if (!recordResults) return;
    for (const [id, correct] of Object.entries(view.results)) {
      if (correct) mistakes.delete(id);
      else mistakes.add(id);
      seen.add(id);
    }
    updateSet(examKeys.mistakes, mistakes);
    updateSet(examKeys.seen, seen);
    if (history.value === 'mistakes') filter();
  }

  async function begin(ids, mock, seconds = 0) {
    if(!initialized&&!await ready())return;
    if (!ids.length) return notice('当前范围内没有可作答的题目。');
    const current = view?.snapshot;
    if (current && current.finished === null &&
      [...Object.values(current.responses), ...Object.values(current.drafts)].some(value => value.trim()) &&
      !window.confirm('开始新一轮会覆盖这次未交卷的作答和草稿。继续吗？')) return;
    view = studyCore({op: 'start', ids, mock, seconds, now: Date.now()});
    keep(false);
    notice('');
    render(true);
  }

  function jump(index) {
    if (index < 0 || index >= view.snapshot.ids.length || index === view.snapshot.active) return;
    act({type: 'navigate', index});
    select('exam-work-heading').focus();
  }

  function act(action, redraw = true) {
    const wasFinished = view.snapshot.finished;
    view = studyCore({op: 'change', action, now: Date.now()});
    const justFinished = wasFinished === null && view.snapshot.finished !== null;
    keep(justFinished || ['check', 'self_grade'].includes(action.type),!redraw&&['answer','draft'].includes(action.type));
    if (redraw || justFinished) render(false);
    else refreshStatus();
  }

  function showTime() {
    const {started, deadline, finished} = view.snapshot;
    const now = finished ?? Date.now();
    const seconds = Math.max(0, deadline === null ? Math.floor((now - started) / 1000) : Math.ceil((deadline - now) / 1000));
    const time = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
    select('exam-timer').textContent = (deadline === null ? '用时 ' : '剩余 ') + time.map(piece => String(piece).padStart(2, '0')).join(':');
  }

  function refreshStatus() {
    const {ids, active, unsure, responses, finished} = view.snapshot;
    select('quiz-score').textContent = `已答 ${view.total.answered} / ${ids.length} · 机考错题本 ${mistakes.size}`;
    select('exam-position').textContent = `第 ${active + 1} / ${ids.length} 题`;
    select('exam-prev').disabled = active === 0;
    select('exam-next').disabled = active + 1 === ids.length;
    select('exam-submit').hidden = finished !== null;
    const navigation = select('exam-numbers');
    if (navigation.children.length !== ids.length) {
      navigation.innerHTML = ids.map((_, index) => `<button type="button" data-index="${index}"></button>`).join('');
    }
    ids.forEach((id, i) => {
      const state = id in view.results ? (view.results[id] ? ['正确', '✓', 'correct'] : ['错误', '×', 'wrong']) :
        responses[id]?.trim() ? ['已答', '◐', 'answered'] : ['未做', '○', 'empty'];
      const flag = unsure.includes(id);
      const button = navigation.children[i];
      const style = 'exam-number ' + state[2];
      const label = (i + 1) + ' ' + state[1] + (flag ? '?' : '') + (favorites.has(id) ? '★' : '');
      const aria = '第 ' + (i + 1) + ' 题，' + state[0] + (flag ? '，存疑' : '') + (favorites.has(id) ? '，已收藏' : '');
      if(button.className!==style)button.className=style;
      if(button.textContent!==label)button.textContent=label;
      if(button.getAttribute('aria-label')!==aria)button.setAttribute('aria-label',aria);
      if((i===active)!==button.hasAttribute('aria-current')){
        if(i===active)button.setAttribute('aria-current','step');
        else button.removeAttribute('aria-current');
      }
    });
    showTime();
  }

  function report() {
    const area = select('exam-summary');
    area.hidden = view.snapshot.finished === null;
    if (area.hidden) return;
    const ratio = ({points, graded_points}) => graded_points ? Math.round(100 * points / graded_points) + '%' : '待自评';
    const wrong = view.snapshot.ids.flatMap((id, index) => view.results[id] === false ?
      [`<button type="button" class="button" data-index="${index}">第 ${index + 1} 题</button>`] : []);
    const manual = view.snapshot.ids.filter(id => !objective(byId.get(id)));
    const pending = manual.filter(id => !(id in view.results));
    const first = view.snapshot.ids.indexOf(pending[0]);
    const {graded, total, correct, points, graded_points} = view.total;
    const score = !graded ? '尚未自评' :
      (pending.length === manual.length ? '自动判分' : '已评题得分') + ` ${points} / ${graded_points}`;
    area.innerHTML = `<h3>交卷报告</h3>
      <p role="status"><strong>${score}</strong> · ${pending.length} 题待自评</p>
      <p>已评 ${graded} / ${total} 题 · 正确 ${correct} 题。仅统计已评题的参考权重，缺题不计入，分母不代表原卷满分。</p>
      ${first<0?'':`<button type="button" class="button" data-action="pending">从首道待自评题开始（第 ${first+1} 题）</button>`}
      <table><caption>分题型得分率（按已评题计）</caption><thead><tr><th scope="col">题型</th><th scope="col">已评 / 总题数</th><th scope="col">得分率</th></tr></thead>
      <tbody>${Object.entries(view.by_type).map(([type, count]) => `<tr><th scope="row">${examQuestionTypes[type]}</th><td>${count.graded} / ${count.total}</td><td>${ratio(count)}</td></tr>`).join('')}</tbody></table>
      <p>${wrong.length ? '本轮错题 ' + wrong.length + ' 道' : graded ? '本轮已评题暂无错题' : '先对照参考解法，再逐题自评。'}</p>
      <div class="exam-actions">${wrong.join('')} <button type="button" class="button" data-list="mistakes">进入错题本</button></div>`;
  }

  function render(focus) {
    const {ids, active, responses, drafts, checked, unsure, mock, finished} = view.snapshot;
    const q = byId.get(ids[active]);
    const response = responses[q.id] ?? '';
    const graded = view.results[q.id];
    const showAnswer = finished !== null || (!mock && checked.includes(q.id));
    const lock = finished !== null ? ' disabled' : '';
    const code = ['function', 'design', 'coding', 'code-blank'].includes(q.type);
    const answer = choiceQuestion(q) ? q.choices.map((option, index) =>
      `<label class="exam-option"><input type="radio" name="response" data-response value="${index}" ${response === String(index) ? 'checked' : ''}${lock}> <span>${htmlEscape(option)}</span></label>`).join('') :
      q.type === 'blank' && !q.manual ? `<label>答案 <input class="exam-input" data-response value="${htmlEscape(response)}"${lock}></label>` :
      `<label>${code ? '代码作答（C11）' : '文字作答'}<textarea data-response class="${code ? 'exam-code-editor' : ''}" rows="${code ? 15 : 8}" spellcheck="false"${lock}>${response ? '\n' + htmlEscape(response) : ''}</textarea></label>`;
    const destination = examNoteLinks[q.noteAnchor ?? (q.paperQuestion ? '2026-exam-index' : examKnowledgeAnchors[q.topic])];
    const reference = q.exercise ? codingExerciseMarkup(q.exercise) : `<p class="exam-solution-text">${htmlEscape(q.reason ?? '')}</p>
      ${q.diagram ? tree(q.diagram) : ''}${q.referenceCode ? codeBlock(q.referenceCode) : ''}`;
    const origin = q.paperQuestion ? `<a href="paper-2026-midterm.html?nav=links#q-${q.location}">查看卷中原题</a>` :
      q.paper ? (q.paper.url ? `<a href="${htmlEscape(q.paper.url)}">${htmlEscape(q.paper.title)}</a>` : htmlEscape(q.paper.title)) :
      q.source ? examReferences(q.source) : '';
    select('exam-station').hidden = false;
    select('exam-resume').hidden = true;
    select('exam-work-heading').textContent = mock ? '整卷模拟' : '做题工作区';
    activeForm.innerHTML = `<div class="exam-split" data-question="${htmlEscape(q.id)}">
      <button type="button" class="button exam-toggle-statement" aria-controls="exam-statement" aria-expanded="true" data-action="statement">收起题干</button>
      <section class="exam-statement" id="exam-statement" aria-label="题干">
        <p class="exam-type">${examQuestionTypes[q.type]} · ${topicTitle(q.topic)} · ${difficultyLabels[q.difficulty]}${q.points ? ` · ${q.points} 分` : ''}</p>
        <h3>${q.location ? htmlEscape(q.location) + ' · ' : ''}${htmlEscape(q.title ?? '题目')}</h3>
        <p class="exam-prompt">${htmlEscape(q.prompt)}</p>
        ${q.figure ? `<figure><img src="${htmlEscape(q.figure.src)}" alt="${htmlEscape(q.figure.alt)}" style="max-width:100%;height:auto"></figure>` : ''}
        ${q.paperQuestion ? examPaperPrompt(q.paperQuestion) : ''}
        ${q.exercise?.signature ? codeBlock(q.exercise.signature) : ''}
        ${origin ? '<p class="exam-reference">' + (q.provenance ? htmlEscape(q.provenance) + ' · ' : '') + origin + '</p>' : ''}
        ${q.paper?.collectionLabel ? '<p class="exam-reference">题意据 BYR Docs 维基真题整理 · <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a></p>' : ''}
        <a href="index.html?nav=links${destination}">查看关联考点</a>
        ${showAnswer ? `<details class="exam-explanation" open>
          <summary>详细解析${graded === undefined ? '' : graded ? ' · 正确' : ' · 错误'}</summary>
          ${objective(q) ? `<p>参考答案 ${htmlEscape(q.type === 'blank' ? q.choices[0] : q.choices[q.correct])}</p>` : ''}
          ${reference}</details>` : ''}
      </section>
      <section class="exam-answer-area" aria-label="作答区">
        <div class="exam-actions">
          <button type="button" class="button" data-action="favorite" aria-pressed="${favorites.has(q.id)}">${favorites.has(q.id) ? '已收藏' : '收藏'}</button>
          <button type="button" class="button" data-action="unsure" aria-pressed="${unsure.includes(q.id)}">${unsure.includes(q.id) ? '取消存疑' : '标记存疑'}</button>
        </div>
        <fieldset><legend>作答</legend>${answer}</fieldset>
        <details class="exam-draft" ${drafts[q.id] ? 'open' : ''}><summary>草稿</summary><textarea aria-label="本题草稿" data-draft rows="5"${lock}>${drafts[q.id] ? '\n' + htmlEscape(drafts[q.id]) : ''}</textarea></details>
        ${!mock && finished === null ? `<button type="button" class="button primary" data-action="check">${objective(q) ? '核对本题' : '查看参考解法'}</button>` : ''}
        ${showAnswer && !objective(q) ? `<div class="exam-self-grade"><p>对照解法后自行评定</p><div class="exam-actions">
          <button type="button" class="button" data-action="self-correct" aria-pressed="${graded === true}">我答对了</button>
          <button type="button" class="button" data-action="self-wrong" aria-pressed="${graded === false}">加入错题</button></div></div>` : ''}
      </section>
    </div>`;
    refreshStatus();
    report();
    if (focus) select('exam-work-heading').focus();
  }

  root.querySelectorAll('#exam-filters select').forEach(control => control.addEventListener('change', filter));
  select('exam-search').addEventListener('input',e=>{if(!e.isComposing)filter();});
  select('exam-search').addEventListener('compositionend',filter);
  function syncSelectedPaper() {
    const value = select('exam-source').value;
    const paper = select('exam-paper');
    if ([...paper.options].some(option => option.value === value)) paper.value = value;
    showPaperSize();
  }
  select('exam-source').addEventListener('change', syncSelectedPaper);
  select('exam-open-filters').addEventListener('click', () => { filterPanel.open = true; });
  select('exam-directory').addEventListener('change', event => {
    const {value, checked} = event.target;
    if (checked) selected.add(value);
    else selected.delete(value);
    selectionStatus();
  });
  select('exam-clock-mode').addEventListener('change', event => {
    select('exam-clock-custom-label').hidden = event.target.value !== 'custom';
  });
  select('exam-paper').addEventListener('change', showPaperSize);
  select('exam-start-paper').addEventListener('click', () => {
    const value = select('exam-clock-mode').value;
    const minutes = value === 'custom' ?
      Math.max(1, Math.min(600, Math.floor(Number(select('exam-clock-custom').value) || 1))) : Number(value);
    begin(currentPaper(), true, minutes * 60);
  });
  select('exam-start-filtered').addEventListener('click', () => begin(eligible, select('exam-mode').value === 'mock'));
  select('exam-start-selected').addEventListener('click', () => begin(bank.filter(q => selected.has(q.id)).map(q => q.id), select('exam-mode').value === 'mock'));
  select('exam-clear-selection').addEventListener('click', () => { selected.clear(); filter(); });
  select('exam-clear-pattern').addEventListener('click', event => {
    scope = null;
    event.target.hidden = true;
    select('exam-pattern-link').hidden = true;
    params.delete('pattern');
    params.delete('question');
    const query = params.toString();
    try { window.history.replaceState(null, '', location.pathname + (query ? '?' + query : '') + location.hash); }
    catch { /* The active filter still works when file URL history cannot be changed. */ }
    filter();
  });
  select('exam-random').addEventListener('click', () => {
    const priority = select('exam-priority').value;
    const ids = priority === 'mistakes' ? [...mistakes] : priority === 'unseen' ? eligible.filter(id => !seen.has(id)) : [];
    const count = Math.max(1, Math.min(bank.length, Math.floor(Number(select('exam-random-count').value) || 10)));
    begin(studyCore({op: 'draw', candidates: eligible, priority: ids, count, seed: Math.floor(Math.random() * 0x100000000)}), false);
  });
  select('exam-resume').addEventListener('click', () => render(true));
  select('exam-prev').addEventListener('click', () => jump(view.snapshot.active - 1));
  select('exam-next').addEventListener('click', () => jump(view.snapshot.active + 1));
  select('exam-submit').addEventListener('click', () => {
    act({type: 'submit'});
    select('exam-summary').scrollIntoView({block: 'nearest'});
  });
  select('exam-restart').addEventListener('click', () => {
    const snapshot = view.snapshot;
    begin(snapshot.ids, snapshot.mock, snapshot.deadline === null ? 0 : (snapshot.deadline - snapshot.started) / 1000);
  });
  activeForm.addEventListener('input', event => {
    const {target} = event;
    if (target.matches('[data-draft]')) act({type: 'draft', value: target.value}, false);
    if (target.matches('[data-response]')) {
      const id = view.snapshot.ids[view.snapshot.active];
      const q = byId.get(id);
      if (target.value.trim()&&!seen.has(id)) { seen.add(id); updateSet(examKeys.seen, seen); }
      activeForm.querySelector('.exam-explanation')?.remove();
      activeForm.querySelector('.exam-self-grade')?.remove();
      act({type: 'answer', value: target.value, normalized: q.type === 'blank' ? normalizeStudyText(target.value.replace(/[ \t]+/g, '')) : target.value}, false);
    }
  });
  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.list) {
      history.value = button.dataset.list;
      filterPanel.open = true;
      filter();
      filterPanel.scrollIntoView({block: 'nearest'});
      return;
    }
    if (!view) return;
    if (button.dataset.index !== undefined) return jump(Number(button.dataset.index));
    const id = view.snapshot.ids[view.snapshot.active];
    switch (button.dataset.action) {
      case 'statement': {
        const expanded = button.getAttribute('aria-expanded') === 'true';
        activeForm.querySelector('.exam-split').classList.toggle('exam-statement-collapsed', expanded);
        button.setAttribute('aria-expanded', String(!expanded));
        button.textContent = expanded ? '展开题干' : '收起题干';
        break;
      }
      case 'favorite':
        if (!favorites.delete(id)) favorites.add(id);
        updateSet(examKeys.favorites, favorites);
        button.textContent = favorites.has(id) ? '已收藏' : '收藏';
        button.setAttribute('aria-pressed', String(favorites.has(id)));
        refreshStatus();
        if (history.value === 'favorites') filter();
        break;
      case 'unsure':
        act({type: 'unsure'}, false);
        button.textContent = view.snapshot.unsure.includes(id) ? '取消存疑' : '标记存疑';
        button.setAttribute('aria-pressed', String(view.snapshot.unsure.includes(id)));
        break;
      case 'check':
        if (objective(byId.get(id)) && !view.snapshot.responses[id]?.trim()) return notice('请先作答。');
        notice('');
        act({type: 'check'});
        activeForm.querySelector('.exam-explanation summary')?.focus();
        break;
      case 'pending': {
        const index = view.snapshot.ids.findIndex(key => !objective(byId.get(key)) && !(key in view.results));
        if (index < 0) return;
        jump(index);
        activeForm.querySelector('[data-action="self-correct"]')?.focus();
        break;
      }
      case 'self-correct':
        if (!view.snapshot.responses[id]?.trim() && !confirm('网页作答为空。你已在纸上作答并核对正确吗？')) return;
        act({type: 'self_grade', correct: true}); break;
      case 'self-wrong': act({type: 'self_grade', correct: false}); break;
    }
  });
  document.addEventListener('keydown', event => {
    if (!view || select('exam-station').hidden || !event.altKey || event.ctrlKey || event.metaKey ||
      event.target.closest('input, textarea, select, [contenteditable]') || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    jump(view.snapshot.active + (event.key === 'ArrowLeft' ? -1 : 1));
  });
  setInterval(() => {
    if (!view || view.snapshot.finished !== null) return;
    if (view.snapshot.deadline !== null && Date.now() >= view.snapshot.deadline) {
      if (select('exam-station').hidden) {
        view = studyCore({op:'change', action:{type:'tick'}, now:Date.now()});
        keep(true);
        select('exam-resume').textContent = '查看上次交卷报告';
      } else act({type: 'tick'});
      notice('倒计时结束，已自动交卷。');
    } else if (!select('exam-station').hidden) showTime();
  }, 500);

  for (const key of ['topic', 'type', 'source', 'stage']) {
    const field = select('exam-' + key);
    const value = params.get(key);
    if ([...field.options].some(option => option.value === value)) field.value = value;
  }
  syncSelectedPaper();
  if (['mistakes', 'favorites'].includes(params.get('view'))) history.value = params.get('view');
  filterPanel.open = Boolean(scope || location.hash === '#exam-filters' || ([...params.keys()].some(k=>k!=='nav') && !params.has('question')));
  filter();
  mountSampleChecks(activeForm);

  const snapshot = savedExamValue(examKeys.session, null);
  if (snapshot) {
    if(!await ready())return;
    try {
      view = studyCore({op: 'restore', snapshot, now: Date.now()});
      keep(snapshot.finished === null && view.snapshot.finished !== null);
      select('exam-resume').hidden = false;
      if (view.snapshot.finished !== null) select('exam-resume').textContent = '查看上次交卷报告';
      if (!params.size && !location.hash) render(false);
    } catch { notice('上一次作答无法恢复。'); }
  }
  const requested = params.get('question');
  if (requested && byId.has(requested) && (!scope || scope.includes(requested))) {
    if (view?.snapshot.ids.length === 1 && view.snapshot.ids[0] === requested) render(true);
    else begin([requested], false);
  }
}
