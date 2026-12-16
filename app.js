// Script transport also works for local files. Ignore payloads from a different build.
globalThis.reviewAsset=(()=>{
  const pending=new Map();
  return file=>{
    if(!pending.has(file)){
      const task=new Promise((resolve,reject)=>{
        const tag=document.createElement('script');
        const name=file.match(/chunks\/(.+)-[a-f0-9]{12}\.js$/)?.[1];
        tag.src=file;
        tag.onerror=()=>reject(Error('资源载入失败，请检查离线包或重试。'));
        tag.onload=()=>{
          const value=name?globalThis.reviewChunks?.[name]:true;
          if(value==null)reject(Error('资源版本不一致，请刷新。'));
          else resolve(value);
        };
        document.head.append(tag);
      }).catch(e=>{pending.delete(file);throw e;});
      pending.set(file,task);
    }
    return pending.get(file);
  };
})();
function makeSubjectContext(subject) {
  if(subject.pending){
    const ids=globalThis.courseOverview[subject.id].examples;
    return {subject,examples:ids.map(id=>({id})),byId:new Map(),groups:[],indexes:[],
      otherTopics:{points:[]},sectionByRoute:new Map(),examPapers:null,papers:{count:0},
      state:{done:[],recent:[],...subjectStorage.read(subject.id,'progress')}};
  }
  const notes = subject.notes;
  const chapterSummaries = subject.chapterSummaries;
  const byId = new Map(notes.map(entry => [entry.id, entry]));
  const noteOrder = new Map(notes.map((entry, index) => [entry.id, index]));
  const groups = [];
  const otherTopics = { id: 'other-topics', chapterId: 'other-topics', title: '其它考点', points: [] };
  const sectionByRoute = new Map();
  let currentSection;
  let currentPoint;
  for (const entry of notes) {
    if (entry.id === 'worked-examples') break;
    if (subject.intro.includes(entry.id) || subject.indexes.includes(entry.id)) continue;
    if (entry.level === 2 && entry.id !== 'study-navigation') {
      groups.push({ ...entry, title: entry.title.replace(/^[一二三四五六七八九十]+、/, ''), summary: chapterSummaries[entry.id] ?? '', sections: [], extras: [] });
      currentSection = null;
      currentPoint = null;
    } else if (entry.level === 3 && groups.length) {
      currentSection = { ...entry, chapterId: groups.at(-1).id, points: [] };
      (entry.chapterExtra ? groups.at(-1).extras : groups.at(-1).sections).push(currentSection);
      currentPoint = null;
    }
    if (!groups.length) continue;
    const section = currentSection ?? otherTopics;
    if (entry.level === 4) {
      currentPoint = { ...entry, points: [] };
      section.points.push(currentPoint);
    }
    if (entry.level >= 3) sectionByRoute.set(entry.id, section);
    let insideExample = false;
    for (const point of entry.outline ?? []) {
      const item = { id: entry.id + '/point-' + point.index, title: point.title, points: [] };
      sectionByRoute.set(item.id, section);
      const number = point.title.match(/^(\d+(?:\.\d+){2,})\s/)?.[1];
      const isExample = (number && byId.has('exam-example-' + number.replaceAll('.', '-'))) ||
        /^刷题\s+\d|^(?:(?:自编|代表)?例题|原创变式)(?:$|[\s：:（(一二三四五六七八九十\d])/.test(point.title);
      if (point.level < 5) insideExample = isExample;
      if (isExample || insideExample) continue;
      if (point.level === 5 && currentPoint) currentPoint.points.push(item);
      else { section.points.push(item); currentPoint = item; }
    }
  }
  const state = { done: [], saved: [], recent: [], answers: {}, ...subjectStorage.read(subject.id, 'progress') };
  const examples = notes.filter(entry => !entry.legacy && (/^example-\d/.test(entry.id) || entry.example || entry.difficulty));
  const chaptersById = new Map(groups.map(chapter => [chapter.id, chapter]));
  const chapterByTopic = new Map(chaptersById);
  for (const [id, section] of sectionByRoute) {
    const chapter = chaptersById.get(section.chapterId);
    if (chapter) chapterByTopic.set(id, chapter);
  }
  for (const [topic, id] of Object.entries(subject.textbook?.archiveChapters ?? {})) {
    if (chaptersById.has(id)) chapterByTopic.set(topic, chaptersById.get(id));
  }
  if (subject.textbook) {
    examples.sort((left, right) => (noteOrder.get(left.topic) ?? Infinity) - (noteOrder.get(right.topic) ?? Infinity));
  }
  if(subject.noteFiles){
    const drafts=subjectStorage.read(subject.id,'exam-practice')?.drafts??{};
    const id=Object.keys(drafts).filter(id=>(subject.examTitles[id]||drafts[id].questionIds)&&drafts[id].phase!=='done')
      .sort((a,b)=>(drafts[b].updatedAt??drafts[b].createdAt??0)-(drafts[a].updatedAt??drafts[a].createdAt??0))[0];
    return {subject,notes,byId,noteOrder,groups,otherTopics,sectionByRoute,chapterByTopic,state,
      indexes:subject.indexes,examples,ready:new Set(),quiz:{topics:subject.quizTopics},
      flow:{count:subject.reviewCount},papers:{count:subject.paperCount},
      exams:{paperCount:Object.keys(subject.examTitles).length,latestDraft:id&&{id,title:subject.examTitles[id]??drafts[id].title??"自编模拟卷",phase:drafts[id].phase}},
      exampleFilter:'all',exampleChapter:'',examplePage:0};
  }
  const quiz = createReviewQuiz(subject, chapterByTopic);
  return { subject, notes, byId, noteOrder, groups, otherTopics, sectionByRoute, chapterByTopic, state,
    indexes:subject.indexes, examples,
    quiz, flow:createStudyReview(subject, examples, byId, chapterByTopic),
    exams:createExamPractice(subject, chapterByTopic, quiz), papers:createExamPapers(subject), exampleFilter:'all', exampleChapter:'', examplePage:0 };
}

const defaultSubject = globalThis.defaultStudySubject;
const contexts = new Map(globalThis.studySubjects.map(subject => [subject.id, makeSubjectContext(subject)]));
let active;
let byId, groups, otherTopics, sectionByRoute, indexes, examples, customExamples, otherTopicRanks, reviewQuiz, studyReview, examPractice, examPapers, state;

function activate(id) {
  const context = contexts.get(id);
  if (context === active) {
    ({quiz:reviewQuiz,flow:studyReview,exams:examPractice,papers:examPapers}=context);
    return;
  }
  active = context;
  ({byId, groups, otherTopics, sectionByRoute, indexes, examples, state,
    quiz:reviewQuiz, flow:studyReview, exams:examPractice, papers:examPapers} = active);
  customExamples = examples.filter(entry => entry.difficulty);
  if (active.subject.textbookOrder) customExamples.sort((left, right) => compareTopicOrder(left.topic, right.topic));
  otherTopicRanks = new Map(otherTopics.points.map((point,index)=>[point.id,index+1]));
  renderSidebars();
}

function compareTopicOrder(left, right) {
  return (active.noteOrder.get(left) ?? Infinity) - (active.noteOrder.get(right) ?? Infinity);
}

function topicLabel(title) {
  return title
    .replace('(\$u\\to0\$)', '')
    .replace('（$u\\to0$）', '（u → 0）')
    .replace('$\\ln(x+\\sqrt{x^2+c})$', 'ln(x + √(x² + c))')
    .replace("$f''-\\lambda^2 f=0$", 'f″ − λ²f = 0')
    .replace(/\$([a-zA-Z])\$/g, '$1')
    .replace(/\$[^$]+\$/g, '公式');
}

function numberedTopicTitle(id, title) {
  const rank = otherTopicRanks.get(id);
  const label = topicLabel(title);
  return rank ? `考点 ${rank}：${label.replace(/^考点\s*\d+[：:]\s*/, '')}` : label;
}
const main = document.querySelector('main');
const layout = main.closest('.layout');
const sidebar = layout.querySelector('.sidebar');
const topicSidebar = sidebar.querySelector('#topic-sidebar');
const exampleSidebar = sidebar.querySelector('#example-sidebar');
const directoryToggle = document.querySelector('#directory-toggle');
function setDirectory(open) {
  directoryToggle.setAttribute('aria-expanded', String(open));
}
directoryToggle.addEventListener('click', () => setDirectory(directoryToggle.getAttribute('aria-expanded') !== 'true'));
sidebar.addEventListener('click', event => {
  if (event.target.closest('a')) {
    setDirectory(false);
    if (directoryToggle.offsetWidth) main.focus({ preventScroll: true });
  }
});
const dialog = document.querySelector('#search-dialog');
const search = document.querySelector('#search-query');
const searchResults = document.querySelector('#search-results');
const coursePicker = document.querySelector('.subject-picker');
const courseLinks = [...coursePicker.querySelectorAll('[data-subject]')];
const siteName = document.title;
const cReviewPath = document.querySelector('meta[name="c-review-path"]')?.content;
const searchScope = document.querySelector('#search-scope');

function persist() {
  try { localStorage.setItem(subjectStorage.key(active.subject.id, 'progress'), JSON.stringify(state)); } catch {}
}

function safe(value) {
  return String(value).replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function paperImage([path, width, height], alt) {
  const image = `<img class="quiz-paper-image" src="${safe(path)}" width="${width}" height="${height}" alt="${safe(alt)}" loading="lazy" decoding="async">`;
  return `<button type="button" class="archive-zoom" data-archive-zoom aria-label="放大${safe(alt)}">${image}<span>点按放大</span></button>`;
}

function metaClass(meta) {
  if (meta === '已完成') return ' is-done';
  if (meta === '待复习') return ' is-saved';
  if (meta === '例题') return ' is-example';
  return '';
}

function hrefFor(route, subject = active?.subject.id ?? defaultSubject) {
  return route === 'home' ? '#home' : '#' + subject + '/' + route;
}

function scopeLinks(container) {
  for (const link of container.querySelectorAll('a[href^="#"]')) {
    const id = link.getAttribute('href').slice(1);
    if (id && id !== 'main' && !contexts.has(id.split('/')[0])) link.href = hrefFor(id);
  }
}

function row(entry, meta = '', subject = active.subject.id) {
  const title = subject === active.subject.id ? numberedTopicTitle(entry.id, entry.title) : topicLabel(entry.title);
  return `<a class="row" href="${hrefFor(entry.id, subject)}"><strong>${safe(title)}</strong>${meta ? `<span class="row-meta${metaClass(meta)}">${safe(meta)}</span>` : ''}</a>`;
}

function button(href, label, variant = '') {
  return `<a class="button ${variant}" href="#${href}">${safe(label)}</a>`;
}

function levelBadge(difficulty, compact = false) {
  if (!difficulty) return '';
  const level = difficulty.split(' ')[0];
  return `<span class="level-badge" data-level="${safe(level)}" title="${safe(difficulty)}">${safe(compact ? level : difficulty)}</span>`;
}

function questionBadges(item) {
  const topic = byId.get(item.conceptId ?? item.topic);
  return `<div class="question-tags"><span>自编题</span>${item.id?.startsWith('LA-') ? `<span>${safe(item.id)}</span>` : ''}
    ${levelBadge(item.difficulty)}
    ${topic ? `<a href="#${topic.id}">${safe(topicLabel(topic.title))}</a>` : ''}</div>`;
}

function heading(title, description = '', back = '') {
  return `<header class="page-head">${back}<h1>${safe(title)}</h1>${description ? `<p>${safe(description)}</p>` : ''}</header>`;
}

function scopedRoute(page, filters) {
  return page + '?' + new URLSearchParams(filters);
}

function studyConnections(chapter, section, noteId) {
  if (!chapter || chapter === otherTopics) return '';
  const ordered = section ? groups.flatMap(group => group.sections) : groups;
  const index = ordered.indexOf(section ?? chapter);
  const previous = ordered[index - 1];
  const next = ordered[index + 1];
  const matchesChapter = topic => active.chapterByTopic.get(topic)?.id === chapter.id;
  const matchesSection = topic => sectionByRoute.get(topic) === section && Boolean(section);
  const hasSectionExamples = examples.some(entry => matchesSection(entry.topic));
  const hasExamples = hasSectionExamples || examples.some(entry => matchesChapter(entry.topic)) ||
    active.subject.archiveTopics?.some(matchesChapter) || active.subject.papersIndex?.some(paper => paper.questions.some(q => matchesChapter(q.topic))) ||
    active.subject.archiveExamPapers?.some(paper => paper.questions.some(q => matchesChapter(q.topic)));
  const hasQuiz = reviewQuiz.topics.some(matchesChapter);
  const practice = [
    document.getElementById('learn-link') && active.subject.customQuizBank.some(q => (q.conceptId || q.topic) === noteId)
      ? `<a class="button" href="learn.html#course=${active.subject.id}&amp;unit=${safe(noteId)}">专项练习</a>` : '',
    hasExamples ? button(scopedRoute('examples', hasSectionExamples ? { section: section.id } : { chapter: chapter.id }),
      hasSectionExamples ? '本节例题' : '本章例题') : '',
    hasQuiz ? button(scopedRoute('quiz-small', reviewQuiz.topics.includes(noteId) ? { topic: noteId } :
      { chapter: chapter.id }), reviewQuiz.topics.includes(noteId) ? '练这一考点' : '本章小测', 'primary') : '',
  ].join('');
  const adjacent = (entry, label) => entry ? `<a href="#${safe(entry.id)}"><small>${label}</small>
    <strong>${safe(topicLabel(entry.title))}</strong></a>` : '';
  return `<nav class="study-connections" aria-label="本节学习路径">
    ${practice ? `<div class="study-practice"><h2>学完就练</h2><div class="actions">${practice}</div></div>` : ''}
    ${previous || next ? `<div class="study-adjacent">${adjacent(previous, '← 上一' + (section ? '节' : '章'))}
      ${adjacent(next, '下一' + (section ? '节' : '章') + ' →')}</div>` : ''}
  </nav>`;
}

function home() {
  function practice(id){
    const link='learn.html#course='+id;
    if(!globalThis.practiceTotals)return {};
    let recent,draft;
    let wrong=0;
    const old=new Set();
    const failed=new Set();
    try{
      if(id==='c'){
        const prior=JSON.parse(localStorage.getItem('c-review-notes.exam.mistakes.v1')||'[]');
        for(const q of prior){old.add(q);if(courseOverview.c.ids.includes(q))failed.add(q);}
      }
      for(let i=0;i<localStorage.length;i++){
        const k=localStorage.key(i);
        const prefix='minner:learning:v1:question:'+id+':';
        if(k.startsWith(prefix)){
          const q=k.slice(prefix.length);
          if(JSON.parse(localStorage.getItem(k))?.state?.wrong)failed.add(q);else failed.delete(q);
        }else if(k.startsWith(subjectStorage.key(id,'quiz-result:'))){
          for(const miss of JSON.parse(localStorage.getItem(k))?.missed||[])old.add(miss.topic+':'+miss.title);
        }
      }
      wrong=failed.size;
      recent=JSON.parse(localStorage.getItem('minner:learning:v1:continue:'+id));
      if(recent)draft=JSON.parse(localStorage.getItem('minner:learning:v1:draft:'+id+':'+recent.id));
    }catch{}
    const unfinished=draft&&!draft.outcome&&(draft.choice!=null||draft.text?.trim()||draft.checked);
    return {link,amount:practiceTotals[id],resume:unfinished&&recent,wrong,previous:old.size};
  }
  const cards = [...contexts.values()].map(({subject, examples, state, byId}) => {
    const link = id => hrefFor(id, subject.id);
    const completed = examples.filter(item => state.done.includes(item.id)).length;
    const recent = state.recent.map(id => byId.get(id)).find(Boolean) ??
      (state.recent[0] && {id:state.recent[0],title:'返回上次阅读位置'});
    const study=practice(subject.id);
    return {
      id: subject.id, name: subject.name, summary: subject.summary, notes: link('topics'),
      recent: recent && { title: topicLabel(recent.title), href: link(recent.id) },
      total: examples.length, completed,...study,
      links: [['读笔记',link('topics')],['例题库',link('examples')],['随堂测验',link('quiz')],['整卷自测',link('quiz-exam')],
        ...(study.link?[['专项错题',study.link+'&wrong=1']]:[]),['小测错题',link('quiz-history')]],
    };
  });
  if (cReviewPath) cards.push({
    id: 'c', name: 'C 语言', summary: '从数组和指针学到递归与搜索，配有历年试题和模拟机考。',
    notes: cReviewPath + 'index.html?nav=links#home/course-guide',
    ...practice('c'),
    links: [
      ['读笔记', cReviewPath+'index.html?nav=links#home/course-guide'],
      ['编程实训','learn.html#course=c&kind=lab'],
      ['例题库', cReviewPath + 'review.html?nav=links'],
      ['整卷机考', cReviewPath + 'exam.html?nav=links'],
      ['专项错题','learn.html#course=c&wrong=1'],
      ['机考错题', cReviewPath + 'exam.html?view=mistakes&nav=links'],
    ],
  });
  return `<div class="course-home">
    <header class="course-home-heading"><h1>课程复习</h1><p>选一门课开始复习，也可以接着上次的位置往下学。</p></header>
    <section class="subject-grid${cReviewPath ? ' has-c-course' : ''}" aria-label="选择科目">
      ${cards.map(({id, name, summary, notes, recent, total, completed, links, amount, link, resume, wrong, previous}) => `<article class="subject-card" data-course-card="${safe(id)}">
        <div class="course-cover">
          <canvas data-cover="${safe(id)}" aria-hidden="true"></canvas>
        </div>
        <div class="subject-card-body">
          <h2><a href="${safe(notes)}">${safe(name)}</a></h2>
          <p class="subject-description">${safe(summary)}</p>
          <div class="subject-progress"><span>${amount?'专项 '+amount+' 题':''}${total?(amount?' · ':'')+'例题库 '+total+' 题'+(completed?'，已完成 '+completed+' 题':''):' · 机考题库 298 道可答'}</span>
            ${completed?`<progress aria-label="例题完成进度" value="${completed}" max="${total}"></progress>`:''}</div>
          <div class="subject-card-actions">
            ${resume?`<a class="course-start resume-study" href="${link}&amp;resume=1"><span><strong>继续作答 · 第 ${Number(resume.position)} 题</strong><small>${safe(resume.title)}</small></span>→</a>`:''}
            ${link?`<a class="course-start" href="${link}"><strong>按考点练</strong><span class="course-arrow" aria-hidden="true">→</span></a>`:''}
            ${recent?`<a class="resume-note" href="${safe(recent.href)}">续读 · ${safe(recent.title)}</a>`:''}
            <nav class="learning-path" aria-label="${safe(name)}练习入口">
              ${links.map(([label, href]) => `<a href="${safe(href)}">${label}${label.endsWith('错题')&&link?` <small>${label==='专项错题'?wrong:previous}</small>`:''}</a>`).join('')}
            </nav>
          </div>
        </div>
      </article>`).join('')}
    </section>
  </div>`;
}

function drawCourseCovers() {
  for (const canvas of main.querySelectorAll('[data-cover]')) {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (!width || !height) continue;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.setTransform(width / 360, 0, 0, height / 160, 0, 0);
    paintCourseCover(ctx, canvas.dataset.cover);
  }
}

function paintCourseCover(ctx, subject) {
  const path = (points, color, weight = 1) => {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.strokeStyle = color;
    ctx.lineWidth = weight;
    ctx.stroke();
  };
  if (subject === 'calculus') {
    for (let x = 12; x < 360; x += 22) path([[x, 0], [x, 160]], '#a6dbed21');
    for (let y = 14; y < 160; y += 22) path([[0, y], [360, y]], '#a6dbed21');
    path([[0, 102], [360, 102]], '#a6dbed66');
    path([[79, 0], [79, 160]], '#a6dbed66');
    const curve = x => 91 - 44 * Math.sin((x - 95) / 43) - (x - 140) / 10;
    const samples = Array.from({length: 91}, (_, i) => [i * 4, curve(i * 4)]);
    ctx.beginPath();
    ctx.moveTo(0, 102);
    for (const point of samples) ctx.lineTo(...point);
    ctx.lineTo(360, 102);
    const fill = ctx.createLinearGradient(0, 25, 0, 155);
    fill.addColorStop(0, '#8eddf486');
    fill.addColorStop(1, '#7ecbe81a');
    ctx.fillStyle = fill;
    ctx.fill();
    path(samples, '#bcefff', 2.1);
    const dotX = 137;
    const dotY = curve(dotX);
    const slope = -44 / 43 * Math.cos((dotX - 95) / 43) - .1;
    ctx.setLineDash([5, 4]);
    path([104, 188].map(x => [x, dotY + slope * (x - dotX)]), '#ffc3a9', 1.5);
    path([[dotX, dotY], [dotX, 102]], '#bcefff80');
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(dotX, dotY, 4.5, 0, 2 * Math.PI);
    ctx.fillStyle = '#ffd0b8';
    ctx.fill();
  } else if (subject === 'linalg') {
    const origin = [149, 117];
    const basis = (a, b) => [origin[0] + a * 33 + b * 15, origin[1] - a * 11 - b * 26];
    for (let i = -8; i <= 8; i++) {
      path([basis(i, -8), basis(i, 8)], '#c5cfff26');
      path([basis(-8, i), basis(8, i)], '#c5cfff26');
    }
    ctx.beginPath();
    ctx.moveTo(...origin);
    for (const corner of [basis(3, 0), basis(3, 2), basis(0, 2)]) ctx.lineTo(...corner);
    ctx.closePath();
    ctx.fillStyle = '#bbc7ff3b';
    ctx.fill();
    path([origin, basis(0, 2), basis(3, 2), basis(3, 0)], '#d2d8ffba', 1.3);
    path([origin, basis(3, 0)], '#d8e0ff', 2.3);
    path([origin, basis(0, 2)], '#ffcbba', 2.3);
    for (const [point, color] of [[basis(3, 0), '#e4eaff'], [basis(0, 2), '#ffcbba']]) {
      ctx.beginPath();
      ctx.arc(...point, 4, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
    }
  } else if (subject === 'c') {
    ctx.fillStyle = '#101f36b8';
    ctx.beginPath();
    ctx.roundRect(53, 22, 254, 116, 9);
    ctx.fill();
    ctx.strokeStyle = '#b4f0ee45';
    ctx.stroke();
    path([[53, 46], [307, 46]], '#b4f0ee38');
    ctx.fillStyle = '#b4f0ee';
    ctx.fillRect(66, 33, 14, 2);
    ctx.font = '13px Consolas, monospace';
    ctx.fillText('int', 70, 70);
    ctx.fillStyle = '#edf5ff';
    ctx.fillText('sum(int a, int b) {', 99, 70);
    ctx.fillStyle = '#fac5b3';
    ctx.fillText('return', 88, 94);
    ctx.fillStyle = '#edf5ff';
    ctx.fillText('a + b;', 145, 94);
    ctx.fillText('}', 70, 116);
  }
}

function pointLinks(points, active = '') {
  if (!points.length) return '';
  return `<ul class="directory-points">${points.map(point => {
    const title = otherTopicRanks.has(point.id) ? numberedTopicTitle(point.id, point.title) : topicLabel(point.title).replace(/^考点\s*\d+[：:]\s*/, '');
    return `<li><a href="#${point.id}"${point.id === active ? ' aria-current="location"' : ''}>${safe(title)}</a>${pointLinks(point.points, active)}</li>`;
  }).join('')}</ul>`;
}

function sectionLink(section) {
  const title = topicLabel(section.title);
  const [, number, label] = title.match(/^(\d+[.-]\d+)\s+(.+)$/) ?? ['', '', title];
  return `<a class="directory-section-link${number ? '' : ' is-unnumbered'}" href="#${section.id}">${number ? '<span class="directory-number">' + number + '</span>' : ''}<span class="directory-label">${safe(label)}</span></a>`;
}

function directoryChapter(chapter, isOverview) {
  const parts = chapter.title.match(/^(第\s*[0-9一二三四五六七八九十]+\s*章)\s*(.+)$/);
  const title = parts ? `<small class="chapter-folio">${safe(parts[1])}</small> ${safe(parts[2])}` : safe(chapter.title);
  const extras = chapter.extras.length ? `<footer class="directory-extras"><span>练习与速查</span><ul>${
    chapter.extras.map(entry => `<li><a href="#${entry.id}">${safe(topicLabel(entry.title))}</a></li>`).join('')
  }</ul></footer>` : '';
  return `<section class="directory-chapter">
    ${isOverview ? `<header><h2><a href="#${chapter.id}">${title}</a></h2>${chapter.summary ? `<p>${safe(chapter.summary)}</p>` : ''}</header>` : ''}
    <ul class="directory-sections">${chapter.sections.length ? '' : `<li>${row(chapter, '阅读专题')}</li>`}${chapter.sections.map(section => `<li>${sectionLink(section)}
      ${section.points.length ? `<details class="directory-details"><summary aria-label="${safe(topicLabel(section.title))}的小考点">${section.points.length} 个考点</summary>
        ${pointLinks(section.points)}</details>` : ''}</li>`).join('')}</ul>${extras}</section>`;
}

function topicList(group) {
  if (group) {
    const introduction = active.subject.textbook && group.html.trim()
      ? '<section class="article section">' + group.html + '</section>'
      : '';
    return heading(group.title, group.summary, '<p class="breadcrumb"><a href="#topics">复习目录</a></p>') +
      directoryChapter(group, false) + introduction + studyConnections(group);
  }
  const textbook = active.subject.textbook;
  const intro = textbook ? textbook.title : active.subject.textbookOrder ? '《线性代数与几何（第 2 版）》教材顺序' : '';
  const links = textbook?.references ?? (active.subject.textbookOrder
    ? [['overview', '序篇'], ['course-quick-reference', '全课速查'], ['video-index', '视频课程对照']]
    : []);
  const references = links.length ? '<nav class="actions textbook-reference-links" aria-label="复习资料">' +
    links.map(([id, label]) => button(id, label)).join('') + '</nav>' : '';
  return heading('复习目录', intro) + `${references}<div class="directory-overview">${groups.map(chapter => directoryChapter(chapter, true)).join('')}${otherTopicPanel(true)}</div>`;
}

function otherTopicPanel(isOverview) {
  if (!otherTopics.points.length) return isOverview ? '' : '<p class="muted">当前考点都已归入对应小节。</p>';
  return `<section class="directory-chapter directory-other">
    ${isOverview ? '<header><h2><a href="#other-topics">其它考点</a></h2></header>' : ''}
    ${pointLinks(otherTopics.points)}
  </section>`;
}

function readingDirectory(id) {
  const section = sectionByRoute.get(id);
  if (!section?.points.length) return '';
  if (section === otherTopics) {
    const point = otherTopics.points.find(item => item.id === id || item.points.some(child => child.id === id));
    if (!point?.points.length) return '';
    return `<details class="reading-directory"><summary>本考点小节</summary>${pointLinks(point.points, id)}</details>`;
  }
  return `<details class="reading-directory"><summary>本节考点</summary>${pointLinks(section.points, id)}</details>`;
}

function exampleList() {
  const catalog = active.subject.customFacets;
  const scope = active.scopedExamples ? active.exampleSection ?? byId.get(active.exampleChapter) : null;
  const entryLink = (id, label, detail) => `<a class="library-entry" data-collection="${id}" href="#${id}"><span><strong>${label}</strong><small>${safe(detail)}</small></span><span class="library-arrow" aria-hidden="true">↗</span></a>`;
  const sourceLabels = { all:'全部题源', worked:'笔记例题', archive:'历年真题', custom:'自编题' };
  if (examples.some(item => item.source && !item.practiceExample)) sourceLabels.explained = '真题解析';
  const chapters = groups.map(group => `<option value="${group.id}"${active.exampleChapter === group.id ? ' selected' : ''}>${safe(group.title)}</option>`).join('');
  const filters = `<div class="library-fields"><label>关键词<input id="example-query" type="search" value="${safe(active.exampleQuery ?? '')}" placeholder="输入题名、考点、题号或卷号"></label>
    <label>教材章节<select id="example-chapter"><option value="">全部章节</option>${chapters}</select></label>
    <label>复习状态<select id="example-status">${[['','全部状态'],['saved','待复习'],['done','已完成']].map(([k,v]) => `<option value="${k}"${(active.exampleStatus ?? '') === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label></div>
    <div class="library-sources" role="group" aria-label="题源">${Object.entries(sourceLabels).map(([id, label]) => `<button type="button" class="button" data-filter="${id}" aria-pressed="${active.exampleFilter === id}">${label}</button>`).join('')}</div>`;
  const results = '<section id="example-results" class="library-results" tabindex="-1" aria-label="例题列表"></section>';
  if (scope) {
    return heading(active.exampleSection ? '本节例题' : '本章例题', topicLabel(scope.title),
      `<p class="breadcrumb" id="example-scope"><a href="#${safe(scope.id)}">返回考点笔记</a>
        <span aria-hidden="true"> / </span><a href="#examples">全部例题</a></p>`) +
      `<details class="library-panel library-refine"><summary>筛选例题</summary>${filters}</details>` + results;
  }
  return heading('例题库', active.subject.name) + `<nav class="library-entries" aria-label="专题题库">
    ${entryLink('study-review', '考点题型复习', studyReview.count + ' 道例题，按考点讲解')}
    ${examPapers.count ? entryLink('papers', '历年真题', examPapers.count + ' 套原卷') : ''}
    ${entryLink('custom-examples', '自编题', (catalog?.total ?? customExamples.length) + ' 道分级练习')}
  </nav>
  <section class="library-panel" aria-labelledby="library-heading"><h2 id="library-heading">查找例题</h2>${filters}</section>` + results;
}

function normalize(value) {
  return value.normalize('NFKC').toLowerCase().replace(/\s/g, '');
}

const exampleText=new WeakMap();
function matches(entry, query) {
  if(!query.trim())return true;
  const topic = byId.get(entry.topic)?.title ?? '';
  const text = exampleText.get(entry)??normalize(`${entry.id} ${numberedTopicTitle(entry.id, entry.title)} ${topic} ${entry.source ?? ''} ${entry.text ?? ''}`);
  exampleText.set(entry,text);
  return query.trim().split(/\s+/).every(word => text.includes(normalize(word)));
}

function libraryRow(entry) {
  const isPaper = entry.id.startsWith('paper/');
  const kind = {choice:'选择题', fill:'填空题', written:'计算题', calculation:'计算题', proof:'证明题'}[entry.kind];
  const source = isPaper ? '历年真题' : entry.practiceExample ? '原创变式' : entry.difficulty ? '自编题' : entry.source ? '真题解析' : '笔记例题';
  const topic = byId.get(entry.topic);
  const meta = [source, kind, topic ? topicLabel(topic.title) : ''].filter(Boolean).join(' · ');
  const badges = [['saved','待复习'],['done','已完成']].filter(([key]) => state[key].includes(entry.id));
  return `<a class="library-row" href="${hrefFor(entry.id)}"><span class="library-row-copy"><strong>${safe(topicLabel(entry.title))}</strong><small>${levelBadge(entry.difficulty, true)}${safe(meta)}</small></span>
    ${badges.map(([key,label]) => `<span class="row-meta ${key === 'saved' ? 'is-saved' : 'is-done'}">${label}</span>`).join('')}<span class="library-chevron" aria-hidden="true">›</span></a>`;
}

function libraryResults(items, pageIndex, resetButton, paging) {
  const size = 20;
  const pages = Math.ceil(items.length / size);
  const page = Math.max(0, Math.min(pageIndex, pages - 1));
  const reset = `<button class="library-reset" type="button" data-library-reset="${resetButton}">清除筛选</button>`;
  if (!items.length) return `<div class="library-empty"><strong role="status">没有符合条件的题目</strong><p>试试其他关键词，或放宽筛选范围。</p>${reset}</div>`;
  const start = page * size;
  return `<div class="library-count"><p role="status">共 <strong>${items.length}</strong> 道 · 当前 ${start + 1}–${Math.min(start + size, items.length)} 道</p>${resetButton ? reset : ''}</div>
    <div class="library-list">${items.slice(start, start + size).map(libraryRow).join('')}</div>
    ${pages > 1 ? `<nav class="library-pages" aria-label="例题分页"><button type="button" class="button" ${paging}="-1" ${!page ? 'disabled' : ''}>上一页</button><span>${page + 1} / ${pages}</span><button type="button" class="button" ${paging}="1" ${page + 1 === pages ? 'disabled' : ''}>下一页</button></nav>` : ''}`;
}

// Keep native selects and offer an independent clear action for each applied filter.
function syncFilterChips(fields) {
  if (!fields) return;
  let chips = fields.nextElementSibling;
  if (!chips?.classList.contains('filter-chips')) {
    chips = document.createElement('div');
    chips.className = 'filter-chips';
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-label', '已选条件');
    fields.after(chips);
  }
  chips.replaceChildren();
  for (const select of fields.querySelectorAll('select')) {
    if (select.disabled || select.selectedIndex <= 0) continue;
    const chip = document.createElement('button');
    const label = select.selectedOptions[0].textContent;
    chip.type = 'button';
    chip.textContent = label;
    chip.setAttribute('aria-label', '移除筛选条件 ' + label);
    chip.addEventListener('click', () => {
      select.selectedIndex = 0;
      select.dispatchEvent(new Event('change', {bubbles: true}));
      document.getElementById(select.id)?.focus({preventScroll: true});
    });
    chips.append(chip);
  }
}

function renderExampleResults() {
  syncFilterChips(main.querySelector('.library-fields'));
  const query = active.exampleQuery = main.querySelector('#example-query').value;
  const chapter = active.exampleChapter;
  const status = active.exampleStatus;
  const filter = active.exampleFilter;
  const accepts = entry => (!chapter || active.chapterByTopic.get(entry.topic)?.id === chapter) &&
    (!active.exampleSection || sectionByRoute.get(entry.topic) === active.exampleSection) &&
    (!status || state[status].includes(entry.id));
  const notes = examples.filter(entry => accepts(entry) && (
    filter === 'all' || filter === 'custom' && (entry.difficulty || entry.practiceExample) ||
    filter === 'worked' && !entry.difficulty && !entry.practiceExample && !entry.source ||
    filter === 'explained' && entry.source && !entry.practiceExample) && matches(entry, query));
  const papers = filter === 'all' || filter === 'archive' ? examPapers.catalogQuestions(query).filter(accepts) : [];
  const items = [...notes, ...papers];
  const filtered = Boolean(query || chapter || active.exampleSection || status || filter !== 'all');
  main.querySelector('#example-results').innerHTML = libraryResults(items, active.examplePage, filtered ? 'all' : '', 'data-example-page');
  for (const control of main.querySelectorAll('[data-filter]')) control.setAttribute('aria-pressed', control.dataset.filter === filter);
}

function article(entry, id) {
  const isExample = examples.includes(entry) || entry.legacy;
  const section = sectionByRoute.get(id);
  const chapter = section === otherTopics ? otherTopics : groups.find(group => group.id === section?.chapterId);
  const back = isExample ? '<p class="breadcrumb"><a href="#examples">例题库</a>' + (entry.difficulty ? ' / <a href="#custom-examples">自编题</a>' : '') + '</p>' :
    `<p class="breadcrumb"><a href="#topics">复习目录</a>${chapter ? `<span aria-hidden="true"> / </span><a href="#${chapter.id}">${safe(chapter.title)}</a>` : ''}</p>`;
  const previous = examples[examples.indexOf(entry) - 1];
  const next = examples[examples.indexOf(entry) + 1];
  const sectionNotes = section?.id === id ? section.points.map(point => {
    const child = byId.get(point.id);
    return child?.html.trim() ? `<section class="reading-point" data-note="${safe(child.id)}"><h4>${safe(topicLabel(child.title))}</h4>${child.html}</section>` : '';
  }).join('') : '';
  const source = entry.source ? `<p class="muted">${safe(entry.source)}</p>` : '';
  const explanation = entry.answer ? '<h4>答案</h4>' + entry.answer + '<h4>解析</h4>' + entry.solution : entry.solution;
  const content = source + entry.html + sectionNotes + (explanation ? `<details class="worked-solution"><summary>${safe(entry.solutionLabel ?? '查看答案与解析')}</summary>${explanation}</details>` : '');
  const topicLink = entry.topic ? `<p>${button(entry.topic, '回看考点笔记')}</p>` : '';
  const title = heading(numberedTopicTitle(entry.id, entry.title), '', back);
  const badges = entry.difficulty || entry.conceptId ? questionBadges(entry) : '';
  const direct = entry.difficulty && document.getElementById('learn-link')
    ? `<a class="button primary" href="learn.html#course=${active.subject.id}&amp;id=${safe(entry.id)}">直接作答</a>` : '';
  return title + direct + readingDirectory(id) + (content.trim() ? `<article class="article">${badges}${content}${topicLink}</article>` : '') + (isExample ? `<div class="actions article-actions example-actions"><div class="actions"><button type="button" class="button" data-toggle="saved" aria-pressed="${state.saved.includes(entry.id)}">${state.saved.includes(entry.id) ? '已加入待复习' : '加入待复习'}</button><button type="button" class="button" data-toggle="done" aria-pressed="${state.done.includes(entry.id)}">${state.done.includes(entry.id) ? '已完成' : '标记完成'}</button></div><div class="actions">${previous ? button(previous.id, '上一题') : ''}${next ? button(next.id, '下一题') : ''}</div></div>` : studyConnections(chapter, section, entry.id));
}

function quizHub() {
  const { round, history, size } = reviewQuiz;
  const continuing = round && !round.complete;
  const exam = examPractice.latestDraft;
  const summary = continuing ? `已作答 ${round.items.filter(item => item.choice !== null).length} / ${round.items.length} 题` : `每轮最多 ${size} 道单选`;
  const recent = history[0];
  return heading('随堂测验', '', `<p class="breadcrumb">${safe(active.subject.name)}</p>`) +
    `<div class="quiz-hub">
      <a class="quiz-mode quick" href="#quiz-small"><span class="quiz-mode-meta">${summary}</span>
        <h2>随堂小测</h2><p>选好考点后开始答题，每答一题即可查看答案。</p>
        <span class="quiz-mode-go">${continuing ? '继续小测' : '进入小测'} <span aria-hidden="true">→</span></span></a>
      <a class="quiz-mode" href="#quiz-exam"><span class="quiz-mode-meta">${examPractice.paperCount} 套原卷</span>
        <h2>考试自测</h2><p>选一套原卷，或按题型自行组卷。交卷后查看解析。</p>
        <span class="quiz-mode-go">选择试卷 <span aria-hidden="true">→</span></span></a>
    </div><section class="quiz-activity"><h2>练习记录</h2>
      ${exam ? `<a class="quiz-record" href="#quiz-exam/${safe(exam.id)}"><span><strong>${safe(exam.title)}</strong><small>${exam.phase === 'review' ? '待核对' : '作答中'}</small></span><b>继续 →</b></a>` : ''}
      <a class="quiz-record" href="#quiz-history"><span><strong>小测成绩与错题</strong><small>${recent ? `最近一次答对 ${recent.correct} / ${recent.total} 题 · ${new Date(recent.time).toLocaleDateString('zh-CN')}` : '完成第一次小测后可查看成绩'}</small></span><b>${history.length} 次记录 →</b></a>
    </section>`;
}

function quizView(id, filters) {
  const round = reviewQuiz.round;
  const requestedTopic = id === 'quiz-small' && reviewQuiz.topics.includes(filters.get('topic')) ? filters.get('topic') : '';
  const requestedChapter = id === 'quiz-small' && (active.chapterByTopic.get(requestedTopic)?.id ?? filters.get('chapter'));
  const scoped = Boolean(requestedTopic || groups.some(chapter => chapter.id === requestedChapter &&
    reviewQuiz.topics.some(topic => active.chapterByTopic.get(topic)?.id === chapter.id)));
  const settingsRound = scoped ? {
    chapter: requestedChapter, topic: requestedTopic,
    priority: filters.get('priority') === 'missed' ? 'missed' : 'fresh',
  } : round;
  const historyLink = button('quiz-history', '历次成绩');
  const onlineNote = reviewQuiz.storageAvailable ? '' : '<p class="feedback" role="status">浏览器暂时无法保存记录。本次结果关闭页面后可能丢失。</p>';
  const date = value => new Date(value).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });
  const score = record => Math.round(record.correct / record.total * 100);
  const start = label => `<button type="button" class="button primary" data-quiz="start">${label}</button>`;
  const sources = [];
  if (Number(reviewQuiz.hasArchive) + Number(reviewQuiz.hasCustom) + Number(reviewQuiz.hasPractice) > 1) sources.push(['mixed', '混合练习']);
  if (reviewQuiz.hasArchive) sources.push(['archive', '仅历年真题']);
  if (reviewQuiz.hasCustom) sources.push(['custom', '仅自编题']);
  if (!sources.length) sources.push(['mixed', '考点练习']);
  const chapterFilter = active.subject.textbookOrder || active.subject.textbook;
  const quizChapters = new Set(reviewQuiz.topics.map(topic => active.chapterByTopic.get(topic)?.id));
  const settings = `<div class="quiz-settings quiz-filter-grid">
    <label>题源 <select id="small-source">${sources.map(([value,label]) => `<option value="${value}"${settingsRound?.source === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
    <label>自编题难度 <select id="small-level"${settingsRound?.source === 'archive' ? ' disabled' : ''}><option value="0">全部难度</option>${[1, 2, 3].map(level => '<option value="' + level + '"' + (settingsRound?.level === level ? ' selected' : '') + '>L' + level + '（' + reviewQuiz.customCount(level) + ' 道单选）</option>').join('')}</select></label>
    ${chapterFilter ? `<label>教材章节<select id="small-chapter"><option value="">全部章节</option>${groups.map(chapter =>
      `<option value="${safe(chapter.id)}"${settingsRound?.chapter === chapter.id ? ' selected' : ''}${quizChapters.has(chapter.id) ? '' : ' disabled'}>${safe(chapter.title)}${quizChapters.has(chapter.id) ? '' : ' · 暂无小测题'}</option>`).join('')}</select></label>` : ''}
    <label>考点 <select id="small-topic"><option value="">全部考点</option>${(chapterFilter ? [...reviewQuiz.topics].sort(compareTopicOrder) : reviewQuiz.topics).map(id =>
      `<option value="${safe(id)}"${settingsRound?.topic === id ? ' selected' : ''}>${safe(byId.has(id) ? topicLabel(byId.get(id).title) : ({
        other: '其他考点', multivariable: '多元微分', 'one-integral': '一元积分',
        'multiple-integrals': '重积分', 'vector-integrals': '曲线与曲面积分', series: '级数',
      }[id] ?? id))}</option>`).join('')}</select></label>
    <label>抽题偏好 <select id="small-priority"><option value="fresh">优先选最近没做过的题</option>
    <option value="unseen"${settingsRound?.priority === 'unseen' ? ' selected' : ''}>仅限未做题</option>
    <option value="missed"${settingsRound?.priority === 'missed' ? ' selected' : ''}>历史错题优先</option></select></label>
  </div>`;
  const setup = `<section class="quiz-setup"><h2>抽题范围</h2>${settings}
    <div class="quiz-setup-footer"><p id="quiz-selection-message" role="status"></p>${start('开始小测')}</div></section>`;
  const back = '<p class="breadcrumb"><a href="#quiz">随堂测验</a></p>';

  const reviewTarget = item => item.reviewRoute ?? reviewQuiz.question(item.questionId)?.reviewRoute ?? item.examLink ?? item.topic;
  const reviewLink = item => {
    const target = reviewTarget(item);
    const label = target?.startsWith('paper/') ? '查看本题与参考答案' : item.examLink ? '查看整套原卷' :
      item.reviewRoute ? '查看自编题解析' : '回看考点笔记';
    return (target ? button(target, label) : '') +
      (item.topic !== target && byId.has(item.topic) ? button(item.topic, '回看考点笔记') : '');
  };

  if (scoped) {
    const savedDraft = round && !round.complete;
    const resume = savedDraft ? `<p class="muted">上次小测还没交卷。可以接着做，开始新小测会替换上次的草稿。</p>${button('quiz-small', '继续上次小测')}` : '';
    const origin = requestedTopic || requestedChapter;
    const topic = byId.get(origin);
    return heading('随堂小测', topic ? topicLabel(topic.title) : '', back) + onlineNote +
      (topic ? `<div class="actions">${button(origin, '回看考点笔记')}</div>` : '') + setup + resume;
  }

  if (id === 'quiz-history') {
    const history = reviewQuiz.history;
    const otherBook=cReviewPath?`<p>这里只统计随堂小测。<a href="learn.html#course=${active.subject.id}&amp;wrong=1">查看专项错题</a></p>`:'';
    if (!history.length) return heading('小测成绩与错题')+otherBook + `<section class="article">${onlineNote}<p>交卷后，可以在这里查看得分、错题和对应考点。</p>${button('quiz-small', '返回随堂小测', 'primary')}</section>`;
    const concepts = new Map();
    for (const record of history) {
      for (const item of record.missed) {
        const key = item.topic + ':' + item.title;
        const previous = concepts.get(key);
        concepts.set(key, { ...item, count: (previous?.count ?? 0) + 1 });
      }
    }
    const missed = [...concepts.values()].sort((a, b) => b.count - a.count || a.title.localeCompare(b.title, 'zh-CN'));
    const totals = { practice: [0, 0], archive: [0, 0], L1: [0, 0], L2: [0, 0], L3: [0, 0] };
    for (const record of history) {
      for (const [key, stat] of Object.entries(record.breakdown ?? {})) {
        if (!Object.hasOwn(totals, key)) continue;
        totals[key][0] += stat.correct;
        totals[key][1] += stat.total;
      }
    }
    const stats = Object.entries(totals).filter(([, [, total]]) => total).map(([key, [correct, total]]) =>
      `<li>${key === 'archive' ? '历年真题' : key === 'practice' ? '考点练习' : '自编题 ' + key} · 答对 ${correct} / ${total} 题 · 正确率 ${Math.round(correct / total * 100)}%</li>`);
    return heading('历次成绩', `共完成 ${history.length} 轮，最高 ${history.reduce((best, record) => Math.max(best, score(record)), 0)} 分。`) + otherBook + onlineNote + `
      <section class="row-list" aria-label="测验成绩">${history.map(record => row({
        id: 'quiz-result/' + record.id, title: date(record.time),
      }, `${score(record)} 分 · 答对 ${record.correct}/${record.total}`)).join('')}</section>
      ${stats.length ? '<section class="section"><h2>按题源和难度统计</h2><ul>' + stats.join('') + '</ul></section>' : ''}
      <section class="section"><h2>历次错题</h2>${missed.length ? `<div class="row-list">${missed.map(item => row({
        id: reviewTarget(item), title: item.title,
      }, `错 ${item.count} 次`)).join('')}</div>` : '<p class="muted">已完成的小测中没有错题。</p>'}</section>
      <div class="actions article-actions">${button('quiz-small', '返回随堂小测')}</div>`;
  }

  if (id.startsWith('quiz-result/') || round?.complete) {
    const record = reviewQuiz.record(id.startsWith('quiz-result/') ? id.slice('quiz-result/'.length) : round.id);
    if (!record) return heading('小测结果') + `<section class="article"><p>当前浏览器没有保存这次小测的成绩。</p>${historyLink}</section>`;
    return heading('小测结果', '', back) +
      `<section class="quiz-score-summary"><div><small>本轮得分</small><p><strong>${score(record)}</strong> 分</p></div>
        <div><strong>答对 ${record.correct} / ${record.total} 题</strong><small>${date(record.time)}</small></div></section>` +
      `<section class="article">${onlineNote}${record.missed.length ? `<h2>本次错题</h2>${record.missed.map(item => {
        const custom = item.reviewRoute ? reviewQuiz.question(item.reviewRoute) : null;
        return `<details class="quiz-mistake"><summary>第 ${item.number} 题 · ${safe(item.title)}</summary>${custom?.prompt ?? `<p>${safe(item.prompt)}</p>`}${item.promptImage ? paperImage(item.promptImage, '原题') : ''}
        <div class="quiz-answer-comparison"><div><strong>你的答案</strong><div>${custom?.options[item.chosen]?.html ?? safe(item.chosen)}</div></div>
          <div><strong>正确答案</strong><div>${custom?.options[item.correct]?.html ?? safe(item.correct)}</div></div></div>
        <p>${safe(item.feedback)}</p><div class="actions">${reviewLink(item)}${reviewQuiz.topics.includes(item.topic) ?
          button(scopedRoute('quiz-small', { topic: item.topic, priority: 'missed' }), '重练该考点') : ''}</div></details>`;
      }).join('')}` : '<p>本轮全部答对。</p>'}
        <div class="actions article-actions">${id === 'quiz-small' ? '' : button('quiz-small', '返回随堂小测')}${historyLink}</div>
      </section>` + (id === 'quiz-small' ? setup : '');
  }

  if (!reviewQuiz.count) return heading('随堂小测', '', back) + '<p>本科目暂未收录小测题。</p>' + button('topics', '查看考点笔记');
  if (!round) {
    return heading('随堂小测', `共 ${reviewQuiz.count} 道单选题 · 每轮最多 ${reviewQuiz.size} 题 · 百分制`, back) +
      onlineNote + setup + `<p class="quiz-secondary">${historyLink}</p>`;
  }

  const entry = round.items[round.index];
  const item = reviewQuiz.question(entry.questionId);
  const answered = entry.choice !== null;
  const answeredCount = round.items.filter(question => question.choice !== null).length;
  const correct = entry.order[entry.choice] === item.answer;
  const last = round.index === round.items.length - 1;
  const answerLetter = 'ABCDE'[entry.order.indexOf(item.answer)];
  return heading('随堂小测', '', back) +
    `<article class="article quiz-round">${onlineNote}<div class="quiz-round-meta"><strong>第 ${round.index + 1} / ${round.items.length} 题</strong>
      <span>已答 ${answeredCount} 题</span></div><progress class="quiz-progress" value="${answeredCount}" max="${round.items.length}" aria-label="本轮已答题数"></progress>
    <div class="quiz-question-body">${item.promptImage ? `<p class="muted">${safe(item.title)}</p>${paperImage(item.promptImage, item.title + '原题')}` :
      item.custom ? questionBadges(item) + item.prompt : `<p class="muted">${safe(item.title)}</p><h2>${safe(item.prompt)}</h2>`}</div>
    <div class="quiz-options${item.promptImage ? ' quiz-image-options' : ''}">${entry.order.map((index, position) => {
      const style = answered && index === item.answer ? 'correct' : answered && position === entry.choice ? 'wrong' : '';
      const label = item.custom ? item.options[index].html.replace(/^<p>|<\/p>\s*$/g, '') : safe(item.options[index]);
      return `<button type="button" data-option="${position}" class="button option ${style}" ${answered ? 'disabled' : ''}><b>${'ABCDE'[position]}</b>${item.promptImage ? '' : `<span>${label}</span>`}${style ? `<small>${style === 'correct' ? '正确' : '你选的'}</small>` : ''}</button>`;
    }).join('')}</div><div class="feedback" aria-live="polite">${answered ? `<strong>${correct ? '答对了。' : '正确答案是 ' + answerLetter + '。'}</strong> ${safe(item.feedback)} ${item.custom || item.answerImage ? `<details><summary>查看本题解析</summary>${item.custom ? item.solution : paperImage(item.answerImage, '原卷参考答案')}</details>` : ''}<div class="actions">${reviewLink(item)}</div>` : ''}</div>
    <div class="actions quiz-actions">${round.index > 0 ? '<button type="button" class="button" data-quiz="previous">上一题</button>' : ''}
      <button type="button" class="button primary" data-quiz="${last ? 'submit' : 'next'}" ${answered ? '' : 'disabled'}>${last ? '交卷并查看结果' : '下一题'}</button></div></article>
      <details class="quiz-new-round"><summary>重新选题</summary><p>开始新一轮后会替换这份未交卷的草稿。</p>${setup}</details>`;
}

function customExampleList() {
  const filters = active.customFilters ??= {};
  const bank = active.subject.customFacets;
  const kinds = { choice:'单选题', fill:'填空题', written:'综合计算', proof:'证明题' };
  const variants = examples.filter(item => item.practiceExample);
  const choices = (key, label, options) => `<label>${label}<select id="custom-${key}"><option value="">全部</option>${options.map(([value, title]) =>
    `<option value="${safe(value)}"${String(value) === filters[key] ? ' selected' : ''}>${safe(title)}</option>`).join('')}</select></label>`;
  const quantity = (name, counts, key) => counts?.[key] == null ? name : name + '（' + counts[key] + '）';
  const topics = [...new Set([...customExamples, ...variants].map(item => item.topic))].filter(id => byId.has(id))
    .sort(compareTopicOrder).map(id => [id, topicLabel(byId.get(id).title)]);
  return heading('自编题', (bank?.total ?? customExamples.length) + ' 道分级练习' + (variants.length ? ' · ' + variants.length + ' 道原创变式' : ''), '<p class="breadcrumb"><a href="#examples">例题库</a></p>') +
    `<section class="library-panel" aria-label="自编题筛选"><div class="library-fields custom-fields">
    <label>关键词<input id="custom-query" type="search" value="${safe(filters.query ?? '')}" placeholder="输入题名、题号或考点"></label>
    ${choices('chapter', '教材章节', groups.map(chapter => [chapter.id, chapter.title]))}
    ${choices('topic', '考点', topics)}
    ${choices('level', '难度', ['L1 真题基准','L2 真题进阶','L3 拔高冲刺'].map((name,index) => [index + 1,quantity(name,bank?.levels,index + 1)]))}
    ${choices('type', '题型', [...Object.entries(kinds).map(([key,name]) => [key,quantity(name,bank?.kinds,key)]), ...(variants.length ? [['variant','原创变式']] : [])])}
    </div></section><div id="custom-results" class="library-results"></div>`;
}

function filterCustomExamples() {
  const filters = active.customFilters;
  for (const key of ['query','chapter','topic','level','type']) filters[key] = main.querySelector('#custom-' + key).value;
  const topics = main.querySelector('#custom-topic');
  for (const option of topics.options) {
    option.hidden = Boolean(filters.chapter && option.value && active.chapterByTopic.get(option.value)?.id !== filters.chapter);
    option.disabled = option.hidden;
  }
  if (topics.selectedOptions[0]?.disabled) filters.topic = topics.value = '';
  syncFilterChips(topics.closest('.library-fields'));
  const items = examples.filter(item => (item.difficulty || item.practiceExample) &&
    (!filters.level || item.difficulty?.startsWith('L' + filters.level)) &&
    (!filters.type || (item.practiceExample ? 'variant' : item.kind) === filters.type) &&
    (!filters.topic || item.topic === filters.topic) &&
    (!filters.chapter || active.chapterByTopic.get(item.topic)?.id === filters.chapter) && matches(item, filters.query));
  main.querySelector('#custom-results').innerHTML = libraryResults(items, active.customPage ?? 0,
    Object.values(filters).some(Boolean) ? 'custom' : '', 'data-custom-page');
}

function readRoute() {
  const value = location.hash.slice(1);
  const delimiter = value.indexOf('?');
  const filters = new URLSearchParams(delimiter < 0 ? '' : value.slice(delimiter + 1));
  let hash = delimiter < 0 ? value : value.slice(0, delimiter);
  try { hash = decodeURIComponent(hash); } catch {}
  const [first, ...rest] = hash.split('/');
  if (contexts.has(first)) return { subject: first, route: rest.join('/') || 'topics', filters };
  return { subject: defaultSubject, route: hash || 'home', filters };
}

function emptyPaperPage(title) {
  return heading(title, active.subject.name) + '<section class="article"><p>本科目暂未收录历年真题 PDF 或整套试卷。</p>' +
    '<div class="actions">' + button('quiz-small', '做随堂小测', 'primary') + button('examples', '打开例题库') + '</div></section>';
}

// Add a tab stop only when the reading area can actually scroll.
const scrollRegions = new ResizeObserver(entries => {
  for (const {target} of entries) {
    // A math italic can overhang its advance width by a few pixels.
    const tolerance = target.classList.contains('katex') ? 4 : 1;
    if (target.clientWidth && target.scrollWidth > target.clientWidth + tolerance) {
      target.tabIndex = 0;
      const label = target.matches('.math-scroll, .katex') ? '公式' :
        target.classList.contains('exam-scan') ? '原卷题面' : '表格';
      target.setAttribute('aria-label', '横向滚动查看' + label);
      target.setAttribute('role', 'region');
    } else {
      target.removeAttribute('tabindex');
      target.removeAttribute('aria-label');
      target.removeAttribute('role');
    }
  }
});

const visibleRegions=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
    if(isIntersecting&&target.isConnected)scrollRegions.observe(target);
    else scrollRegions.unobserve(target);
  }
},{rootMargin:'500px'});
const reader = createReader(main, layout);
const routes=globalThis.courseRoutes;
let routeTicket=0;
function prepareRoute(id,hash){
  const ctx=contexts.get(id);
  if(ctx.subject.pending)return loadCourse(id);
  if(!routes)return;
  const r=routes[id], [page,target]=hash.split('/');
  const tasks=[];
  function need(file,apply){
    if(!file||ctx.ready.has(file))return;
    tasks.push(reviewAsset(file).then(data=>{
      if(ctx.ready.has(file))return;
      apply?.(data);
      ctx.ready.add(file);
    }));
  }
  const attach=(key,module)=>{
    ctx[key]=module;
    module.bind(main,()=>active===ctx);
  };
  function hydrate(items){
    for(const q of items){
      ctx.fullQuestions??=new Map();
      ctx.fullQuestions.set(q.id,q);
      const entry=ctx.byId.get(q.id);
      Object.assign(entry,{html:q.prompt+q.choicesHtml,text:q.text,
        solution:'<h4>答案</h4>'+q.answer+'<h4>解析</h4>'+q.solution+q.feedbackHtml});
      const item=ctx.quiz.question?.(q.id);
      if(item?.custom)Object.assign(item,q,{answer:0});
    }
  }
  function loadPaper(data){
    Object.assign(ctx.library.archiveSolutions,data.solutions);
    if(data.questions)ctx.library.paperSuites.find(p=>p.id===data.paperId).questions=data.questions;
  }
  const fill=entries=>{
    for(const n of entries){
      Object.assign(ctx.byId.get(n.id),n);
      const group=ctx.groups.find(g=>g.id===n.id);
      if(group)group.html=n.html;
    }
  };
  if(['study-review','example-topics','worked-library'].includes(page)){
    if(!ctx.flow.view){
      need(r.review,data=>{ctx.review=data;});
      const pieces=ctx.notes.filter(n=>n.id==='example-topics'||(!n.difficulty&&ctx.examples.includes(n))).map(n=>n.piece);
      for(const piece of new Set(pieces))need(ctx.subject.noteFiles[piece],fill);
      if(!tasks.length)attach('flow',createStudyReview({...ctx.subject,...ctx.review},ctx.examples,ctx.byId,ctx.chapterByTopic));
    }
  }else if(['examples','worked-examples','custom-examples','papers','paper'].includes(page)){
    if(!page.startsWith('paper'))need(r.examples,entries=>{
      for(const [key,text] of entries)ctx.byId.get(key).text=text;
    });
    if(page!=='custom-examples')need(r.papers,data=>{
      ctx.library={...ctx.subject,...data,archiveSolutions:{}};
      attach('papers',createExamPapers(ctx.library));
    });
    if(page==='paper'){
      need(r.answers);
      if(ctx.library&&Object.hasOwn(ctx.library.paperFiles,target))need(ctx.library.paperFiles[target],loadPaper);
    }
  }else if(page.startsWith('quiz')){
    need(r.quiz,data=>{
      ctx.mathFiles=ctx.subject.mathFiles;
      ctx.quiz=createReviewQuiz({...ctx.subject,...data},ctx.chapterByTopic);
      for(const file of new Set(Object.values(ctx.mathFiles)))ctx.ready.delete(file);
    });
    if(page==='quiz-exam'){
      if(target&&!target.startsWith('compose-'))need(r.answers);
      need(r.papers,data=>{
        ctx.library={...ctx.subject,...data,archiveSolutions:{}};
        attach('papers',createExamPapers(ctx.library));
      });
      if(ctx.library&&ctx.mathFiles){
        need(r.exam,bank=>{
          ctx.library.customQuizBank=bank;
          ctx.library.questionData=key=>ctx.fullQuestions?.get(key);
          attach('exams',createExamPractice(ctx.library,ctx.chapterByTopic,ctx.quiz));
        });
        if(ctx.exams.prepare&&target){
          for(const key of ctx.exams.prepare(target)){
            if(Object.hasOwn(ctx.mathFiles,key))need(ctx.mathFiles[key],hydrate);
            else{
              const paper=key.split(':')[0].replace(/^archive-/,'');
              if(Object.hasOwn(ctx.library.paperFiles,paper))need(ctx.library.paperFiles[paper],loadPaper);
            }
          }
          if(!tasks.length)ctx.exams.restore(target);
        }
      }
    }else if(ctx.mathFiles&&['quiz-small','quiz-major','quiz-result'].includes(page)){
      const round=ctx.quiz.round;
      const items=(page==='quiz-result'||round?.complete)?ctx.quiz.record(target??round?.id)?.missed:round?.items;
      const files=new Set(items?.map(item=>ctx.mathFiles[item.questionId??item.reviewRoute]));
      for(const file of files)if(typeof file==='string')need(file,hydrate);
    }
  }else{
    if(Object.hasOwn(ctx.subject.mathFiles,page))need(ctx.subject.mathFiles[page],hydrate);
    const section=ctx.sectionByRoute.get(page);
    const keys=[page,...(section?.id===page?section.points.map(p=>p.id):[])];
    for(const file of new Set(keys.map(k=>ctx.subject.noteFiles[ctx.byId.get(k)?.piece])))need(file,fill);
  }
  if(tasks.length)return Promise.all(tasks);
}

function route(resetScroll = true) {
  visibleRegions.disconnect();
  scrollRegions.disconnect();
  const { subject, route: hash, filters } = readRoute();
  const ticket=++routeTicket;
  const wait=hash!=='home'&&prepareRoute(subject,hash);
  if(wait){
    main.setAttribute('aria-busy','true');
    main.textContent='正在载入'+contexts.get(subject).subject.name+'…';
    wait.then(()=>{if(ticket===routeTicket)route(resetScroll);}).catch(e=>{
      if(ticket!==routeTicket)return;
      main.removeAttribute('aria-busy');
      console.error(e);
      main.innerHTML='<p role="alert">载入失败，请检查离线包是否完整。</p><button class="button">重新载入</button>';
      main.querySelector('button').onclick=()=>route(resetScroll);
    });
    return;
  }
  main.removeAttribute('aria-busy');
  activate(subject);
  const id = hash === 'worked-examples' ? 'examples' : hash === 'quiz-major' ? 'quiz-small' : hash || 'home';
  const topicRoute = id.match(/^([\w-]+)\/(point-\d+)$/);
  const reviewRoute = (['example-topics', 'worked-library'].includes(id) ? 'study-review' : id)
    .match(/^study-review(?:\/([\w-]+))?$/);
  const entry = byId.get(topicRoute?.[1] ?? id);
  const group = groups.find(item => item.id === id);
  const isQuiz = id === 'quiz' || id === 'quiz-small' || id === 'quiz-history' || id.startsWith('quiz-result/');
  const examRoute = id.match(/^quiz-exam(?:\/([\w-]+))?$/);
  const isPaper = id === 'papers' || id.startsWith('paper/');
  const tab = isQuiz || examRoute ? 'quiz' : isPaper || reviewRoute || id === 'examples' || id === 'custom-examples' || id === 'worked-library' ||
    examples.includes(entry) || entry?.legacy || indexes.includes(id) ? 'examples' :
    id === 'topics' || id === otherTopics.id || entry ? 'topics' : 'home';
  coursePicker.querySelector('.current-subject').textContent = active.subject.name;
  const routeName = id.split('/')[0];
  const shared = ['quiz-small', 'quiz-exam', 'quiz-history', 'custom-examples', 'study-review', 'papers'];
  const target = shared.includes(routeName) ? routeName : tab === 'home' ? 'topics' : tab;
  for (const link of courseLinks) {
    if (contexts.has(link.dataset.subject)) link.href = hrefFor(target, link.dataset.subject);
    if (link.dataset.subject === subject) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
  topicSidebar.hidden = tab !== 'topics';
  exampleSidebar.hidden = tab !== 'examples';
  sidebar.hidden = topicSidebar.hidden && exampleSidebar.hidden;
  directoryToggle.hidden = sidebar.hidden;
  directoryToggle.textContent = tab === 'examples' ? '题目索引' : '复习目录';
  if (resetScroll) setDirectory(false);
  layout.classList.toggle('is-reading', tab === 'topics' && Boolean(entry) && !group);
  layout.dataset.tab = tab;
  layout.dataset.course = subject;
  layout.classList.toggle('layout-wide', sidebar.hidden);
  layout.classList.toggle('layout-study', Boolean(reviewRoute));
  for (const link of document.querySelectorAll('[data-tab]')) {
    link.href = hrefFor(link.dataset.tab);
    if (link.dataset.tab === tab) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const learnLink = document.getElementById('learn-link');
  if (learnLink) learnLink.href = 'learn.html#course=' + subject;
  const currentSection = sectionByRoute.get(id);
  const sectionId = currentSection?.id;
  for (const link of document.querySelectorAll('.sidebar a')) {
    if (link.hash === hrefFor(id) || (isPaper && link.hash === hrefFor('papers')) ||
        (entry?.difficulty && link.hash === hrefFor('custom-examples')) || (sectionId && link.hash === hrefFor(sectionId)) ||
        (reviewRoute && link.hash === hrefFor('study-review'))) {
      link.setAttribute('aria-current', link.hash === hrefFor(id) ? 'page' : 'location');
      const section = link.closest('details');
      if (section) section.open = true;
    } else link.removeAttribute('aria-current');
  }
  for (const chapter of document.querySelectorAll('#chapter-nav > details')) {
    if (chapter.dataset.chapter === id || chapter.dataset.chapter === currentSection?.chapterId || (id === 'topics' && !document.querySelector('#chapter-nav > details[open]'))) chapter.open = true;
  }
  if (id === 'quiz') main.innerHTML = quizHub();
  else if (examRoute) main.innerHTML = examPractice.available ? examPractice.view(examRoute[1]) : emptyPaperPage('考试自测');
  else if (isQuiz) main.innerHTML = quizView(id, filters);
  else if (isPaper) {
    main.innerHTML = examPapers.count ? examPapers.view(id) : emptyPaperPage('历年真题');
    if (examPapers.count) examPapers.renderList();
  }
  else if (reviewRoute) main.innerHTML = studyReview.view(reviewRoute[1]);
  else if (id === 'custom-examples') { main.innerHTML = customExampleList(); filterCustomExamples(); }
  else if (id === 'examples') {
    if (resetScroll) {
      const section = sectionByRoute.get(filters.get('section'));
      const chapter = section?.chapterId ?? filters.get('chapter');
      active.exampleSection = section === otherTopics ? undefined : section;
      if (groups.some(group => group.id === chapter)) {
        Object.assign(active, { exampleQuery: '', exampleChapter: chapter, exampleStatus: '', examplePage: 0, exampleFilter: 'all' });
        active.scopedExamples = true;
      } else if (active.scopedExamples) {
        Object.assign(active, { exampleQuery: '', exampleChapter: '', exampleStatus: '', examplePage: 0, exampleFilter: 'all' });
        active.scopedExamples = false;
      }
    }
    main.innerHTML = exampleList();
    renderExampleResults();
  }
  else if (id === 'topics' || group?.sections.length) main.innerHTML = topicList(group);
  else if (id === otherTopics.id) main.innerHTML = heading(otherTopics.title, '', '<p class="breadcrumb"><a href="#topics">复习目录</a></p>') + otherTopicPanel(false);
  else if (entry) {
    state.recent = [entry.id, ...state.recent.filter(key => key !== entry.id)].slice(0, 6);
    persist();
    main.innerHTML = article(entry, id);
  }
  else { main.innerHTML = home(); drawCourseCovers(); }
  syncSmallQuizTopics();
  const composer = main.querySelector('#exam-compose');
  if (composer) examPractice.refreshComposer(composer);
  scopeLinks(main);
  for (const scan of main.querySelectorAll('.exam-scan')) visibleRegions.observe(scan);
  for (const formula of main.querySelectorAll('.katex-display')) {
    const wrap = document.createElement('div');
    wrap.className = 'math-scroll';
    formula.before(wrap); wrap.append(formula);
    visibleRegions.observe(wrap);
  }
  for (const inline of main.querySelectorAll(':not(.katex-display) > .katex')) {
    if (!inline.closest('table, button, a')) visibleRegions.observe(inline);
  }
  for (const table of main.querySelectorAll('table')) {
    const wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    table.before(wrap); wrap.append(table);
    visibleRegions.observe(wrap);
  }
  reader.update(entry ? hrefFor(entry.id) : '');
  document.title = id === 'home' ? siteName : (main.querySelector('h1')?.textContent ?? active.subject.name) + ' · ' + siteName;
  if (resetScroll) {
    window.scrollTo(0, 0);
    if (id === 'examples' && active.scopedExamples) {
      const results = main.querySelector('#example-results');
      const first = results.querySelector('.library-row, .library-empty');
      if (first?.getBoundingClientRect().bottom > innerHeight) results.scrollIntoView();
    }
    if (topicRoute && sectionByRoute.has(id)) document.getElementById(topicRoute[2])?.scrollIntoView();
    else if (filters.has('point')) reader.jump(filters.get('point'));
    if (reviewRoute) studyReview.position(reviewRoute[1]);
    if (isPaper) document.getElementById('suite-question-' + id.split('/')[2])?.scrollIntoView();
  }
}

let searchEntries = [];
let searchShown = 0;
const searchMore = document.querySelector('#search-more');
function showSearchPage() {
  const batch = searchEntries.slice(searchShown, searchShown + 16);
  searchResults.insertAdjacentHTML('beforeend', batch.map(({entry,context}) =>
    row(entry, (context.subject.badge??routes?.[context.subject.id].badge) + ' · ' + (context.examples.some(item=>item.id===entry.id) ? '例题' :
      entry.id.startsWith('study-review/') ? '题型' : entry.id.startsWith('paper/') ? '历年真题' : '笔记'), context.subject.id)
  ).join(''));
  searchShown += batch.length;
  searchMore.hidden = searchShown >= searchEntries.length;
  document.querySelector('#search-count').textContent = !search.value.trim() ? '按章节浏览' :
    !searchEntries.length ? '没有找到结果。可以换一个关键词，也可以输入题号或章节名。' :
    '找到 ' + searchEntries.length + ' 项' + (searchMore.hidden ? '' : '，已显示 ' + searchShown + ' 项');
}
searchMore.addEventListener('click', () => {
  const previous = searchResults.lastElementChild;
  showSearchPage();
  previous?.nextElementSibling?.focus();
});
let searchTicket=0,searchTimer,composing=false;
async function updateSearch() {
  clearTimeout(searchTimer);
  const ticket=++searchTicket;
  const ids=searchScope.value==='all'?[...contexts.keys()]:[readRoute().subject];
  const query=search.value.trim(),keyword=normalize(query);
  searchEntries=[];
  searchResults.replaceChildren();
  searchMore.hidden=true;
  document.querySelector('#search-count').textContent='';

  try{
    await Promise.all(ids.map(async id=>{
      if(!routes)return loadCourse(id);
      if(query){
        const index=await reviewAsset(routes[id].search);
        contexts.get(id).searchIndex=index;
      }
    }));
  }catch{
    if(ticket===searchTicket){
      searchResults.innerHTML='<p>搜索索引加载失败。</p><button class="button">重试</button>';
      searchResults.querySelector('button').onclick=updateSearch;
    }
    return;
  }
  if(ticket!==searchTicket)return;
  const tokens=query.split(/\s+/).map(normalize);
  const select=items=>items.filter(([, ,text])=>tokens.every(t=>text.includes(t))).map(([id,title])=>({id,title}));
  const bySubject = ids.map(id => {
    const context=contexts.get(id),index=context.searchIndex;
    const entries=!query?(context.subject.pending?routes[id].shortcuts.slice():context.groups.slice(0,3)):index?[
      ...select(index.types),...index.notes.filter(([, ,text])=>text.includes(keyword)).map(([id,title])=>({id,title})),
      ...select(index.papers)
    ]:[
      ...context.flow.search(query),
      ...context.notes.filter(item=>!item.legacy&&item.id!=='study-navigation'&&normalize(item.id+' '+item.title+' '+item.text).includes(keyword)),
      ...context.papers.findQuestions(query)
    ];
    if (query && context.otherTopics.points.length && normalize(context.otherTopics.title).includes(normalize(query.replace('其他','其它')))) {
      entries.unshift(context.otherTopics);
    }
    return entries.map(entry => ({entry, context,
      titleMatch: keyword && normalize(entry.id) === keyword ? 2 :
        keyword && normalize(entry.title).includes(keyword) ? 1 : 0})).sort((a,b) => b.titleMatch - a.titleMatch);
  });
  searchEntries = [];
  for (let i = 0; bySubject.some(items => items.length > i); i++) {
    for (const items of bySubject) if (items[i]) searchEntries.push(items[i]);
  }
  searchEntries.sort((a,b) => b.titleMatch - a.titleMatch);
  searchResults.replaceChildren();
  searchShown = 0;
  showSearchPage();
}

function openSearch() {
  updateSearch();
  dialog.showModal();
  search.focus();
}

function renderSidebars() {
  document.querySelector('#topic-sidebar .directory-home').href = hrefFor('topics');
  document.querySelector('#chapter-nav').innerHTML = groups.map(chapter => `<details class="side-chapter" name="review-directory" data-chapter="${chapter.id}">
  <summary>${safe(chapter.title)}</summary>
  <div class="side-chapter-body">${chapter.sections.length ? chapter.sections.map(sectionLink).join('') : `<a href="#${chapter.id}">阅读专题</a>`}
    ${chapter.extras.length ? `<details class="side-extras"><summary>练习与速查</summary>${chapter.extras.map(sectionLink).join('')}</details>` : ''}
  </div>
</details>`).join('') + (otherTopics.points.length ? `<details class="side-chapter" name="review-directory" data-chapter="${otherTopics.id}">
  <summary>其它考点</summary>
  <div class="side-chapter-body"><a href="#${otherTopics.id}">查看全部</a>${pointLinks(otherTopics.points)}</div>
</details>` : '');
  document.querySelector('#index-nav').innerHTML = '<a href="#examples">全部例题</a>' + (examPapers.count ? '<a href="#papers">历年真题</a>' : '') +
    '<a href="#study-review">考点题型复习</a><a href="#custom-examples">自编题</a>' +
    indexes.filter(id => id !== 'example-topics').map(id => byId.get(id)).filter(Boolean).map(entry => `<a href="#${entry.id}">${safe(entry.title)}</a>`).join('');
  scopeLinks(sidebar);
}

searchScope.addEventListener('change', updateSearch);
document.querySelector('#skip-main').addEventListener('click', event => {
  event.preventDefault(); main.focus();
});
document.querySelector('.search-open').addEventListener('click', openSearch);

document.querySelector('#search-close').addEventListener('click', () => dialog.close());
search.addEventListener('compositionstart',()=>{composing=true;++searchTicket;clearTimeout(searchTimer);});
search.addEventListener('compositionend',()=>{composing=false;updateSearch();});
search.addEventListener('input',event=>{
  ++searchTicket;
  clearTimeout(searchTimer);
  searchResults.replaceChildren();
  searchMore.hidden=true;
  if(!composing&&!event.isComposing){
    if(search.value.trim())searchTimer=setTimeout(updateSearch,90);
    else updateSearch();
  }
});
search.addEventListener('keydown', event => {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === 'Enter'){
    event.preventDefault();
    const pending=updateSearch(),ticket=searchTicket;
    pending.then(()=>{if(ticket===searchTicket&&dialog.open)searchResults.querySelector('a')?.click();});
  }
  if (event.key === 'ArrowDown' && searchResults.firstElementChild) {
    event.preventDefault(); searchResults.firstElementChild.focus();
  }
});
dialog.addEventListener('click', event => {
  const rect = dialog.getBoundingClientRect();
  if (event.target.closest('a') || (event.target === dialog && (event.clientX < rect.left ||
      event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom))) dialog.close();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !document.querySelector('dialog[open]') && directoryToggle.offsetWidth && directoryToggle.getAttribute('aria-expanded') === 'true') {
    setDirectory(false); directoryToggle.focus();
  }
  if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !document.querySelector('dialog[open]') && !event.target.closest('input, textarea, select, [contenteditable]')) {
    event.preventDefault(); openSearch();
  }
});
main.addEventListener('input', event => {
  if (event.target.id === 'custom-query') { active.customPage = 0; filterCustomExamples(); }
  if (event.target.id === 'example-query') { active.examplePage = 0; renderExampleResults(); }
});
function syncSmallQuizTopics() {
  const chapter = main.querySelector('#small-chapter')?.value;
  const topics = main.querySelector('#small-topic');
  if (!topics) return;
  for (const option of topics.options) {
    option.hidden = Boolean(chapter && option.value && active.chapterByTopic.get(option.value)?.id !== chapter);
    option.disabled = option.hidden;
  }
  if (topics.selectedOptions[0]?.disabled) topics.value = '';
  const source = main.querySelector('#small-source');
  const level = main.querySelector('#small-level');
  level.disabled = source.value === 'archive' || !reviewQuiz.hasCustom;
  syncFilterChips(topics.closest('.quiz-filter-grid'));
  const count = reviewQuiz.availableCount(source.value, Number(level.value), topics.value,
    main.querySelector('#small-priority').value, chapter ?? '');
  const start = main.querySelector('[data-quiz="start"]');
  start.disabled = !count;
  start.textContent = count ? `开始小测（${Math.min(count, reviewQuiz.size)} 题）` : '开始小测';
  main.querySelector('#quiz-selection-message').textContent = count ? `可选 ${count} 道单选题` : '没有符合条件的题目。试试其他章节，或将难度设为“全部难度”。';
}

main.addEventListener('change', event => {
  if (event.target.closest('.quiz-filter-grid')) syncSmallQuizTopics();
  if (event.target.id === 'example-status') { active.exampleStatus = event.target.value; active.examplePage = 0; renderExampleResults(); }
  if (event.target.id === 'example-chapter') {
    const wasScoped = active.scopedExamples;
    active.exampleChapter = event.target.value;
    active.examplePage = 0;
    active.exampleSection = undefined;
    active.scopedExamples = false;
    if (location.hash.includes('?')) history.replaceState(null, '', hrefFor('examples'));
    if (wasScoped) {
      main.innerHTML = exampleList();
      scopeLinks(main);
      main.querySelector('#example-chapter').focus({ preventScroll: true });
    }
    renderExampleResults();
  }
  if (event.target.matches('#custom-level, #custom-topic, #custom-type, #custom-chapter')) { active.customPage = 0; filterCustomExamples(); }
});
main.addEventListener('click', event => {
  const target = event.target.closest('button');
  if (!target) return;
  const { filter, toggle, option, examplePage, quiz: action } = target.dataset;
  if (target.hasAttribute('data-archive-zoom')) {
    const dialog = document.querySelector('#archive-image-dialog');
    const image = target.querySelector('img').cloneNode();
    image.loading = 'eager';
    dialog.querySelector('h2').textContent = image.alt;
    dialog.querySelector('.archive-image-viewport').replaceChildren(image);
    dialog.showModal();
  }
  if (target.hasAttribute('data-library-reset')) {
    if (main.querySelector('#custom-results')) {
      active.customFilters = {}; active.customPage = 0;
      main.innerHTML = customExampleList(); filterCustomExamples(); scopeLinks(main);
      main.querySelector('#custom-query').focus();
    } else {
      active.exampleQuery = ''; active.exampleChapter = ''; active.exampleSection = undefined;
      active.exampleStatus = ''; active.examplePage = 0; active.exampleFilter = 'all';
      active.scopedExamples = false;
      if (location.hash.includes('?')) history.replaceState(null, '', hrefFor('examples'));
      main.innerHTML = exampleList(); renderExampleResults(); scopeLinks(main);
      main.querySelector('#example-query').focus();
    }
  }
  if (target.dataset.customPage) {
    active.customPage = (active.customPage ?? 0) + Number(target.dataset.customPage);
    filterCustomExamples();
    main.querySelector('#custom-results .library-row')?.focus();
  }
  if (filter) { active.exampleFilter = filter; active.examplePage = 0; renderExampleResults(); }
  if (examplePage) {
    active.examplePage += Number(examplePage);
    renderExampleResults();
    const first = document.querySelector('#example-results .library-row');
    first?.focus();
  }
  if (toggle) {
    const id = readRoute().route;
    const present = state[toggle].includes(id);
    state[toggle] = present ? state[toggle].filter(key => key !== id) : [...state[toggle], id];
    target.setAttribute('aria-pressed', String(!present));
    target.textContent = toggle === 'done' ? present ? '标记完成' : '已完成' : present ? '加入待复习' : '已加入待复习';
    persist();
  }
  if (option !== undefined) {
    reviewQuiz.answer(Number(option));
    route(false);
    main.querySelector('[data-quiz="next"], [data-quiz="submit"]')?.focus();
  }
  if (action) {
    if (action === 'start') {
      const selected = [main.querySelector('#small-source').value, Number(main.querySelector('#small-level').value),
        main.querySelector('#small-topic').value, main.querySelector('#small-priority').value, main.querySelector('#small-chapter')?.value ?? ''];
      if (!reviewQuiz.start(...selected)) {
        syncSmallQuizTopics();
        return;
      }
      if (location.hash.includes('?')) history.replaceState(null, '', hrefFor('quiz-small'));
    }
    if (action === 'previous') reviewQuiz.move(-1);
    if (action === 'next') reviewQuiz.move(1);
    if (action === 'submit') reviewQuiz.submit();
    route();
    main.focus();
  }
});
window.addEventListener('hashchange', () => {
  if (dialog.open) dialog.close();
  route();
  const destination = active?.scopedExamples && readRoute().route === 'examples' ? main.querySelector('#example-results') : main;
  destination?.focus({ preventScroll: true });
});
window.addEventListener('resize', drawCourseCovers);

const loadingCourses=new Map();
function loadCourse(id){
  if(!contexts.get(id).subject.pending)return Promise.resolve();
  if(!loadingCourses.has(id)){
    if(routes){
      const task=reviewAsset(routes[id].directory).then(data=>{
        contexts.set(id,makeSubjectContext(data));
      }).finally(()=>loadingCourses.delete(id));
      loadingCourses.set(id,task);
      return task;
    }
    const files=globalThis.coursePacks[id];
    const load=src=>new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.async=false;script.src=src;
      script.onload=resolve;script.onerror=reject;
      document.head.append(script);
    });
    const request=Promise.all(files.map(load)).then(()=>{
      const context=makeSubjectContext(globalThis.loadedSubject[id]);
      contexts.set(id,context);
      bindCourse(context);
    }).finally(()=>loadingCourses.delete(id));
    loadingCourses.set(id,request);
  }
  return loadingCourses.get(id);
}
function bindCourse(context){
  if(context.subject.pending)return;
  const isActive = () => active === context;
  context.flow.bind(main, isActive);
  context.exams.bind(main, isActive);
  context.papers.bind(main, isActive);
}
contexts.forEach(bindCourse);
route();
