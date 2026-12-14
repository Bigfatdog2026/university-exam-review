
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { marked } from './vendor/marked.esm.js';
import katex from './vendor/katex.mjs';

const web = fileURLToPath(new URL('.', import.meta.url));
const root = path.dirname(web);
const dist = path.join(web, 'dist');
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8').replace(/\r\n/g, '\n');
const config = JSON.parse(read('web/subjects.json'));
const subjects = config.subjects;
const suites = subjects.flatMap(subject => subject.exams ?? []);
const suiteIds = new Set(suites.map(({ id }) => id));
const subjectIds = new Set(subjects.map(({id}) => id));
if (subjectIds.size !== subjects.length || !subjectIds.has(config.defaultSubject) || [...subjectIds].some(id => !/^[a-z][a-z0-9-]*$/.test(id))) {
  throw new Error('Invalid subject IDs or default subject');
}
if (suites.length !== suiteIds.size) throw new Error('Duplicate exam suite ID');
const issues = new Set();
const anchorPattern = /^(?:&lt;a name=&quot;([\w-]+)&quot;&gt;&lt;\/a&gt;|<a (?:name|id)="([\w-]+)"><\/a>)[ \t]*$/gm;
const questionPattern = /^### 第 (\d+) 题 · (.+)\n\n<a id="question-\1"><\/a>\n\n\*\*题源\*\* (.+)\n\n\*\*题目\*\*\n\n([\s\S]+?)\n\n\*\*答案\*\*\n\n([\s\S]+?)\n\n\*\*解析\*\*\n\n([\s\S]+?)(?=\n\n#{2,3} |(?![\s\S]))/gm;
const outputs = new Map();
const emit = (file, name, data) => outputs.set(file, 'globalThis.' + name + ' = ' + JSON.stringify(data) + ';\n');

