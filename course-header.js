// Loaded before styles on every course page to avoid a light flash on navigation.
(() => {
  const root = document.documentElement;
  root.dataset.courseHeader = '';
  const key = 'calculus-review-theme';
  const legacy = 'c-review-notes.theme.v1';
  const system = matchMedia('(prefers-color-scheme: dark)');
  let fallback;
  function draw() {
    let mode = fallback;
    try { mode ??= localStorage.getItem(key) || localStorage.getItem(legacy); } catch {}
    const dark = mode === 'dark' || (mode !== 'light' && system.matches);
    root.dataset.theme = dark ? 'dark' : 'light';
    const button = document.getElementById('theme-toggle');
    if (!button) return;
    button.title = dark ? '切换到浅色主题' : '切换到深色主题';
    button.setAttribute('aria-label', button.title);
    button.querySelector('.theme-icon').innerHTML = dark
      ? '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z"/></svg>';
  }
  draw();
  system.addEventListener('change', draw);
  window.addEventListener('pageshow', draw);
  window.addEventListener('storage', e => {
    if (!e.key || e.key === key || e.key === legacy) { fallback = null; draw(); }
  });
  document.addEventListener('DOMContentLoaded', () => {
    draw();
    document.getElementById('theme-toggle').addEventListener('click', () => {
      fallback = root.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(key, fallback); fallback = null; } catch {}
      draw();
    });
    const menu = document.querySelector('.subject-picker');
    document.addEventListener('click', e => {
      if (!menu.contains(e.target) || e.target.closest('.course-options a')) menu.open = false;
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && menu.open) {
        menu.open = false;
        menu.querySelector('summary').focus();
      }
    });
  });
})();
