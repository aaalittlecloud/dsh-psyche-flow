(() => {
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const key = 'psycheflow-theme';
  const modes = ['auto','light','dark'];
  const labels = root.lang === 'en'
    ? ['System','Light','Dark'] : ['跟随系统','浅色','深色'];
  let current = 0;
  try { current = Math.max(0,modes.indexOf(localStorage.getItem(key))); } catch {}
  function apply() {
    const theme = current ? modes[current] : system.matches ? 'dark' : 'light';
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    const toggle = document.getElementById('theme');
    if (!toggle) return;
    toggle.dataset.mode = modes[current];
    toggle.title = labels[current] + ' → ' + labels[(current + 1) % modes.length];
    toggle.setAttribute('aria-label',toggle.title);
    toggle.querySelector('output').textContent = labels[current];
    window.dispatchEvent(new Event('themechange'));
  }
  apply();
  system.addEventListener('change',apply);
  addEventListener('DOMContentLoaded',() => {
    const toggle = document.getElementById('theme');
    apply();
    toggle.onclick = () => {
      current = (current + 1) % modes.length;
      try { localStorage.setItem(key,modes[current]); } catch {}
      apply();
    };
  });
})();