function html(markdown, outline = []) {
  const equations = [];
  const prepared = markdown.replace(/\$\$([\s\S]+?)\$\$|\$([^\n$]+?)\$/g, (_, display, inline) => {
    const formula = (display ?? inline).trim();
    try {
      const rendered = katex.renderToString(formula, { displayMode: display !== undefined, strict: 'ignore' });
      return 'MATHPLACEHOLDER' + (equations.push(rendered) - 1) + 'END';
    } catch (error) {
      issues.add(error.message);
      return _;
    }
  });
  let headingIndex = 0;
  return marked.parse(prepared)
    .replace(/<h([345])>/g, (tag, depth) => {
      const item = outline[headingIndex];
      if (!item || Number(depth) !== item.level) return tag;
      headingIndex++;
      return '<h' + depth + ' id="point-' + item.index + '">';
    })
    .replace(/MATHPLACEHOLDER(\d+)END/g, (_, index) => equations[Number(index)])
    .replace(/href="(?:\.\.\/exams\/[\w-]+\/)?([\w-]+)\.md(?:#question-(\d+))?"/g, (link, id, number) =>
      suiteIds.has(id) ? 'href="#paper/' + id + (number ? '/' + number : '') + '"' : link)
    .replace(/src="(?:\.\.\/)*web\/dist\/paper-suites\//g, 'src="paper-suites/')
    .replace(/href="\.\.\/exams\/linalg\/README\.md"/g, 'href="#papers"')
    .replace(/href="\.\.\/exams\/linalg\/(linalg-\d+)\.md#q-(\d+)"/g, 'href="#paper/$1/$2"');
}

function parseNotes(subject) {
  const notes = read(subject.notes);
  const anchors = [...notes.matchAll(anchorPattern)];
  const entries = [];
  const worked = [];
  const exampleCounts = new Map();
  for (const [index, anchor] of anchors.entries()) {
    const id = anchor[1] ?? anchor[2];
    const section = notes.slice(anchor.index + anchor[0].length, anchors[index + 1]?.index).trim();
    const heading = section.match(/^(#{2,4})\s+(.+?)(?:\n|$)/);
    const body = heading ? section.slice(heading[0].length).trim() : section;
    const example = /^example-\d/.test(id);
    const [question, ...solution] = body.split(/(?=\*\*破题思路\*\*|\*\*思路\*\*)/);
    const outline_pattern = subject.exampleMode === 'worked-blocks' && id !== 'course-intro'
      ? /^(#{3,5})[ \t]+(.+?)$/gm : /^(#{4,5})[ \t]+(.+?)$/gm;
    const outline = example ? [] : [...body.matchAll(outline_pattern)].map((match, i) => ({
      index: i + 1, level: match[1].length, title: match[2],
    }));
    const level = heading?.[1].length ?? 0;
    entries.push({
      id, level, title: heading?.[2] ?? id, text: body,
      ...(subject.textbookOrder && level === 3 && !/^\d+\.\d+\s/.test(heading[2]) ? { chapterExtra: true } : {}),
      html: html(example && solution.length ? question : body, outline),
      ...(outline.length ? { outline } : {}),
      solution: example && solution.length ? html(solution.join('')) : '',
    });
    if (subject.exampleMode === 'worked-blocks') {
      const origins = [...body.matchAll(/^<!-- example-origin: ([\w-]+) -->/gm)];
      let origin = id;
      let originIndex = 0;
      const blocks = [...body.matchAll(/^(?:\*\*【(?:自编)?题目】\*\*|\*\*【自编例题】\*\*)[ \t　]*([\s\S]+?)(?=\n\n(?:#{2,5} |[>]|(?:\*\*【(?:自编)?题目】\*\*))|(?![\s\S]))/gm)];
      for (const block of blocks) {
        while (originIndex < origins.length && origins[originIndex].index < block.index) {
          origin = origins[originIndex++][1];
        }
        const number = (exampleCounts.get(origin) ?? 0) + 1;
        exampleCounts.set(origin, number);
        const boundary = /^\*\*【(?:审题与切入点|切入点|详细解答|逐步解答|零跳步详细解答|复盘与变式|复盘|解题复盘与变式提醒)】\*\*/m.exec(block[1]);
        if (!boundary) continue;
        const title = (heading?.[2] ?? id) + ' · 例题 ' + number;
        const namedTitle = /^#### (原创变式.+|刷题 \d+\.\d+\.\d+ .+)$/m.exec(body.slice(0,block.index).split(/\n(?=#### )/).at(-1))?.[1];
        worked.push({id:'example-' + origin + '-' + number, topic:id, title:namedTitle ?? title, level:3, example:true,
          ...(namedTitle?.startsWith('原创变式') ? { practiceExample:true } : {}),
          text:block[1], html:html(block[1].slice(0,boundary.index)), solution:html(block[1].slice(boundary.index))});
      }
    }
  }
  const ids = new Set(entries.map(entry => entry.id));
  const routes = new Set([...ids, ...worked.map(entry => entry.id)]);
  const missing = [...notes.matchAll(/\]\(#([\w-]+)\)/g)].map(match => match[1]).filter(id => !routes.has(id));
  if (missing.length || routes.size !== entries.length + worked.length) throw new Error(subject.id + ' invalid anchors: ' + missing.join(', '));
  if (worked.length) entries.push({id:'worked-examples',title:'代表例题',level:2,text:'',html:''}, ...worked);
  return { entries, ids, worked };
}

function addTextbookExamples(textbook, entries, ids) {
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const index = byId.get(textbook.exampleIndex);
  if (!index) throw new Error('Missing textbook example index: ' + textbook.exampleIndex);
  const mapped = new Set();
  for (const [, topic, examples] of index.text.matchAll(/^\| \[[^\]\n]+\]\(#([\w-]+)\) \| (.+) \|$/gm)) {
    if (!ids.has(topic)) throw new Error('Unknown textbook topic: ' + topic);
    for (const [, id] of examples.matchAll(/\]\(#(example-\d+)\)/g)) {
      const entry = byId.get(id);
      if (!entry || mapped.has(id)) throw new Error('Invalid textbook example reference: ' + id);
      entry.topic = topic;
      mapped.add(id);
    }
  }
  if (entries.some(entry => /^example-\d+$/.test(entry.id) && !mapped.has(entry.id))) {
    throw new Error('Unmapped textbook example');
  }

  const exercise = /^##### (\d+(?:\.\d+)+) (.+)\n\n([\s\S]+?)\n\n\*\*答案\*\*[ \t　]+([\s\S]+?)\n\n\*\*解析\*\*\n\n([\s\S]+?)(?=^##### |(?![\s\S]))/gm;
  function appendExercises(topic, chapterText, prefix, titlePrefix = '') {
    if (!ids.has(topic)) throw new Error('Unknown exercise topic: ' + topic);
    const headings = [...chapterText.matchAll(/^##### \d+(?:\.\d+)+ /gm)];
    const questions = [...chapterText.matchAll(exercise)];
    if (!headings.length || questions.length !== headings.length) {
      throw new Error('Missing question, answer or explanation in ' + topic);
    }
    for (const [, number, title, prompt, answer, solution] of questions) {
      const id = prefix + number.replaceAll('.', '-');
      if (ids.has(id)) throw new Error('Duplicate textbook question ' + number);
      const source = /^题源为([^。\n]+)。[ \t]*/.exec(prompt);
      const question = source ? prompt.slice(source[0].length).trim() : prompt.trim();
      if (!question || !answer.trim() || !solution.trim()) throw new Error('Empty textbook question ' + number);
      ids.add(id);
      entries.push({
        id, title: titlePrefix + number + ' ' + title, topic, level: 3, example: true,
        source: source?.[1], text: question + '\n' + solution,
        html: html(question), answer: html(answer), solution: html(solution),
        solutionLabel: '展开答案与解析',
      });
    }
  }

  for (const topic of textbook.exerciseTopics) {
    appendExercises(topic, byId.get(topic)?.text ?? '', 'exam-example-');
  }
  if (textbook.classifiedExercises) {
    const sections = [...read(textbook.classifiedExercises).matchAll(/^## ([\w-]+)\n\n([\s\S]+?)(?=^## |(?![\s\S]))/gm)];
    if (!sections.length) throw new Error('Missing classified exercise sections');
    for (const [, topic, body] of sections) {
      appendExercises(topic, body.trimEnd(), 'classified-integral-', '大邮分类 ');
    }
  }
}

function runRustJson(source, args = [], input) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'math-review-rust-'));
  const bin = path.join(temp, process.platform === 'win32' ? 'generator.exe' : 'generator');
  try {
    execFileSync('rustc', ['--edition=2021',path.resolve(root,source),'-o',bin],{stdio:'inherit'});
    return JSON.parse(execFileSync(bin, args, {input, encoding:'utf8', maxBuffer:32 * 1024 * 1024}));
  } finally {
    fs.rmSync(temp,{force:true,recursive:true});
  }
}

function loadCustom(custom) {
  if (!custom) return [];
  return custom.source ? JSON.parse(read(custom.source)) : runRustJson(custom.rust);
}

const registry = [];
const files = new Set();
const facetRows = [];
for (const subject of subjects) {
  const { entries, ids } = parseNotes(subject);
  if (subject.textbook) addTextbookExamples(subject.textbook, entries, ids);
  if (subject.practice) {
    const {rust, output} = subject.practice;
    const global = subject.globals.reviewQuestionBank;
    const practice = runRustJson(rust, ['--json']);
    for (const question of practice) {
      if (!ids.has(question.topic)) throw new Error('Unknown practice topic for ' + question.id);
    }
    const rows = practice.map(question => JSON.stringify(question)).join(',\n');
    outputs.set(output, '// Generated by ' + path.basename(rust) + '.\nglobalThis.' + global + ' = [\n' + rows + '\n];\n');
    files.add(output);
  }
  for (const file of subject.assets ?? []) files.add(file);
  const names = Object.fromEntries(['reviewQuestionBank','papersIndex','archiveExamPapers','indexedExamPapers','customQuizBank','reviewTypes','paperSuites'].map(key => [key,
    subject.globals?.[key] ? { global:subject.globals[key] } : []]));
  const bank = loadCustom(subject.custom);
  for (const {topic, kind, level} of bank) facetRows.push([subject.id, topic, kind, level].join('\t'));
  const legacy = subject.custom?.legacyRust ? loadCustom({ rust: subject.custom.legacyRust }).map(item=>({...item, legacy:true})) : [];
  const difficulty = ['', 'L1 真题基准','L2 真题进阶','L3 拔高冲刺'];
  if (subject.custom && (bank.length !== subject.custom.count || new Set(bank.map(q=>q.id)).size !== bank.length)) {
    throw new Error(subject.id + ' invalid custom bank length or IDs');
  }
  if (subject.custom) {
    const ids = JSON.parse(read('web/'+subject.id+'-ids.json'));
    const active = Object.values(ids).filter(v=>v!=='retired');
    if(active.length!==bank.length || new Set(active).size!==active.length ||
       bank.some(q=>ids[q.id]!==createHash('sha256').update(q.prompt).digest('hex')))
      throw Error('Question identity changed: '+subject.id);
  }
  if (subject.custom?.legacyRust && bank.some(q => !/^LA-\d{3,}$/.test(q.id) ||
    q.topic !== q.conceptId || !q.section || q.options.length !== (q.kind === 'choice' ? 4 : 0))) {
    throw new Error('Invalid linear algebra question schema');
  }
  const custom = [...bank, ...legacy].map(({prompt,answer,solution,options,...q}, index) => {
    if (!ids.has(q.topic)) throw new Error('Unknown topic for ' + q.id);
    const rendered = { ...q, difficulty:difficulty[q.level], text:prompt + '\n' + solution,
      prompt:html(prompt), answer:html(answer), solution:html(solution),
      options:options.map(option => ({ ...option, html:html(option.text) })) };
    const ordered = rendered.options.slice(1);
    if (ordered.length) ordered.splice(index % 4, 0, rendered.options[0]);
    const list = ordered.length ? '<ol type="A">' + ordered.map(option=>'<li>'+option.html+'</li>').join('')+'</ol>' : '';
    const wrong = rendered.options.slice(1).filter(option=>option.reason);
    entries.push({id:q.id,title:q.title,level:3,difficulty:rendered.difficulty,
      topic:q.topic,kind:q.kind,section:q.section,conceptId:q.conceptId,legacy:q.legacy,text:rendered.text,html:rendered.prompt+list,
      solution:'<h4>答案</h4>'+rendered.answer+'<h4>解析</h4>'+rendered.solution+
        (wrong.length ? '<h4>干扰项为什么错</h4><ul>'+wrong.map(option=>'<li>'+option.html+html(option.reason)+'</li>').join('')+'</ul>' : '')});
    return rendered;
  });
  if (subject.custom) {
    const global = subject.id === config.defaultSubject ? 'customQuizBank' : 'customQuiz_' + subject.id.replaceAll('-', '_');
    emit(subject.custom.output, global, custom);
    files.add(subject.custom.output);
    names.customQuizBank = {global};
  }
  const review = subject.review ? JSON.parse(read(subject.review)).map(({ formula, prompt, steps, answer, pitfall,...item }) => ({
    ...item, formula:html(formula),prompt:html(prompt),steps:steps.map(step=>html(step)),answer:html(answer),pitfall:html(pitfall),
  })) : [];
  if (review.length) {
    const file=subject.id === config.defaultSubject ? 'review-types.js' : 'review-types-'+subject.id+'.js';
    const global=subject.id === config.defaultSubject ? 'studyReviewTypes' : 'studyReviewTypes_'+subject.id.replaceAll('-', '_');
    emit(file,global,review);
    files.add(file);
    names.reviewTypes={global};
  }
  if (subject.exams?.length) {
    const paperSuites = subject.exams.map(({id,title,course,groups,source,year,term,exam,grading})=>{
      const questions=[...read(source).matchAll(questionPattern)].map(([, id, topic, source, prompt, answer, explanation])=>({
        id,topic,source,prompt:html(prompt),answer:html(answer),explanation:html(explanation),
      }));
      if(questions.length !== groups.reduce((sum,[,count])=>sum+count,0) ||
          questions.some((question,i)=>question.id !== String(i+1))) throw new Error('Invalid suite ' + id);
      return {id,title,course,year,term,exam,questions,groups,...(grading ? {grading} : {})};
    });
    const file=subject.id === config.defaultSubject ? 'paper-suites.js' : 'paper-suites-'+subject.id+'.js';
    const global=subject.id === config.defaultSubject ? 'paperSuites' : 'paperSuites_'+subject.id.replaceAll('-', '_');
    emit(file,global,paperSuites);
    files.add(file);
    names.paperSuites={global};
  }
  const notesFile='notes-'+subject.id+'.js';
  const notesGlobal='studyNotes_'+subject.id.replaceAll('-', '_');
  const maxPartBytes = subject.notesPartBytes;
  if (maxPartBytes) {
    let part = [];
    let bytes = 0;
    const globals = [];
    const writePart = () => {
      if (!part.length) return;
      const number = globals.length + 1;
      const name = notesGlobal + '_' + number;
      const file = 'notes-' + subject.id + '-' + number + '.js';
      emit(file, name, part);
      files.add(file);
      globals.push(name);
      part = [];
      bytes = 0;
    };
    for (const entry of entries) {
      const size = Buffer.byteLength(JSON.stringify(entry), 'utf8') + 1;
      if (bytes + size > maxPartBytes) writePart();
      part.push(entry);
      bytes += size;
    }
    writePart();
    outputs.set(notesFile, 'globalThis.' + notesGlobal + ' = [' +
      globals.map(name => '...globalThis.' + name).join(', ') + '];\n' +
      globals.map(name => 'delete globalThis.' + name + ';').join('\n') + '\n');
  } else emit(notesFile, notesGlobal, entries);
  files.add(notesFile);
  const archiveGuide = subject.archiveGuide ? JSON.parse(read(subject.archiveGuide)) : null;
  if (archiveGuide) {
    for (const [code, method] of Object.entries(archiveGuide.methods)) {
      if (!ids.has(method.topic)) throw new Error('Unknown topic for archive method ' + code);
    }
  }
  const archiveSolutions = subject.archiveSolutions ? [...read(subject.archiveSolutions).matchAll(/^## (\d+\/[^\n]+)\n\n([\s\S]+?)(?=\n\n## |$(?![\s\S]))/gm)] : [];
  registry.push({id:subject.id,name:subject.name,badge:subject.badge,summary:subject.summary,
    archiveMethods:archiveGuide ? Object.fromEntries(Object.entries(archiveGuide.methods).map(([code, method])=>
      [code, {...method, steps:html(method.steps), pitfall:html(method.pitfall)}])) : {},
    archiveSolutions:Object.fromEntries(archiveSolutions.map(([, id, solution])=>[id, html(solution.trim())])),
    indexes:subject.indexes ?? [],intro:subject.intro ?? [],chapterSummaries:subject.chapterSummaries ?? {},
    textbookOrder:!!subject.textbookOrder, textbook:subject.textbook ?? null,
    archive:!!subject.archive, mockFormat:subject.mockFormat ?? [], notes:{global:notesGlobal},...names});
  console.log(subject.name+': '+entries.length+' sections, '+entries.filter(e=>/^example-\d/.test(e.id)||e.example).length+
    ' worked examples, '+bank.length+' practice questions');
}
if (issues.size) throw new Error('KaTeX: ' + [...issues].join('\n'));
const customFacets = runRustJson('web/quiz-facets.rs', [...subjectIds], facetRows.join('\n'));
for (const subject of registry) subject.customFacets = customFacets[subject.id];
const renderSubject = subject=>'{' + Object.entries(subject).map(([key,value])=>
  JSON.stringify(key)+':'+(value?.global ? '(globalThis['+JSON.stringify(value.global)+'] ?? [])' : JSON.stringify(value))
).join(',')+'}';
const registration = '[' + registry.map(renderSubject).join(',')+']';
const overview=registry.map(subject=>{
  const {id,name,summary}=subject;
  outputs.set('subject-'+id+'.js','globalThis.loadedSubject['+JSON.stringify(id)+']='+renderSubject(subject)+';\n');
  return {id,name,summary,pending:true};
});
outputs.set('course-index.js','globalThis.defaultStudySubject='+JSON.stringify(config.defaultSubject)+';\n'+
  'globalThis.loadedSubject={};globalThis.studySubjects='+JSON.stringify(overview)+';\n');
outputs.set('subjects.js','globalThis.defaultStudySubject = '+JSON.stringify(config.defaultSubject)+';\n'+
  'globalThis.studySubjects = '+registration+';\n'+
  'globalThis.studyNotes = globalThis.studySubjects.find(subject => subject.id === globalThis.defaultStudySubject).notes;\n');
for (const [file, contents] of outputs) fs.writeFileSync(path.join(dist,file), contents);
const indexPath=path.join(dist,'index.html');
const index=fs.readFileSync(indexPath,'utf8');
const dataScripts='<!-- subject-data:start -->\n'+[...files,'subjects.js'].map(file => {
  const generated = outputs.get(file);
  const revision = generated ? '?v=' + createHash('sha256').update(generated).digest('hex').slice(0, 12) : '';
  return '  <script defer src="' + file + revision + '"></script>';
}).join('\n')+'\n  <!-- subject-data:end -->';
if (!index.includes('<!-- subject-data:start -->')) throw new Error('Missing subject script markers');
fs.writeFileSync(indexPath,index.replace(/<!-- subject-data:start -->[\s\S]*?<!-- subject-data:end -->/,dataScripts));
