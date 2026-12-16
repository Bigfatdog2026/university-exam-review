function createExamComposer(subject, chapterByTopic, performance) {
  const kinds = { choice: '选择题', fill: '填空题', written: '解答题', proof: '证明题' };
  const archived = subject.archiveExamPapers;
  const pool = [
    ...archived.flatMap(paper => {
      const index = subject.papersIndex.find(item => 'archive-' + item.id === paper.id);
      return paper.questions.map(question => {
        const original = index?.questions.find(item => item.label === question.label);
        return {
          ...question, id: paper.id + ':' + question.id, volume: paper.volume,
          originalRoute: original ? 'paper/' + index.id + '/' + original.id : 'paper/' + paper.id + '/' + question.id,
          title: ['卷 ' + (paper.volume ?? index?.id ?? paper.id), question.label, subject.archiveMethods[question.method]?.title].filter(Boolean).join(' · '),
        };
      });
    }),
    ...subject.customQuizBank.map(question => ({ ...question, origin: '自编题', points: 5 })),
  ];
  const byId = new Map(pool.map(item => [item.id, item]));
  const chapters = [...new Set(chapterByTopic.values())];
  const newFilters = source => ({ source, chapter: '', topic: '', kind: '', query: '', level: '', priority: '' });
  const manualFilters = newFilters('');
  const randomFilters = newFilters('');
  const customFilters = newFilters('custom');
  const selected = new Set();
  const batch = 25;
  let limit = batch;

  const searchable=new WeakMap();
  function indexedText(item){
    if(!searchable.has(item))searchable.set(item,normalize(item.title+' '+item.text+' '+(chapterByTopic.get(item.topic)?.title??'')));
    return searchable.get(item);
  }
  function matching(filters) {
    const words = filters.query.trim().split(/\s+/).map(normalize).filter(Boolean);
    const { done } = performance();
    return pool.filter(item => !item.legacy && (!filters.source || filters.source === (item.origin ? 'custom' : 'archive')) &&
      (!filters.chapter || chapterByTopic.get(item.topic)?.id === filters.chapter) &&
      (!filters.topic || item.topic === filters.topic) &&
      (!filters.level || !item.origin || String(item.level) === filters.level) &&
      (filters.priority !== 'unseen' || !done.has(item.id)) &&
      (!filters.kind || item.kind === filters.kind) &&
      words.every(word => indexedText(item).includes(word)));
  }

  function options(values, current) {
    return values.map(([id, label]) => `<option value="${safe(id)}"${id === current ? ' selected' : ''}>${safe(label)}</option>`).join('');
  }

  function choices() {
    return Object.entries(kinds).filter(([kind]) => pool.some(item => item.kind === kind));
  }

  function topics(chapter) {
    const ids = new Set(pool.filter(item => !item.legacy && (!chapter || chapterByTopic.get(item.topic)?.id === chapter))
      .map(item => item.topic));
    return [['','全部考点'], ...subject.notes.filter(note => ids.has(note.id)).map(note => [note.id, topicLabel(note.title)])];
  }

  function filtersFor(form) {
    return form.dataset.manual === 'true' ? manualFilters : form.dataset.custom === 'true' ? customFilters : randomFilters;
  }

  function view(manual, custom) {
    const filters = manual ? manualFilters : custom ? customFilters : randomFilters;
    const title = manual ? '自己组卷' : custom ? '自编题随机练' : '随机抽题';
    return heading(title, manual ? '勾选想练的题目，把它们组成一套试卷。' : '选择题源和章节，再填写每种题型要抽几道。',
      '<p class="breadcrumb"><a href="#quiz">随堂测验</a> / <a href="#quiz-exam">考试自测</a></p>') +
      `<form id="exam-compose" class="article" data-manual="${manual}" data-custom="${custom}">
        <h2>选题范围</h2><div class="quiz-settings compose-filters">
          <label>题源<select data-compose-filter="source">${options([['','全部题源'],['archive','历年真题'],['custom','自编题']], filters.source)}</select></label>
          <label>教材章节<select data-compose-filter="chapter">${options([['','全部章节'],...chapters.map(chapter => [chapter.id, chapter.title])], filters.chapter)}</select></label>
          <label>考点<select data-compose-filter="topic">${options(topics(filters.chapter), filters.topic)}</select></label>
          <label>自编题难度<select data-compose-filter="level"${filters.source==='archive'?' disabled':''}>${options([['','全部难度'],['1','L1'],['2','L2'],['3','L3']], filters.level)}</select></label>
          <label>做题记录<select data-compose-filter="priority">${options([['','全部题目'],['unseen','仅限未做题'],['missed','错题优先']], filters.priority)}</select></label>
          ${manual ? `<label>题型<select data-compose-filter="kind">${options([['','全部题型'],...choices()], filters.kind)}</select></label>
          <label>搜索题目<input type="search" data-compose-filter="query" value="${safe(filters.query)}" placeholder="题名、卷号或关键词"></label>` : ''}
        </div>
        ${manual ? '' :
          `<h2>各题型数量</h2><div class="quiz-settings compose-counts">${choices().map(([kind, label]) => `<label>${label}
            <input type="number" data-compose-count="${kind}" min="0" max="50" step="1" value="${(custom ? {choice:4,fill:2,written:2,proof:2} : {choice:8,fill:6,written:6})[kind] ?? 0}">
            <small data-compose-available="${kind}"></small></label>`).join('')}</div>`}
        <div class="actions compose-actions"><button type="submit" class="button primary">${manual ? '用所选题目开始作答' : '抽题并作答'}</button>
        ${manual ? '<button class="button" type="button" data-compose-clear>清空已选</button>' : ''}
        <span id="compose-status" role="status"></span></div>
        ${manual ? '<div id="compose-results" class="compose-results"></div><button class="button" type="button" data-compose-more>查看更多题目</button>' : ''}
      </form>`;
  }

  function update(form) {
    const manual = form.dataset.manual === 'true';
    const filters = filtersFor(form);
    const items = matching(filters);
    const { missed } = performance();
    if (!manual) {
      let total = 0;
      let shortage = '';
      for (const label of form.querySelectorAll('[data-compose-available]')) {
        const kind = label.dataset.composeAvailable;
        const count = items.filter(item => item.kind === kind).length;
        const input = form.querySelector(`[data-compose-count="${kind}"]`);
        const requested = Number(input.value);
        total += requested;
        label.textContent = `可选 ${count} 题`;
        if (!shortage && requested > count) shortage = `${kinds[kind]}可选 ${count} 题，请减少题数或放宽筛选。`;
        if (!input.validity.valid) shortage = '每种题型请输入 0–50 之间的整数。';
      }
      form.querySelector('#compose-status').textContent = shortage || (total < 1 || total > 50 ? '每套可选 1–50 题。' : `本卷共 ${total} 题`);
      form.querySelector('[type="submit"]').disabled = Boolean(shortage) || total < 1 || total > 50;
      return;
    }
    if (filters.priority === 'missed') items.sort((left, right) => Number(missed.has(right.id))-Number(missed.has(left.id)));
    form.querySelector('#compose-results').innerHTML = items.length ? items.slice(0, limit).map(item => `
      <div class="compose-result">
        <label><input type="checkbox" data-compose-pick="${safe(item.id)}"${selected.has(item.id) ? ' checked' : ''}>
        <span>${safe(item.title)}<small>${kinds[item.kind] ?? '解答题'} · ${safe(item.difficulty ?? item.origin ?? '历年真题')} · ${item.points} 分</small></span></label>
        <details class="compose-preview" data-preview="${safe(item.id)}"><summary>预览题面</summary>${subject.mathFiles?.[item.id]?'<div>正在加载…</div>':item.promptImage ? paperImage(item.promptImage, item.title) : item.prompt + (item.kind === 'choice' ? '<ul>' + item.options.map(option => '<li>' + option.html + '</li>').join('') + '</ul>' : '')}</details>
      </div>`).join('') :
      '<p>没有找到符合筛选条件的题目。</p>';
    form.querySelector('[data-compose-more]').hidden = limit >= items.length;
    updateSelection(form, items.length);
  }

  function updateSelection(form, count) {
    form.querySelector('[type="submit"]').disabled = !selected.size || selected.size > 50;
    form.querySelector('[data-compose-clear]').disabled = !selected.size;
    form.querySelector('#compose-status').textContent = selected.size > 50 ? '每套最多 50 道题，请减少已选题目。' : `已选 ${selected.size} 道 · 匹配 ${count} 道`;
  }

  function random(pool, count) {
    const result = [...pool];
    for (let index = 0; index < count; index++) {
      const swap = index + Math.floor(Math.random() * (result.length - index));
      [result[index], result[swap]] = [result[swap], result[index]];
    }
    return result.slice(0, count);
  }

  function bind(main, isActive, start) {
    main.addEventListener('toggle',async ({target})=>{
      const id=target.dataset.preview,file=subject.mathFiles?.[id];
      if(!isActive()||!target.open||!file||!target.matches('.compose-preview'))return;
      const body=target.querySelector('div');
      try{
        const item=(await reviewAsset(file)).find(q=>q.id===id);
        body.innerHTML=item.prompt+item.choicesHtml;
      }catch{body.textContent='载入失败，请收起后重试。';}
    },true);
    main.addEventListener('input', event => {
      if (!isActive()) return;
      const input = event.target;
      const form = input.closest('#exam-compose');
      if (!form) return;
      const { composeFilter, composePick } = input.dataset;
      if (input.hasAttribute('data-compose-count')) update(form);
      if (composeFilter) {
        const filters = filtersFor(form);
        filters[composeFilter] = input.value;
        if (composeFilter === 'chapter') {
          filters.topic = '';
          form.querySelector('[data-compose-filter="topic"]').innerHTML = options(topics(filters.chapter), '');
        }
        if (composeFilter === 'source') form.querySelector('[data-compose-filter="level"]').disabled = input.value === 'archive';
        limit = batch;
        update(form);
      }
      if (composePick) {
        if (input.checked) selected.add(composePick);
        else selected.delete(composePick);
        updateSelection(form, matching(manualFilters).length);
      }
    });
    main.addEventListener('click', event => {
      if (!isActive()) return;
      const control = event.target.closest('[data-compose-more], [data-compose-clear]');
      const form = control?.closest('#exam-compose');
      if (!form) return;
      if (control.hasAttribute('data-compose-more')) limit += batch;
      else selected.clear();
      update(form);
    });
    main.addEventListener('submit', event => {
      if (!isActive() || event.target.id !== 'exam-compose') return;
      event.preventDefault();
      const form = event.target;
      const status = form.querySelector('#compose-status');
      const manual = form.dataset.manual === 'true';
      let ids = [...selected];
      if (!manual) {
        const filters = filtersFor(form);
        const items = matching(filters);
        const { missed } = performance();
        ids = [];
        for (const input of form.querySelectorAll('[data-compose-count]')) {
          const kind = input.dataset.composeCount;
          const count = Math.max(0, Number(input.value));
          const candidates = items.filter(item => item.kind === kind);
          if (count > candidates.length) {
            status.textContent = `${kinds[kind]}只有 ${candidates.length} 道可抽，请减少题数或放宽筛选范围。`;
            return;
          }
          const shuffled = random(candidates, candidates.length);
          if (filters.priority === 'missed') shuffled.sort((left,right) => Number(missed.has(right.id))-Number(missed.has(left.id)));
          ids.push(...shuffled.slice(0,count).map(item => item.id));
        }
      }
      if (!ids.length || ids.length > 50) {
        status.textContent = '每套试卷可选 1 至 50 道题。';
        return;
      }
      if (start(ids, manual ? '自选试卷' : '随机组卷')) selected.clear();
    });
  }

  function open(manual, custom) {
    limit = batch;
    return view(manual, custom);
  }
  return { available: pool.some(item => !item.legacy), open, update, bind, select: ids => ids.map(id => byId.get(id)) };
}
