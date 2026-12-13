// Promote existing Markdown labels. The note text and link targets stay in the source bank.
function markStudyBlocks(main) {
  const kinds = [
    ['warning', /^(?:易错|误区|注意|警告|陷阱|常见错误|解题复盘与变式提醒)/],
    ['example', /^(?:例题|题目|典型例题|练习示范|原题|例\s*\d)/],
    ['hint', /^(?:知识联系|思路|提示|切入点|审题与切入点|解题思路|速算技巧|解题提示)/],
    ['theorem', /^(?:定义|定理|性质|引理|推论|公式|结论|判别法)|定理$/]
  ];
  for (const block of main.querySelectorAll('.article :is(blockquote, p, li)')) {
    const quote = block.matches('blockquote');
    if (!quote && block.closest('blockquote')) continue;
    const lead = quote ? block.querySelector(':scope > p:first-child') ?? block : block;
    const label = lead.firstElementChild;
    if (!quote && (!label?.matches('strong') || lead.firstChild !== label)) continue;
    const text = (label?.matches('strong') ? label.textContent : lead.textContent)
      .replace(/^[\s【⚠️💡📌]+/u, '').trim();
    const kind = kinds.find(([, test]) => test.test(text))?.[0];
    if (kind) block.dataset.callout = kind;
    else if (/^(?:历年真题|复习优先级与常见题型|B 站配套)$/.test(text)) block.classList.add('note-source');
    else if (/^(?:答案|解析|零跳步详细解答)】?$/.test(text)) label?.classList.add('step-label');
  }
}

function createReader(main, layout) {
  const top = document.querySelector('#back-top');
  const bar = document.querySelector('.topbar');
  const wide = matchMedia('(min-width: 1200px)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const targets = new Map();
  let outline, current, frame;
  const focusButton = document.createElement('button');
  focusButton.type = 'button';
  focusButton.className = 'reader-focus';
  focusButton.innerHTML = '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M3 7V3h4m6 0h4v4m0 6v4h-4m-6 0H3v-4M7 8h6m-6 4h6"/></svg><span></span>';
  function focusMode(on) {
    layout.classList.toggle('is-focused', on);
    focusButton.setAttribute('aria-pressed', String(on));
    focusButton.lastChild.textContent = on ? '退出专注' : '专注阅读';
  }
  focusButton.addEventListener('click', () => focusMode(!layout.classList.contains('is-focused')));
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && layout.classList.contains('is-focused') && !document.querySelector('dialog[open], .subject-picker[open]')) focusMode(false);
  });
  top.addEventListener('click', () => {
    main.focus({preventScroll: true});
    window.scrollTo({top: 0, behavior: reduced.matches ? 'instant' : 'smooth'});
  });

  // Compare only the small set of conceptual headings, never individual exercise titles.
  function track() {
    frame = 0;
    top.hidden = scrollY < Math.max(360, innerHeight * .7);
    if (!targets.size) return;
    const line = bar.getBoundingClientRect().bottom + 56;
    const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    let next;
    for (const {node, link} of targets.values()) {
      if (!atEnd && node.getBoundingClientRect().top > line) break;
      next = link;
    }
    if (next === current) return;
    current?.removeAttribute('aria-current');
    current = next;
    if (!current) return;
    current.setAttribute('aria-current', 'location');
    if (wide.matches && outline.open && !outline.contains(document.activeElement) && !layout.classList.contains('is-focused')) {
      const box = outline.getBoundingClientRect();
      const item = current.getBoundingClientRect();
      if (item.top < box.top + 36 || item.bottom > box.bottom) {
        outline.scrollTop += item.top - box.top - box.height * .4;
      }
    }
  }
  function requestTrack() {
    if (!frame) frame = requestAnimationFrame(track);
  }
  window.addEventListener('scroll', requestTrack, {passive:true});
  const sizes = new ResizeObserver(requestTrack);
  sizes.observe(main);
  sizes.observe(bar);
  wide.addEventListener('change', () => {
    if (outline) outline.open = wide.matches;
  });
  function jump(id) {
    targets.get(id)?.node.scrollIntoView({block: 'start'});
  }
  function update(base) {
    targets.clear();
    current = null;
    outline = main.querySelector('.reading-directory');
    requestTrack();
    markStudyBlocks(main);
    const reading = layout.classList.contains('is-reading');
    focusMode(reading && layout.classList.contains('is-focused'));
    if (reading) main.querySelector('.page-head')?.prepend(focusButton);
    if (!outline) return;
    outline.open = wide.matches;
    const nodes = new Map();
    for (const h of main.querySelectorAll('.article :is(.reading-point, [id^="point-"])')) {
      const owner = h.closest('.reading-point')?.dataset.note;
      const note = owner ? base.slice(0, base.lastIndexOf('/') + 1) + owner : base;
      nodes.set(h.id ? note + '/' + h.id : note, h);
    }
    for (const link of outline.querySelectorAll('a')) {
      const divider = link.textContent.search(/｜(?:真题\s*)?\d+\.\d+/);
      if (divider >= 0) {
        const meta = document.createElement('small');
        meta.textContent = link.textContent.slice(divider + 1);
        link.replaceChildren(link.textContent.slice(0, divider), meta);
      }
      const node = nodes.get(link.hash);
      if (!node) continue; // A sibling concept may have its own, separate note.
      const id = link.hash.split('/').slice(1).join('/');
      targets.set(id, {node, link});
      if (!link.hash.startsWith(base + '/')) link.hash = base + '?point=' + encodeURIComponent(id);
      link.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || link.hash !== location.hash) return;
        event.preventDefault();
        if (!wide.matches) outline.open = false;
        jump(id);
      });
    }
  }
  return {update, jump};
}
