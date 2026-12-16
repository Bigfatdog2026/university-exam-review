function archiveAnswerPages(paper, label) {
  const pages = [];
  for (let number = paper.answer; number <= paper.last; number++) {
    const image = globalThis.paperAnswerPages?.[number];
    if (image) {
      pages.push(`<p class="muted">《大邮数学集》v1.5.0 · PDF 第 ${number} 页</p>
        ${paperImage(image, '原卷参考答案 · 第 ' + number + ' 页')}`);
    }
  }
  return `<details><summary>${label}</summary>
    ${pages.join('') || '<p>本卷暂未收录参考答案。</p>'}
  </details>`;
}

function createExamPapers(subject) {
  const suites = new Set(subject.paperSuites);
  const inlinePapers = subject.archiveExamPapers.filter(paper => paper.volume);
  const papers = [...suites, ...inlinePapers, ...subject.papersIndex];
  const inlineQuestions = inlinePapers.flatMap(paper => paper.questions.map(question => {
    const method = subject.archiveMethods[question.method];
    const title = `卷 ${paper.volume} · ${question.label} · ${method.title}`;
    return { id: 'paper/' + paper.id + '/' + question.id, topic: question.topic, kind: question.kind,
      title, text: title + ' ' + paper.title };
  }));
  const noteTitles = new Map(subject.notes.map(note => [note.id, note.title]));
  const practicePapers = [...subject.archiveExamPapers, ...subject.indexedExamPapers];
  const archived = new Map(practicePapers.map(paper => [paper.id,paper]));
  const archiveByLabel = new Map(practicePapers.flatMap(paper =>
    paper.questions.map(question => [paper.id + '/' + question.label, question])));
  const catalog = [...inlineQuestions, ...[...suites, ...subject.papersIndex].flatMap(paper =>
    paper.questions.map(question => {
      const id = 'paper/' + paper.id + '/' + question.id;
      const title = suites.has(paper) ? paper.title + ' · 第 ' + question.id + ' 题' :
        '卷 ' + paper.id + ' · ' + question.label + ' · ' + paper.course + '（' + paper.year + '）';
      const topic = noteTitles.get(question.topic) ?? question.topic ?? '';
      return { id,title,topic:question.topic,kind:question.kind,text:[title,topic,paper.title].join(' ') };
    }))];
  const official = 'https://github.com/ArtveFlinaInBupt/bump-archive/releases/tag/v1.5.0';
  const original = 'https://github.com/ArtveFlinaInBupt/bump-archive/releases/download/v1.5.0/bump-1.5.0.pdf';
  const courses = [...new Set(papers.map(paper => paper.course))];
  const filters = { course: '', year: '', kind: '', query: '' };
  let pdf = '';
  let pdfName = '';
  let localFile;
  let documentTask;
  let drawTask;
  let pageNumber = 0;
  let renderVersion = 0;

  function options(values, active) {
    return values.map(([value, label]) => `<option value="${safe(value)}"${value === active ? ' selected' : ''}>${safe(label)}</option>`).join('');
  }

  function matching() {
    const query = normalize(filters.query);
    return papers.filter(paper => (
      (!filters.course || paper.course === filters.course) &&
      (!filters.year || String(paper.year) === filters.year) &&
      (!filters.kind || paper.term + paper.exam === filters.kind) &&
      (!query || normalize(`${paper.title} ${paper.course}`).includes(query) || /^(?:卷)?\d+$/.test(query) && (paper.volume ?? paper.id) === query.replace(/^卷/, ''))
    ));
  }

  function practiceRoute(paper) {
    const id = suites.has(paper) || paper.volume ? paper.id : 'archive-' + paper.id;
    return suites.has(paper) || archived.has(id) ? 'quiz-exam/' + id : '';
  }

  function renderList() {
    const results = matching();
    const target = document.querySelector('#paper-results');
    if (!target) return;
    target.innerHTML = `<p class="muted">${results.length} 套试卷</p>` + (results.map(paper => {
      const id = 'paper/' + paper.id;
      const meta = (suites.has(paper) ? '' : `卷 ${paper.volume ?? paper.id} · `) + `${paper.questions.length} 题`;
      const start = practiceRoute(paper);
      return `<div class="row paper-list-item">
        <a class="paper-list-title" href="${hrefFor(id)}"><strong>${safe(paper.title)}</strong><span class="row-meta">${meta}</span></a>
        ${start ? `<a class="button paper-list-start" href="${hrefFor(start)}" aria-label="开始作答 · ${safe(paper.title)}">开始作答</a>` : ''}
      </div>`;
    }).join('') || '<p>没有找到符合条件的试卷。试试其他年份或关键词。</p>');
  }

  function list() {
    const kinds = [...new Set(papers.map(p => p.term + p.exam))];
    const years = [...new Set(papers.map(p => p.year))].sort((a, b) => b - a);
    const last = state.lastPaper;
    return heading('历年真题', `${papers.length} 套 · 按原卷题号练习`, '<p class="breadcrumb"><a href="#examples">例题库</a></p>') +
      `<section class="article paper-controls">
        ${inlinePapers.length ? '<p>可直接查看完整原题截图、解题提示和参考答案。</p>' : ''}
        <div class="actions">${last ? button(last, '继续上次真题', 'primary') : ''}
          ${subject.archive ? `
          <a class="button" href="${official}" target="_blank" rel="noopener">官方原 PDF</a>
          <button class="button paper-file-trigger" type="button" data-paper-open>打开本地 PDF</button>
          <span class="muted" data-paper-file-label>${safe(pdfName || '适配《大邮数学集》v1.5.0')}</span>` : ''}
        </div>
        <div class="paper-filters">
          <label>课程<select data-paper-filter="course">${options([['','全部课程'], ...courses.map(name => [name,name])], filters.course)}</select></label>
          <label>学年<select data-paper-filter="year">${options([['','全部学年'], ...years.map(year => [String(year), `${year}–${year + 1}`])], filters.year)}</select></label>
          <label>考试<select data-paper-filter="kind">${options([['','全部考试'], ...kinds.map(kind => [kind,kind])], filters.kind)}</select></label>
        </div>
        <input type="search" data-paper-filter="query" aria-label="搜索真题试卷" placeholder="搜索学年、课名或卷号" value="${safe(filters.query)}">
      </section><div id="paper-results" class="section row-list" aria-live="polite"></div>`;
  }

  function sourceLink(page, label, kind = '') {
    if (!pdf) return `<a class="button ${kind}" href="${original}#page=${page}" target="_blank" rel="noopener">${label}</a>`;
    if (location.protocol === 'file:') {
      return `<a class="button ${kind}" href="${pdf}#page=${page}" target="_blank" rel="noopener">${label}</a>`;
    }
    return `<button class="button ${kind}" type="button" data-paper-page="${page}">${label}</button>`;
  }

  function viewSuite(paper, route) {
    const root = 'paper/' + paper.id;
    state.lastPaper = route;
    persist();
    let offset = 0;
    const groups = paper.groups.map(([title, count, score]) => {
      const questions = paper.questions.slice(offset, offset + count);
      offset += count;
      return { title, score, questions };
    });
    const total = groups.reduce((sum, group) => sum + group.score, 0);
    return heading(paper.title, `${paper.questions.length} 题 · 共 ${total} 分`, '<p class="breadcrumb"><a href="#papers">历年真题</a></p>') +
      `<div class="actions">${button('quiz-exam/' + paper.id, '按整卷做题', 'primary')}</div>` +
      `<nav class="paper-suite-nav" aria-label="本卷题号">${paper.questions.map(question =>
        button(root + '/' + question.id, question.id, route === root + '/' + question.id ? 'primary' : '')).join('')}</nav>` +
      groups.map(({ title, score, questions }) =>
        `<section class="section paper-suite"><h2>${safe(title)}（${score} 分）</h2>${questions.map(question =>
          `<article class="article paper-suite-question" id="suite-question-${question.id}">
            <h3>第 ${question.id} 题</h3>
            <p class="muted">${safe(question.source)}</p>
            ${question.prompt}
            <details><summary>查看答案与解析</summary>
              <h4>答案</h4>${question.answer}
              <h4>${safe(question.topic)}</h4>${question.explanation}
            </details>
          </article>`).join('')}</section>`).join('');
  }

  function view(route) {
    if (route === 'papers') return list();
    const [, paperId, questionId] = route.split('/');
    const paper = papers.find(item => item.id === paperId);
    if (!paper) return list();
    if (suites.has(paper)) return viewSuite(paper, route);
    const back = '<p class="breadcrumb"><a href="#papers">历年真题</a></p>';
    const root = 'paper/' + paper.id;
    const exam = practiceRoute(paper);
    const practice = exam ? button(exam, '按整卷做题', 'primary') : '';
    if (!questionId) {
      if (paper.volume) return heading(paper.title, `卷 ${paper.volume} · PDF 第 ${paper.first}–${paper.last} 页 · ${paper.questions.length} 题`, back) +
        `<div class="actions">${practice} <a class="button" href="${original}#page=${paper.first}">官方原卷 PDF</a></div>
        ${paper.volume === '112' ? '<p class="muted">原集将两份残卷合编，附加题为其中题号重叠的部分。</p>' : ''}
        <section class="article section">${archiveAnswerPages(paper, '查看本卷参考答案')}</section>
        <section class="section row-list">${paper.questions.map(question => row(inlineQuestions.find(item => item.id === root + '/' + question.id), '第 ' + question.page + ' 页')).join('')}</section>`;
      return heading(paper.title, `卷 ${paper.id} · PDF 第 ${paper.first}–${paper.last} 页 · ${paper.questions.length} 题`, back) +
        `<div class="actions">${practice}${sourceLink(paper.first, '查看整卷 PDF')}</div>
         <section class="article section">${archiveAnswerPages(paper, '查看本卷参考答案')}</section>
         <section class="section row-list">${paper.questions.map(question => {
           const id = root + '/' + question.id;
           const status = state.done.includes(id) ? '已完成' : state.saved.includes(id) ? '待复习' : '第 ' + question.page + ' 页';
           return row({id, title: question.label}, status);
         }).join('')}</section>`;
    }

    const index = paper.questions.findIndex(item => item.id === questionId);
    if (index < 0) return view(root);
    const question = paper.questions[index];
    const method = subject.archiveMethods[question.method];
    const solution = subject.archiveSolutions[(paper.volume ?? paper.id) + '/' + (question.key ?? question.id)];
    const archive = archiveByLabel.get('archive-' + paper.id + '/' + question.label);
    const promptImage = question.promptImage ?? archive?.promptImage ?? question.preview;
    const answerImage = question.answerImage ?? archive?.answerImage;
    const answer = solution || answerImage ?
      `<details><summary>${solution ? '查看答案与分步解析' : '查看本题参考答案'}</summary>
        ${solution ?? ''}
        ${answerImage ? paperImage(answerImage, question.label + '参考答案') : ''}
      </details>` : archiveAnswerPages(paper, '查看本卷参考答案');
    state.lastPaper = route;
    persist();
    const progress = `<span class="row-meta">${index + 1} / ${paper.questions.length}</span>`;
    return heading(method ? question.label + ' · ' + method.title : question.label, `卷 ${paper.volume ?? paper.id} · ${paper.title}`, `<p class="breadcrumb"><a href="#papers">历年真题</a> / <a href="#${root}">本卷目录</a></p>`) +
      `<article class="article">
        ${promptImage ? `<p class="muted">${safe(question.source ?? archive?.source ?? '原题 · PDF 第 ' + question.page + ' 页')}</p>
          ${paperImage(promptImage, question.label + '原题')}` :
          `<p>本题见原卷第 ${question.page} 页。</p>${sourceLink(question.page, '查看原卷题面', 'primary')}`}
        ${method ? `<details><summary>查看破题提示</summary>${method.steps}<blockquote>${method.pitfall}</blockquote></details>` : ''}
        ${answer}
        <div class="actions">${noteTitles.has(question.topic) ? button(question.topic, '回看考点笔记') : ''}${practice}</div>
      </article>
      <div class="actions article-actions paper-actions">
        <div class="actions">${['saved','done'].map(key => {
          const selected = state[key].includes(route);
          const label = key === 'saved' ? selected ? '已加入待复习' : '加入待复习' : selected ? '已完成' : '标记完成';
          return `<button type="button" class="button" data-toggle="${key}" aria-pressed="${selected}">${label}</button>`;
        }).join('')}</div>
        <nav class="actions" aria-label="本卷题目导航">${index > 0 ? button(root + '/' + paper.questions[index - 1].id, '上一题') : ''}
          ${progress}${index + 1 < paper.questions.length ? button(root + '/' + paper.questions[index + 1].id, '下一题', 'primary') : button(root, '回到试卷目录', 'primary')}
        </nav>
      </div>`;
  }

  function bind(main, isActive) {
    const input = document.querySelector('#paper-file');
    const dialog = document.querySelector('#paper-reader');
    const status = document.querySelector('#paper-reader-status');
    const nativeLink = document.querySelector('#paper-native-link');
    const canvas = document.querySelector('#paper-canvas');
    const zoom = document.querySelector('#paper-zoom');
    let pendingPage = 0;
    let enlarged = false;

    async function showPage(number) {
      const version = ++renderVersion;
      const previousDraw = drawTask;
      previousDraw?.cancel();
      pageNumber = Math.max(1, Math.min(639, number));
      document.querySelector('#paper-page').textContent = `第 ${pageNumber} / 639 页`;
      for (const step of dialog.querySelectorAll('[data-page-step]')) {
        step.disabled = Number(step.dataset.pageStep) < 0 ? pageNumber === 1 : pageNumber === 639;
      }
      nativeLink.href = `${pdf}#page=${pageNumber}`;
      status.textContent = '正在打开页面…';
      canvas.hidden = true;
      if (!dialog.open) dialog.showModal();
      try {
        await previousDraw?.promise.catch(() => {});
        documentTask ??= (async () => {
          const file = localFile;
          const pdfjs = await import('./pdf/pdf.min.mjs');
          pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf/pdf.worker.min.mjs', document.baseURI).href;
          return pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false, enableXfa: false });
        })();
        const documentHandle = await (await documentTask).promise;
        if (documentHandle.numPages !== 639) throw new Error('页数不符');
        const page = await documentHandle.getPage(pageNumber);
        if (version !== renderVersion) return;
        const width = canvas.parentElement.clientWidth * (enlarged ? 1.6 : 1);
        const scale = width / page.getViewport({scale: 1}).width;
        const viewport = page.getViewport({ scale: scale * Math.min(devicePixelRatio || 1, 2) });
        canvas.style.width = `${width}px`;
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        drawTask = page.render({ canvas, viewport });
        await drawTask.promise;
        if (version !== renderVersion) return;
        status.textContent = '';
        canvas.hidden = false;
        canvas.parentElement.scrollTop = 0;
      } catch {
        if (version === renderVersion) status.textContent = '当前页面无法预览这份 PDF。请确认文件为《大邮数学集》v1.5.0，也可以在新标签页打开原卷。';
      }
    }

    dialog.addEventListener('click', event => {
      if (!isActive()) return;
      const button = event.target.closest('[data-page-step]');
      if (button) showPage(pageNumber + Number(button.dataset.pageStep));
    });
    zoom.addEventListener('click', () => {
      if (!isActive()) return;
      enlarged = !enlarged;
      zoom.textContent = enlarged ? '适应宽度' : '放大';
      zoom.setAttribute('aria-pressed', String(enlarged));
      showPage(pageNumber);
    });
    document.querySelector('#paper-reader-close').addEventListener('click', () => { if (isActive()) dialog.close(); });
    dialog.addEventListener('close', () => { renderVersion++; drawTask?.cancel(); });
    input.addEventListener('change', () => {
      if (!isActive()) return;
      const file = input.files[0];
      if (!file) return;
      if (pdf) URL.revokeObjectURL(pdf);
      documentTask?.then(task => task.destroy()).catch(() => {});
      documentTask = undefined;
      localFile = file;
      pdf = URL.createObjectURL(file);
      pdfName = file.name;
      input.value = '';
      route(false);
      if (pendingPage && location.protocol !== 'file:') showPage(pendingPage);
      pendingPage = 0;
    });
    main.addEventListener('click', event => {
      if (!isActive()) return;
      const page = Number(event.target.closest('[data-paper-page]')?.dataset.paperPage);
      if (page && pdf) showPage(page);
      else if (page || event.target.closest('[data-paper-open]')) {
        pendingPage = page || 0;
        input.click();
      }
    });
    function filter(event) {
      if (!isActive()) return;
      const key = event.target.dataset.paperFilter;
      if (!Object.hasOwn(filters, key)) return;
      filters[key] = event.target.value;
      renderList();
    }
    main.addEventListener('input', event => { if (event.target.type === 'search') filter(event); });
    main.addEventListener('change', event => { if (event.target.tagName === 'SELECT') filter(event); });
  }

  function marked(ids, query) {
    return ids.filter(id => id.startsWith('paper/')).flatMap(id => {
      const inline = inlineQuestions.find(question => question.id === id);
      if (inline) return matchingQuestion(inline, query) ? [inline] : [];
      const [, paperId, questionId] = id.split('/');
      const paper = papers.find(item => item.id === paperId);
      const question = paper?.questions.find(item => item.id === questionId);
      if (!question) return [];
      const title = `卷 ${paperId} · ${question.label} · ${paper.title}`;
      return normalize(title).includes(normalize(query)) ? [{ id, title }] : [];
    });
  }

  const normalizedText=new WeakMap();
  function matchingQuestion(question, query) {
    if(!query.trim())return true;
    const words = query.trim().split(/\s+/);
    const text = normalizedText.get(question)??normalize(question.text + ' ' + question.id);
    normalizedText.set(question,text);
    return words.every(word => text.includes(normalize(word)));
  }

  function findQuestions(query = '', topics = null) {
    return inlineQuestions.filter(question => (!topics || topics.has(question.topic)) && matchingQuestion(question, query));
  }

  return {
    count: papers.length, questionCount: papers.reduce((count, paper) => count + paper.questions.length, 0),
    view, renderList, bind, marked, sourceLink, original, findQuestions,
    catalogQuestions: query => catalog.filter(item => matchingQuestion(item, query)),
    get fileName() { return pdfName; },
  };
}
