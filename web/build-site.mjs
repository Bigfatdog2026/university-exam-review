import { execFileSync, execSync } from 'node:child_process';
import { cpSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync,
  renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import { fileURLToPath } from 'node:url';

import {splitSite} from './split-site.mjs';
import { buildLearning } from './learning/build.mjs';

const web = realpathSync(fileURLToPath(new URL('.', import.meta.url)));
const root = path.dirname(web);
const math = path.join(web, 'dist');
const cDocs = path.join(root, 'courses', 'c', 'docs');
const output = path.join(web, 'site');
const options = { cwd: root, stdio: 'inherit' };

execFileSync(process.execPath, [path.join(web, 'build.mjs')], options);
if (!process.argv.includes('--reuse-c-assets')) execSync('npm --prefix courses/c/scripts run build', options);

function replaceOnce(html, marker, replacement, filename) {
  if (html.split(marker).length !== 2) throw new Error(`Expected one ${marker} in ${filename}`);
  return html.replace(marker, replacement);
}

function refreshCLinks(text) {
  // New entry URLs keep the embedded browser from reusing the old select pages.
  return text.replace(/(?<=["'])(index|review|exam|paper-2026-midterm)\.html(\?)?/g,
    (_, page, query) => `${page}.html?nav=links${query ? '&' : ''}`);
}

const stage = mkdtempSync(path.join(web, '.site-'));
let keepStage = false;
try {
  const bundle = path.join(stage, 'new');
  cpSync(math, bundle, { recursive: true });
  writeFileSync(path.join(bundle, '.nojekyll'), '');

  const site=buildLearning(bundle);
  const indexFile = path.join(bundle, 'index.html');
  const home = readFileSync(indexFile, 'utf8')
    .replace('data-tab="quiz">随堂测验</a>', 'data-tab="quiz">随堂测验</a><a id="learn-link" href="learn.html#course=calculus">专项练习</a>')
    .replace('</head>', '<link rel="stylesheet" href="learn-nav.css"></head>')
    .replaceAll('MinnerLee的数学复习簿', 'MinnerLee 的课程复习簿')
    .replaceAll('University Math Review', 'University Course Review')
    .replace('href="c/index.html?nav=links#home" hidden', 'href="c/index.html?nav=links#home/course-guide"')
    .replace('按科目查数学笔记，分步读例题并做自测。', '复习数学分析、线性代数和 C 语言，阅读讲义并做自测。');
  writeFileSync(indexFile, replaceOnce(home, '<head>', '<head>\n  <meta name="c-review-path" content="c/">', indexFile));

  const section = path.join(bundle, 'c');
  mkdirSync(section);
  cpSync(path.join(web, 'course-c.css'), path.join(section, 'course-c.css'));
  for (const directory of ['assets', 'data']) {
    cpSync(path.join(cDocs, directory), path.join(section, directory), { recursive: true });
  }
  const linkScripts = ['app.js', 'exam.js', 'exam-session.js', 'paper-2026.js', 'review.js'];
  for (const file of linkScripts) {
    const script = path.join(section, 'assets', 'scripts', file);
    let source=refreshCLinks(readFileSync(script,'utf8'));
    if(file==='exam-session.js')source=replaceOnce(source,'data-list="mistakes">错题本</button>',
      'data-list="mistakes">机考错题本</button><a class="button" href="../learn.html#course=c&wrong=1">专项错题</a>',file);
    writeFileSync(script,source);
  }
  // Take the header from the math entry once. Only destinations and search scope vary.
  const header = home.match(/<header class="topbar">[\s\S]*?<\/header>/)?.[0];
  if (!header) throw new Error('Missing course header');
  const practice = header
    .replaceAll('href="#home"', 'href="index.html#home"')
    .replace(/data-subject="(\w+)" href="[^"]+"/g, 'data-subject="$1" href="learn.html#course=$1"')
    .replace('id="learn-link" href="learn.html#course=calculus"', 'id="learn-link" aria-current="page" href="#card"')
    .replace('aria-label="搜索笔记与例题" aria-haspopup="dialog"', 'aria-label="搜索专项练习" aria-controls="q"');
  const learnFile = path.join(bundle, 'learn.html');
  writeFileSync(learnFile, replaceOnce(readFileSync(learnFile, 'utf8'), '<!-- course-header -->', practice, learnFile));

  const cHeader = header
    .replaceAll('href="#', 'href="../index.html?nav=links#')
    .replace('data-subject="c" href="c/', 'data-subject="c" aria-current="true" href="')
    .replace('class="current-subject">数学分析', 'class="current-subject">C 语言')
    .replace('href="learn.html#course=calculus"', 'href="../learn.html#course=c"')
    .replace('class="tabs"', 'class="top-nav"')
    .replace(/<a [^>]*data-tab="topics"[\s\S]*?data-tab="quiz">随堂测验<\/a>/, '<!-- c-tabs -->')
    .replace('搜索笔记与例题', '搜索 C 语言讲义')
    .replace('class="search-open"', 'class="search-open" id="search-button"');
  const sharedStyles = '<link rel="icon" href="data:,">\n  <link rel="stylesheet" href="../course-theme.css?v=reader">\n  <link rel="stylesheet" href="../course-tools.css?v=course-header">\n  <link rel="stylesheet" href="course-c.css?v=course-guide">';
  for (const file of readdirSync(cDocs).filter(name => name.endsWith('.html'))) {
    const page = refreshCLinks(readFileSync(path.join(cDocs, file), 'utf8'));
    const original = page.match(/<header class="topbar[^"]*">[\s\S]*?<\/header>/)?.[0];
    const tabs = original?.match(/<nav class="top-nav"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
    if (!tabs) throw new Error('Missing C navigation in ' + file);
    let bar = cHeader.replace('<!-- c-tabs -->', tabs
      .replace('知识目录','考点笔记').replace('题型复习','例题库').replace('考试自测','随堂测验'));
    if (file === 'paper-2026-midterm.html') {
      bar = bar.replace('class="topbar"', 'class="topbar paper-screen"')
        .replace('<a href="review.html', '<a href="index.html?nav=links#home/course-guide">考点笔记</a><a href="review.html')
        .replace('<a href="exam.html', '<a aria-current="page" href="exam.html');
    }
    if (file === 'index.html') {
      const menu = original.match(/<button [^>]*id="menu-button"[^>]*>[\s\S]*?<\/button>/)[0];
      bar = bar.replace('<div class="top-inner">', '<div class="top-inner">' + menu);
    } else {
      bar = bar.replace('class="top-inner"', 'class="top-inner exam-top-inner"')
        .replace(/<button class="search-open"[^>]*>([\s\S]*?)<\/button>/,
          '<a class="search-open" href="index.html?nav=links&amp;search=1#home/course-guide" aria-label="搜索 C 语言讲义">$1</a>');
    }
    let html = replaceOnce(page, '<html lang="zh-CN">', '<html lang="zh-CN" data-course="c">', file)
      .replace('<body>', '<body class="course-c">')
      .replace('<head>', '<head><script src="../course-header.js"></script>')
      .replace('</head>', `  ${sharedStyles}\n<link rel="stylesheet" href="../learn-nav.css"></head>`)
      .replace(original, bar)
      .replace('src="assets/scripts/preferences.js"', 'src="assets/scripts/preferences.js?v=course-header"')
      .replace(/<title>(.*?)C 语言复习手册<\/title>/, '<title>$1C 语言 · MinnerLee 的课程复习簿</title>')
      .replace('<option value="all">全站</option>', '<option value="all">全部 C 语言章节</option>');
    for (const script of linkScripts) {
      const version = script === 'app.js' ? 'course-guide' : 'course-links';
      html = html.replace(`src="assets/scripts/${script}"`, `src="assets/scripts/${script}?v=${version}"`);
    }
    writeFileSync(path.join(section, file), html);
  }

  // Ordinary scripts work under file:// too. Resolve cache keys from the final bytes.
  const hashed=file=>file+'?v='+createHash('sha256').update(readFileSync(path.join(bundle,file))).digest('hex').slice(0,12);
  const index=readFileSync(indexFile,'utf8');
  const scripts=[...index.matchAll(/<script defer src="([^"?]+\.js)[^"]*"><\/script>/g)].map(m=>m[1]);
  const packs=scripts.slice(0,scripts.indexOf('subject-storage.js')).filter(n=>n!=='subjects.js');
  const groups={};
  for(const id of ['calculus','linalg']){
    const selected=packs.filter(n=>n.includes('linalg')===(id==='linalg'));
    groups[id]=[...selected,'subject-'+id+'.js'].map(hashed);
  }
  const counts=Object.fromEntries(['calculus','linalg','c'].map(id=>[id,site.catalog.questions.filter(q=>q.course===id).length]));
  site.summary.c={ids:site.catalog.questions.filter(q=>q.course==='c').map(q=>q.id)};
  const catalogFile=path.join(bundle,'course-index.js');
  writeFileSync(catalogFile,readFileSync(catalogFile,'utf8')+
    'globalThis.coursePacks='+JSON.stringify(groups)+';\nglobalThis.practiceTotals='+JSON.stringify(counts)+';globalThis.courseOverview='+JSON.stringify(site.summary)+';\n');
  writeFileSync(indexFile,index.replace(/<!-- subject-data:start -->[\s\S]*?<script defer src="paper-answer-pages.js[^"]*"><\/script>/,
    '<script defer src="course-index.js"></script>'));
  const legacy=process.argv.includes('--legacy-math');
  splitSite(bundle,legacy?{}:groups);
  unlinkSync(path.join(section,'assets/generated/library.js'));
  const versioned=(file,refs)=>{
    const dest=path.join(bundle,file);
    let text=readFileSync(dest,'utf8');
    for(const ref of refs)text=text.replaceAll("'"+ref+"'","'"+hashed(ref)+"'");
    writeFileSync(dest,text);
  };
  versioned('learn.js',['custom-quiz-bank.js','custom-quiz-linalg.js','learn-calculus.js','learn-linalg.js','learn-c.js']);
  versioned('c-lab.js',['c-toolchain.js']);
  for(const folder of ['','c']){
    for(const page of readdirSync(path.join(bundle,folder)).filter(n=>n.endsWith('.html'))){
      const dest=path.join(bundle,folder,page);
      writeFileSync(dest,readFileSync(dest,'utf8').replace(/(src|href)="([^":?]+\.(?:js|css))(?:\?[^"]*)?"/g,
        (_,attr,file)=>attr+'="'+file+'?'+hashed(path.join(folder,file)).split('?')[1]+'"'));
    }
  }
  // Only discard superseded copies in this build's temporary staging directory.
  if(!legacy){
    for(const file of [...packs,'subject-calculus.js','subject-linalg.js','subjects.js']){
      if(file!=='paper-answer-pages.js'&&path.basename(file)===file)unlinkSync(path.join(bundle,file));
    }
  }
  const previous = lstatSync(output, { throwIfNoEntry: false });
  if (previous && (!previous.isDirectory() || previous.isSymbolicLink())) {
    throw new Error('The output web/site must be a regular directory.');
  }
  const backup = path.join(stage, 'previous');
  if (previous) renameSync(output, backup);
  try {
    renameSync(bundle, output);
  } catch (error) {
    if (previous) {
      try {
        renameSync(backup, output);
      } catch (restoreError) {
        keepStage = true;
        throw new AggregateError([error, restoreError], `The previous site is still available at ${backup}`);
      }
    }
    throw error;
  }
} finally {
  const resolved = realpathSync(stage);
  if (!keepStage && path.dirname(resolved) === web && path.basename(resolved).startsWith('.site-')) {
    rmSync(resolved, { recursive: true, force: true });
  }
}

console.log('Combined site built at web/site/index.html');
