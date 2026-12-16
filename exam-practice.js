function createExamPractice(subject, chapterByTopic, quiz) {
  const storageKey = subjectStorage.key(subject.id, 'exam-practice');
  const papers = [
    ...subject.paperSuites,
    ...subject.archiveExamPapers,
    ...subject.indexedExamPapers,
  ];
  const paperById = new Map(papers.map(paper => [paper.id, paper]));
  const indexedQuestions = new Map(subject.papersIndex.flatMap(paper => paper.questions.map(question =>
    [paper.id + '/' + question.label, paper.id + '/' + question.id])));
  const composer = createExamComposer(subject, chapterByTopic, performance);
  const mockId = 'custom-mock';
  const mockFormat = subject.mockFormat ?? [];
  const currentBank = subject.customQuizBank.filter(item => !item.legacy);
  const canMock = mockFormat.length > 0 && mockFormat.every(([level,count]) =>
    currentBank.filter(item => item.level === level).length >= count);
  let progress = { drafts: {}, results: [] };
  let notice = '';
  let cannotSave = false;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved?.drafts && Array.isArray(saved.results)) progress = saved;
  } catch {
    cannotSave = true;
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(progress));
      cannotSave = false;
    } catch {
      cannotSave = true;
    }
  }

  function questionList(paper) {
    if (paper.archive) return paper.questions;
    let offset = 0;
    const configuration = paper.grading ?? {};
    return paper.groups.flatMap(([group, count, points]) => {
      const slice = paper.questions.slice(offset, offset + count);
      offset += count;
      return slice.map((q, index) => ({
        ...q, group, label: '第 ' + (index + 1) + ' 题',
        points: configuration.points?.[q.id] ?? points / count,
        accepted: configuration.choice?.[q.id],
        multiple: configuration.multiple?.includes(Number(q.id)),
      }));
    });
  }

  function practiceKey(question) {
    if (question.originId) return question.originId;
    return question.originalRoute ?? question.id;
  }

  function performance() {
    const done = new Set(quiz.history.flatMap(record => record.questionIds ?? []));
    const missed = new Set(quiz.history.flatMap(record => record.missed.map(item => item.questionId ?? item.reviewRoute)));
    for (const record of progress.results) {
      for (const key of record.questionIds ?? []) done.add(key);
      for (const key of record.missedQuestionIds ?? []) missed.add(key);
    }
    for (const key of missed) done.add(key);
    return { done, missed };
  }

  function restorePaper(id, draft) {
    const ids = draft?.questionIds;
    if (!ids) return;
    const selected = composer.select(ids);
    if (selected.some(item => !item)) return;
    if(subject.questionData&&selected.some(q=>q.origin&&!subject.questionData(q.id))){
      paperById.set(id,{id,title:draft.title??'自编模拟卷',questions:ids,pending:true});
      return;
    }
    const groups = [];
    const questions = [];
    for (const [kind, group] of [['choice', '选择题'], ['fill', '填空题'], ['written', '综合计算'], ['proof', '证明题']]) {
      const items = selected.filter(item => item.kind === kind).map(q=>({...q,...subject.questionData?.(q.id)}));
      if (!items.length) continue;
      const groupPoints = items.reduce((sum, item) => sum + (item.points ?? 5), 0);
      groups.push([group, items.length, groupPoints]);
      items.forEach((item, index) => {
        const label = group + '第 ' + (index + 1) + ' 题';
        const number = String(questions.length + 1);
        if (item.promptImage) {
          questions.push({ ...item, id: number, originId: item.id, group, label });
          return;
        }
        // Rotate the answer position across the paper. Keep it stable on reload.
        const correct = (questions.length + 2) % 4;
        const options = item.options.slice(1);
        if (kind === 'choice') options.splice(correct, 0, item.options[0]);
        questions.push({
          ...item, id: id === mockId ? item.id : number, group, source: '自编题 · ' + item.difficulty, origin: '自编题',
          label, points: 5, originalRoute: item.id,
          ...(kind === 'choice' ? { options: options.map((_, i) => 'ABCD'[i]), accepted: 'ABCD'[correct] } : {}),
          prompt: item.prompt + (options.length ? '<ol type="A">' + options.map(option => '<li>' + option.html + '</li>').join('') + '</ol>' : ''),
          explanation: item.solution,
        });
      });
    }
    paperById.set(id, { id, title: draft.title ?? '自编模拟卷', archive: true, groups, questions });
  }

  function startMock() {
    if (paperById.has(mockId)) return;
    const ids = [];
    // 20 questions, 8 / 8 / 4 across the three levels. Reserve space for proof and computation.
    for (const [level, count] of mockFormat) {
      const pool = currentBank.filter(item => item.level === level);
      const chosen = new Set();
      const required = level === 1 ? ['choice', 'fill'] : ['choice', 'fill', 'written', 'proof'];
      for (const kind of required) {
        const items = pool.filter(item => item.kind === kind);
        if (items.length && chosen.size < count) chosen.add(items[Math.floor(Math.random() * items.length)]);
      }
      while (chosen.size < count) chosen.add(pool[Math.floor(Math.random() * pool.length)]);
      ids.push(...[...chosen].map(item => item.id));
    }
    draftFor(mockId).questionIds = ids;
    restorePaper(mockId, progress.drafts[mockId]);
    save();
  }
  for (const [id, draft] of Object.entries(progress.drafts)) {
    if (id === mockId || id.startsWith('composed-')) restorePaper(id, draft);
  }

  function startComposed(ids, title) {
    const nonce = globalThis.crypto?.randomUUID?.() ?? Date.now() + '-' + Math.random().toString(36).slice(2);
    const id = 'composed-' + nonce;
    const draft = draftFor(id);
    draft.title = title;
    draft.createdAt = Date.now();
    draft.questionIds = ids;
    restorePaper(id, draft);
    save();
    location.hash = hrefFor('quiz-exam/' + id);
    return true;
  }

  function list() {
    const history = progress.results.map(record => {
      const paper = paperById.get(record.paperId) ?? (record.paperId === mockId ? { title: '自编模拟卷' } : null);
      if (!paper) return '';
      return '<li><a href="#quiz-exam/' + safe(record.paperId) + '">' + safe(paper.title) +
        '</a> · ' + record.score + ' / ' + record.total + ' · ' +
        safe(new Date(record.time).toLocaleString('zh-CN')) + '</li>';
    }).join('');
    const card = paper => {
      const draft = progress.drafts[paper.id];
      const status = draft?.phase === 'review' ? '继续核对' : draft?.phase === 'done' ? '查看成绩' : draft ? '继续作答' : '开始作答';
      return `<a class="exam-paper-row" href="#quiz-exam/${paper.id}"><strong>${safe(paper.title)}</strong><span>${paper.questions.length} 题</span><b>${status} →</b></a>`;
    };
    const groups = new Map();
    for (const paper of papers) {
      const year = paper.year ?? (paper.archive ? 2025 : null);
      const title = year ? year + '–' + (year + 1) + ' 学年 · 第' + (paper.term === '下' ? '二' : '一') + '学期' : '整套试卷';
      if (!groups.has(title)) groups.set(title, []);
      groups.get(title).push(paper);
    }
    const mockInfo = mockFormat.map(([level, count]) => 'L' + level + ' ' + count + ' 题').join('、');
    const composed = [...paperById.values()].filter(paper => paper.id.startsWith('composed-')).reverse();
    const mistakes = subject.textbookOrder ? [...performance().missed].filter(key => /^LA-\d{3}$/.test(key))
      .map(key => currentBank.find(item => item.id === key)).filter(Boolean) : [];
    const buildOptions = [
      ...(composer.available ? [['compose-random','随机抽题','选择考点和每种题型的题数'], ['compose-manual','自己组卷','预览题目，勾选后组卷']] : []),
      ...(canMock ? [[mockId, progress.drafts[mockId]?.phase === 'done' ? '查看模拟卷成绩' : progress.drafts[mockId] ? '继续模拟卷' : '自编模拟卷', mockInfo]] : [])
    ];
    return (buildOptions.length ? `<section class="quiz-exam-build"><h2>组卷练习</h2><div class="exam-build-choices">${buildOptions.map(([route,title,description]) =>
      `<a href="#quiz-exam/${route}"><strong>${safe(title)} <span aria-hidden="true">→</span></strong><small>${safe(description)}</small></a>`).join('')}</div>
      ${composed.length ? `<details class="exam-year"><summary>我的组卷 <small>${composed.length} 套</small></summary>${composed.map(card).join('')}</details>` : ''}</section>` : '') +
      (groups.size ? `<section class="exam-catalogue"><h2>历年整卷</h2>${[...groups].map(([title,set],i) =>
        `<details class="exam-year" ${i === 0 ? 'open' : ''}><summary>${safe(title)} <small>${set.length} 套</small></summary>${set.map(card).join('')}</details>`).join('')}</section>` : '') +
      '<details class="exam-year exam-history"><summary>考试记录 <small>' + progress.results.length + ' 次</small></summary>' +
      (history ? '<ul>' + history + '</ul>' : '<p>核对完答案并保存成绩后，可在这里查看记录。</p>') + '</details>' +
      (mistakes.length ? '<section class="article section"><h2>线代自编错题</h2><div class="row-list">' +
        mistakes.map(item => row({...item, title:item.id + ' · ' + item.title},item.difficulty)).join('') + '</div></section>' : '');
  }

  const action = (title, value, type = '') =>
    '<button type="button" class="button ' + type + '" data-exam-action="' + value + '">' + title + '</button>';

  function grade(q, value) {
    const accepted = Array.isArray(q.accepted) ? q.accepted : [q.accepted];
    return accepted.includes(value) ? q.points : 0;
  }

  function answerFormat(q) {
    if (q.kind === 'fill' || q.group.includes('填空')) {
      return { label: '填写答案', rows: 2, tip: '有多个空时，按题目顺序填写。答案需要常数或单位时，请一并写出。' };
    }
    if (q.kind === 'proof' || q.group.includes('证明')) {
      return { label: '写证明过程', rows: 6, tip: '先写明用到的条件和定理，再逐步推出要证明的结论。' };
    }
    return { label: '写解题过程', rows: 5, tip: '写出主要计算步骤和最终结果。交卷后可以对照解析，按步骤给分。' };
  }

  function question(q, draft, paper) {
    const answer = draft.answers[q.id] ?? '';
    const review = draft.phase === 'review' || draft.phase === 'done';
    let response;
    if (!review && (q.accepted || q.kind === 'choice' && q.options?.length)) {
      response = '<fieldset class="answer-entry"><legend>' + (q.multiple ? '选择所有符合的选项' : '选择一个答案') +
        '</legend><div class="actions">' +
        (q.options ?? [...'ABCD']).map(letter =>
          '<label class="exam-choice"><input type="' + (q.multiple ? 'checkbox' : 'radio') +
          '" name="exam-choice-' + q.id + '" data-exam-choice="' + q.id +
          '" value="' + letter + '"' + (answer.includes(letter) ? ' checked' : '') + '> ' + letter + '</label>'
        ).join('') + '</div></fieldset>';
    } else if (!review) {
      const format = answerFormat(q);
      const tip = 'exam-answer-tip-' + q.id;
      response = `<div class="answer-entry"><label><strong>${format.label}</strong>
        <span class="answer-tip" id="${tip}">${format.tip}</span>
        <textarea rows="${format.rows}" aria-describedby="${tip}" data-exam-answer="${q.id}" autocomplete="off" spellcheck="false">${safe(answer)}</textarea>
        </label></div>`;
    } else {
      const awarded = q.accepted ? grade(q, answer) : draft.scores[q.id];
      const scoring = q.accepted || draft.phase === 'done' ?
        '<p>本题得分 ' + (awarded ?? 0) + ' / ' + q.points + '</p>' :
        '<label>对照参考解答给自己评分（满分 ' + q.points + '）<input type="number" min="0" max="' +
          q.points + '" step="any" data-exam-score="' + q.id + '" value="' + safe(awarded ?? '') + '"></label>';
      const originalId = q.originalRoute?.match(/^paper\/(\d+\/[\s\S]+)$/)?.[1];
      const indexedId = indexedQuestions.get(paper.id.replace(/^archive-/, '') + '/' + q.label);
      const solution = subject.archiveSolutions[originalId ?? indexedId ?? (q.volume ?? paper.volume) + '/' + q.key];
      const reference = q.answerImage ? paperImage(q.answerImage, q.label + '的原卷参考答案') :
        (q.answer ?? '') + (q.explanation ?? '');
      const reviewContent = solution || reference ?
        '<details><summary>' + (solution || !q.answerImage ? '参考答案与解析' : '原卷参考答案') + '</summary>' +
        (solution ?? '') + reference + '</details>' : archiveAnswerPages(paper, '查看本卷参考答案');
      response = '<div class="answer-review"><div class="answer-entry"><strong>你的作答</strong><p class="exam-written-answer">' +
        (safe(answer) || '未作答') + '</p></div>' + reviewContent + '<div class="exam-score-entry">' + scoring + '</div></div>';
    }
    return '<article class="article paper-suite-question exam-question" id="exam-question-' + q.id +
      '"><header class="exam-question-head"><h3>' + safe(q.label) + '</h3><span class="row-meta">' + q.points + ' 分</span></header>' +
      (q.origin === '自编题' || q.conceptId ? questionBadges({...q,id:q.originalRoute}) :
        '<p class="muted exam-question-source">' + safe(q.source) + '</p>') +
      '<section class="exam-prompt-block" aria-label="题面">' +
      (q.promptImage ? '<div class="exam-scan">' + paperImage(q.promptImage, q.label + '原题') + '</div>' : q.prompt) + '</section>' +
      response + (review && (q.origin || q.method || q.originalRoute) ? '<p>' +
      (q.topic ? button(q.topic, '回看考点笔记') + ' ' : '') +
      button(q.originalRoute ?? (q.method ? 'paper/' + paper.id + '/' + q.id : q.id), '在例题库查看') + '</p>' : '') + '</article>';
  }

  function view(paperId) {
    if (composer.available && ['compose-random', 'compose-manual', 'compose-custom'].includes(paperId)) {
      return composer.open(paperId === 'compose-manual', paperId === 'compose-custom');
    }
    if (paperId === mockId && canMock) startMock();
    const paper = paperById.get(paperId);
    const header = heading(paper?.title ?? '考试自测',
      paperId === mockId || paperId?.startsWith('composed-') ? '按题型作答，交卷后核对答案与解析' :
        composer.available && !paper ? '按原卷作答，也可以随机抽题或自己组卷。' : '按原卷顺序作答，交卷后核对答案与解析',
      '<p class="breadcrumb"><a href="#quiz">随堂测验</a>' +
      (paper ? ' / <a href="#quiz-exam">考试自测</a>' : '') + '</p>');
    const status = [notice, cannotSave ? '当前浏览器无法保存进度。' : ''].filter(Boolean).join(' ');
    const message = status ? '<p class="feedback" role="status">' + safe(status) + '</p>' : '';
    if (!paper) return header + message + list();
    const draft = progress.drafts[paperId] ?? { phase: 'answer', answers: {}, scores: {} };
    const questions = questionList(paper);
    const total = questions.reduce((sum, q) => sum + q.points, 0);
    const answered = questions.filter(q => draft.answers[q.id]?.trim()).length;
    const score = draft.phase === 'done' ? '<p><strong>' + draft.score + ' / ' + total + ' 分</strong></p>' : '';
    const scoringNote = paper.unofficialScoring ?
      '<p class="muted">原卷未注明分值的题目，练习时每题按 1 分计。</p>' : '';
    const rules = draft.phase === 'review' ?
      (questions.some(q => q.accepted) ? '<p>系统会为有标准选项答案的题目评分。其余题目请对照参考解答评分，写对的步骤也可以给分。</p>' :
        '<p>按参考解答自评，可以给步骤分。</p>') : '';
    const label = draft.phase === 'answer' ? '答题进度' : draft.phase === 'review' ? '核对答案' : '作答记录';
    const index = questions.map((q, i) => {
      const completed = Boolean(draft.answers[q.id]?.trim());
      return `<button type="button" class="button" data-exam-jump="${q.id}" data-answered="${completed}"
          aria-label="${safe(q.label)} ${completed ? '已作答' : '未作答'}">${i + 1}</button>`;
    }).join('');
    return header + '<div class="exam-practice" data-exam-paper="' + paperId + '">' + message + scoringNote + score + rules +
      `<div class="exam-workbench">
        <aside class="exam-rail" aria-label="整卷答题进度">
          <div class="exam-track"><strong>${label}</strong><span data-exam-counter aria-live="polite">已答 ${answered} / ${questions.length} 题</span>
            <progress class="quiz-progress" value="${answered}" max="${questions.length}" aria-label="整卷已答题数"></progress></div>
          <details${matchMedia('(min-width: 960px)').matches ? ' open' : ''}><summary>本卷题号</summary>
            <nav class="paper-suite-nav" aria-label="本卷题号">${index}</nav>
          </details>
        </aside>
        <div class="exam-sheet">` +
      paper.groups.map(([group, , pts]) => '<section class="section paper-suite"><h2>' + safe(group) +
        '（' + pts + ' 分）</h2>' + questions.filter(q => q.group === group).map(q => question(q, draft, paper)).join('') +
        '</section>').join('') + '<div class="actions quiz-actions">' +
      (draft.phase === 'answer' ? action('交卷并核对', 'submit', 'primary') :
        draft.phase === 'review' ? action('保存本次成绩', 'save', 'primary') : action('重新做这套卷', 'restart')) +
      '</div></div></div></div>';
  }

  function draftFor(id) {
    return progress.drafts[id] ??= { phase: 'answer', answers: {}, scores: {} };
  }

  function bind(main, isActive) {
    if (composer.available) composer.bind(main, isActive, startComposed);
    main.addEventListener('input', event => {
      if (!isActive()) return;
      const control = event.target;
      const region = control.closest('[data-exam-paper]');
      if (!region) return;
      const { examAnswer, examChoice, examScore } = control.dataset;
      if (!examAnswer && !examChoice && !examScore) return;
      const draft = draftFor(region.dataset.examPaper);
      if (examAnswer && draft.phase === 'answer') draft.answers[examAnswer] = control.value;
      if (examChoice && draft.phase === 'answer') {
        draft.answers[examChoice] = [...region.querySelectorAll('[data-exam-choice="' + examChoice + '"]:checked')]
          .map(input => input.value).sort().join('');
      }
      if (examScore && draft.phase === 'review') {
        if (!control.value || !control.validity.valid) delete draft.scores[examScore];
        else draft.scores[examScore] = control.valueAsNumber;
      }
      draft.updatedAt = Date.now();
      if (examAnswer || examChoice) {
        const answered = Object.values(draft.answers).filter(value => value.trim()).length;
        const meter = region.querySelector('progress');
        meter.value = answered;
        region.querySelector('[data-exam-counter]').textContent = `已答 ${answered} / ${meter.max} 题`;
        const jump = region.querySelector('[data-exam-jump="' + (examAnswer || examChoice) + '"]');
        const filled = Boolean(draft.answers[examAnswer || examChoice]?.trim());
        jump.dataset.answered = String(filled);
        jump.setAttribute('aria-label', jump.getAttribute('aria-label').replace(/ (已作答|未作答)$/, '') + (filled ? ' 已作答' : ' 未作答'));
        region.querySelector('.exam-submit-check')?.remove();
      }
      save();
    });
    main.addEventListener('click', event => {
      if (!isActive()) return;
      const control = event.target.closest('[data-exam-action], [data-exam-jump]');
      const region = control?.closest('[data-exam-paper]');
      if (!region) return;
      if (control.dataset.examJump) {
        const question = document.getElementById('exam-question-' + control.dataset.examJump);
        question?.scrollIntoView();
        question?.querySelector('textarea, input, summary')?.focus({ preventScroll: true });
        return;
      }
      const paper = paperById.get(region.dataset.examPaper);
      const draft = draftFor(paper.id);
      const questions = questionList(paper);
      notice = '';
      if (control.dataset.examAction === 'finish-missing') {
        region.querySelector('.exam-submit-check')?.remove();
        const missing = questions.find(q => !draft.answers[q.id]?.trim());
        region.querySelector('[data-exam-answer="' + missing?.id + '"], [data-exam-choice="' + missing?.id + '"]')?.focus();
        return;
      }
      if (['submit', 'confirm-submit'].includes(control.dataset.examAction) && draft.phase === 'answer') {
        const missing = questions.filter(q => !draft.answers[q.id]?.trim()).length;
        if (missing && control.dataset.examAction === 'submit') {
          region.querySelector('.exam-submit-check')?.remove();
          const bar = control.closest('.quiz-actions');
          bar.insertAdjacentHTML('beforebegin', `<section class="exam-submit-check"><p role="status">还有 ${missing} 题未作答，交卷后这些题将计 0 分。</p><div class="actions">${action('返回未答题','finish-missing','primary')}${action('仍然交卷','confirm-submit')}</div></section>`);
          region.querySelector('[data-exam-action="finish-missing"]').focus();
          return;
        }
        draft.phase = 'review';
        questions.filter(q => !q.accepted && !draft.answers[q.id]?.trim()).forEach(q => { draft.scores[q.id] = 0; });
      }
      if (control.dataset.examAction === 'save' && draft.phase === 'review') {
        const unscored = questions.find(q => !q.accepted && !Number.isFinite(draft.scores[q.id]));
        if (unscored) {
          notice = '还有题目未评分。请对照参考解答，填上这些题的得分。';
          route(false);
          document.querySelector('[data-exam-score="' + unscored.id + '"]')?.focus();
          return;
        }
        const scores = questions.map(q => q.accepted ? grade(q, draft.answers[q.id]) : draft.scores[q.id]);
        draft.score = Math.round(scores.reduce((sum, points) => sum + points, 0) * 100) / 100;
        progress.results.unshift({
          paperId: paper.id, time: Date.now(), score: draft.score,
          total: questions.reduce((sum, q) => sum + q.points, 0),
          missed: questions.filter((q, i) => scores[i] < q.points).map(q => q.id),
          questionIds: questions.map(q => q.method && !q.originId ? paper.id + ':' + q.id : practiceKey(q)),
          missedQuestionIds: questions.filter((q, i) => scores[i] < q.points)
            .map(q => q.method && !q.originId ? paper.id + ':' + q.id : practiceKey(q)),
        });
        draft.phase = 'done';
      }
      if (control.dataset.examAction === 'restart' && draft.phase === 'done') {
        delete progress.drafts[paper.id];
        if (paper.id === mockId) paperById.delete(mockId);
        if (paper.id.startsWith('composed-')) {
          const replacement = draftFor(paper.id);
          replacement.title = draft.title;
          replacement.createdAt = draft.createdAt;
          replacement.questionIds = draft.questionIds;
        }
      }
      if (progress.drafts[paper.id]) progress.drafts[paper.id].updatedAt = Date.now();
      save();
      route();
      main.focus({ preventScroll: true });
    });
  }
  return { view, bind, paperCount: papers.length,
    prepare(id){
      if(id===mockId&&canMock)startMock();
      return progress.drafts[id]?.questionIds??[id];
    },
    restore(id){
      if(paperById.get(id)?.pending)restorePaper(id,progress.drafts[id]);
    },
    get latestDraft() {
      const entry = Object.entries(progress.drafts).filter(([id,draft]) => paperById.has(id) && draft.phase !== 'done')
        .sort(([,a],[,b]) => (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0))[0];
      if (!entry) return null;
      return {id:entry[0], title:paperById.get(entry[0]).title, phase:entry[1].phase};
    },
    refreshComposer: form => composer.update(form), available: papers.length > 0 || canMock || composer.available };
}
