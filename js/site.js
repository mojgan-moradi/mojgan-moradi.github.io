(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];

  /* Research interests drive the model */
  const CAPTIONS = {
    rest: 'Choose a research interest to see the building through it.',
    digital: 'A 4D sequence: the building goes up in the order it would be built.',
    circular: 'Taken apart for reuse: orange panels are ready for their next building.',
    performance: 'Sun across the facade: the warmer the color, the more direct sunlight.',
    ai: 'A connected building: data moving between spaces.'
  };
  const themes = $$('.theme'), strip = $('#themes');
  let chosen = '';
  function choose(name) {
    chosen = name;
    themes.forEach(t => {
      const on = t.dataset.theme === name;
      t.classList.toggle('on', on);
      $('button', t).setAttribute('aria-pressed', on);
    });
    $('#caption').textContent = CAPTIONS[name || 'rest'];
    if (window.setModel) window.setModel(name || 'rest');
  }
  themes.forEach(t => $('button', t).addEventListener('click', () => {
    choose(chosen === t.dataset.theme ? '' : t.dataset.theme);
    if (strip.scrollWidth > strip.clientWidth + 4) strip.scrollTo({ left: t.offsetLeft - strip.offsetLeft - 16, behavior: 'smooth' });
  }));
  // On a phone the interests are a swipe strip: the one in view is the one shown.
  let settle;
  strip.addEventListener('scroll', () => {
    clearTimeout(settle);
    settle = setTimeout(() => {
      if (strip.scrollWidth <= strip.clientWidth + 4) return;
      const end = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 8;
      const left = strip.getBoundingClientRect().left + 16;
      const t = end ? themes[themes.length - 1] : themes.reduce((a, b) => Math.abs(b.getBoundingClientRect().left - left) < Math.abs(a.getBoundingClientRect().left - left) ? b : a);
      if (t.dataset.theme !== chosen) choose(t.dataset.theme);
    }, 140);
  }, { passive: true });

  /* Publications: search, topics, citations */
  const items = $$('.pubs li'), q = $('#q'), chips = $$('.chip');
  let topic = '';
  const plain = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const body = new Map(items.map(li => [li, plain($$('.title,.by,.venue', li).map(e => e.textContent).join(' ') + ' ' + $('.when', li).textContent)]));
  function filter() {
    const words = plain(q.value).split(/\s+/).filter(Boolean);
    let n = 0;
    items.forEach(li => {
      const ok = (!topic || li.dataset.topics.split(' ').includes(topic)) && words.every(w => body.get(li).includes(w));
      li.hidden = !ok; n += ok;
    });
    $$('.pubgroup').forEach(g => { g.hidden = !$('li:not([hidden])', g); });
    chips.forEach(c => c.setAttribute('aria-pressed', c.dataset.topic === topic));
    $('#count').textContent = n === items.length ? `${n} publications` : `${n} of ${items.length} publications`;
    $('#none').hidden = n > 0;
  }
  const setTopic = t => { topic = t; filter(); };
  q.addEventListener('input', filter);
  chips.forEach(c => c.addEventListener('click', () => setTopic(c.dataset.topic)));
  $$('.topic').forEach(b => b.addEventListener('click', () => { setTopic(b.dataset.topic); $('#publications').scrollIntoView(); }));
  $$('.related').forEach(a => {
    const n = items.filter(li => li.dataset.topics.split(' ').includes(a.dataset.topic)).length;
    a.textContent = `${n} related publications`;
    a.addEventListener('click', () => { q.value = ''; setTopic(a.dataset.topic); });
  });
  $('#clear').addEventListener('click', () => { q.value = ''; setTopic(''); q.focus(); });
  filter();

  async function copy(text, button) {
    const label = button.dataset.label || (button.dataset.label = button.textContent);
    let ok = true;
    try { await navigator.clipboard.writeText(text); } catch {
      const t = document.createElement('textarea');
      t.value = text; t.style.position = 'fixed'; t.style.opacity = 0;
      document.body.append(t); t.select(); ok = document.execCommand('copy'); t.remove(); button.focus();
    }
    button.textContent = ok ? 'Copied' : 'Press and hold to copy';
    clearTimeout(button.timer);
    button.timer = setTimeout(() => { button.textContent = label; }, 1800);
  }
  $$('.copy').forEach(b => b.addEventListener('click', () => {
    const li = b.closest('li'), venue = $('.venue', li).cloneNode(true), doi = $('a[href*="doi.org"]', venue);
    if (doi) doi.remove();
    const when = li.dataset.date || $('.when', li).textContent;
    let where = venue.textContent.trim();
    if (li.dataset.date) where = where.replace(/, (March|April) \d+–\d+\./, '.');
    copy(`${$('.by', li).textContent.trim()} (${when}). ${$('.title', li).textContent.trim()}. ${where}${doi ? ' ' + doi.href : ''}`, b);
  }));
  $('#copymail').addEventListener('click', e => copy('mojgan@msu.edu', e.currentTarget));

  /* Experience schedule */
  const now = new Date(), month = (y, m) => y * 12 + m;
  const today = month(now.getFullYear(), now.getMonth()) + now.getDate() / 31;
  const start = month(2020, 8), end = today + 3, pct = m => (m - start) / (end - start) * 100;
  const parse = s => { const [y, m] = s.split('-').map(Number); return month(y, m - 1); };
  const sched = $('#sched'), ticks = [];
  for (let y = 2021; month(y, 0) < end; y++) ticks.push(y);
  const grid = ticks.map(y => { const i = document.createElement('u'); i.style.left = pct(month(y, 0)) + '%'; return i; });
  ticks.forEach(y => {
    if (end - month(y, 0) < 5) return;
    const s = document.createElement('span'); s.textContent = y; s.style.left = pct(month(y, 0)) + '%'; $('#axis').append(s);
  });
  const jobs = $$('.job');
  jobs.forEach(j => {
    const track = $('.track', j), bar = $('i', track), a = parse(j.dataset.from), z = j.dataset.to ? parse(j.dataset.to) + 1 : today;
    bar.style.left = pct(a) + '%'; bar.style.width = pct(z) - pct(a) + '%';
    if (!j.dataset.to) j.classList.add('now');
    const line = document.createElement('em'); line.style.left = pct(today) + '%';
    track.prepend(...grid.map(g => g.cloneNode()), line);
  });
  const label = document.createElement('span');
  label.className = 'today'; label.textContent = 'Today'; label.style.left = pct(today) + '%'; $('#axis').append(label);
  // Drop a year label that would sit under "Today" on a narrow screen.
  const fit = new ResizeObserver(() => {
    const edge = label.getBoundingClientRect().left - 6;
    $$('#axis span:not(.today)').forEach(s => { s.style.visibility = s.getBoundingClientRect().right > edge ? 'hidden' : ''; });
  });
  fit.observe($('#axis'));
  const all = $('#openall');
  const sync = () => { const open = jobs.every(j => j.open); all.setAttribute('aria-expanded', open); all.textContent = open ? 'Hide all details' : 'Show all details'; };
  all.addEventListener('click', () => { const open = !jobs.every(j => j.open); jobs.forEach(j => { j.open = open; }); sync(); });
  jobs.forEach(j => j.addEventListener('toggle', sync));
  addEventListener('beforeprint', () => jobs.forEach(j => { j.open = true; }));

  /* Navigation */
  const menu = $('#menu'), bar = $('#bar');
  const shut = () => { bar.classList.remove('open'); menu.setAttribute('aria-expanded', false); };
  menu.addEventListener('click', () => menu.setAttribute('aria-expanded', bar.classList.toggle('open')));
  addEventListener('keydown', e => { if (e.key === 'Escape' && bar.classList.contains('open')) { shut(); menu.focus(); } });
  const links = $$('#nav a'), spots = links.map(a => $(a.getAttribute('href')));
  links.forEach(a => a.addEventListener('click', shut));
  function where() {
    let at = -1;
    spots.forEach((s, i) => { if (s.getBoundingClientRect().top < innerHeight * 0.4) at = i; });
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) at = links.length - 1;
    links.forEach((a, i) => i === at ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
  }
  addEventListener('scroll', where, { passive: true });
  addEventListener('resize', where);
  where();
})();
