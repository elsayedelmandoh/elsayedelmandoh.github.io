/* ============================================================
   Elsayed Elmandoh — the sheet
   Everything on this page is drawn, not imported: the opening
   is a function of scroll time, the reveals are one observer,
   and the red pen follows the reader.
   Written for this page.
   ============================================================ */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const span = (t, a, b) => clamp((t - a) / (b - a));
  const easeOut = (x) => 1 - Math.pow(1 - x, 3);
  const easeInOut = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── Theme ─────────────────────────────────────────────── */
  const themeBtn = $('#theme-toggle');
  const applyTheme = (theme) => {
    root.setAttribute('data-theme', theme);
    try { localStorage.setItem('ee-theme', theme); } catch (e) { /* private mode */ }
    if (themeBtn) {
      const label = theme === 'dark' ? 'Switch to paper' : 'Switch to dark ink';
      themeBtn.setAttribute('aria-label', label);
      themeBtn.setAttribute('title', label);
    }
  };
  let savedTheme = null;
  try { savedTheme = localStorage.getItem('ee-theme'); } catch (e) { /* private mode */ }
  if (themeBtn) {
    applyTheme(savedTheme === 'light' ? 'light' : 'dark');
    themeBtn.addEventListener('click', () => {
      applyTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    });
  }

  /* ── Reading progress ──────────────────────────────────── */
  const fill = $('#progress-fill');
  const onProgress = () => {
    if (!fill) return;
    const max = document.documentElement.scrollHeight - innerHeight;
    fill.style.width = (max > 0 ? clamp(scrollY / max) * 100 : 0) + '%';
  };
  onProgress();
  addEventListener('scroll', onProgress, { passive: true });
  addEventListener('resize', onProgress);

  /* ── Nav ───────────────────────────────────────────────── */
  const nav = $('#nav');
  const onNav = () => { if (nav) nav.classList.toggle('is-stuck', scrollY > 12); };
  onNav();
  addEventListener('scroll', onNav, { passive: true });

  const burger = $('#nav-burger');
  const links = $('#nav-links');
  if (burger && links) {
    const setOpen = (open) => {
      links.classList.toggle('is-open', open);
      burger.setAttribute('aria-expanded', String(open));
      burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    };
    burger.addEventListener('click', () => setOpen(!links.classList.contains('is-open')));
    $$('a', links).forEach((a) => a.addEventListener('click', () => setOpen(false)));
    addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  }

  /* The secondary plates sit behind "More" on the wide bar */
  const more = $('.nav__more');
  const moreBtn = $('#nav-more-btn');
  if (more && moreBtn) {
    const setMore = (open) => {
      more.classList.toggle('is-open', open);
      moreBtn.setAttribute('aria-expanded', String(open));
    };
    moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setMore(!more.classList.contains('is-open'));
    });
    document.addEventListener('click', (e) => {
      if (!more.contains(e.target)) setMore(false);
    });
    $$('a', more).forEach((a) => a.addEventListener('click', () => setMore(false)));
    addEventListener('keydown', (e) => { if (e.key === 'Escape') setMore(false); });
  }

  /* Which plate you are reading */
  const navLinks = $$('#nav-links a');
  const sections = navLinks
    .map((a) => document.getElementById(a.getAttribute('href').slice(1)))
    .filter(Boolean);
  if ('IntersectionObserver' in window && sections.length) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        navLinks.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === '#' + en.target.id));
        if (moreBtn) moreBtn.classList.toggle('is-active', !!$('.nav__more-panel a.is-active'));
      });
    }, { rootMargin: '-40% 0px -55% 0px' });
    sections.forEach((s) => io.observe(s));
  }

  /* ── Reveals ───────────────────────────────────────────── */
  if ('IntersectionObserver' in window && !reduced) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en, i) => {
        if (!en.isIntersecting) return;
        en.target.style.setProperty('--d', Math.min(i * 70, 280) + 'ms');
        en.target.classList.add('is-in');
        io.unobserve(en.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    $$('[data-reveal]').forEach((el) => io.observe(el));
  } else {
    $$('[data-reveal]').forEach((el) => el.classList.add('is-in'));
  }

  /* ── Counters ──────────────────────────────────────────── */
  const counters = $$('[data-count]');
  const run = (el) => {
    if (el.dataset.done) return;
    el.dataset.done = '1';
    const target = parseFloat(el.dataset.count);
    const dec = parseInt(el.dataset.dec || '0', 10);
    if (!isFinite(target)) return;
    const t0 = performance.now();
    const dur = 1000;
    const step = (now) => {
      const p = easeOut(clamp((now - t0) / dur));
      const v = target * p;
      el.textContent = dec ? v.toFixed(dec) : Math.round(v).toLocaleString('en-US');
      if (p < 1) requestAnimationFrame(step);
      else el.textContent = dec ? target.toFixed(dec) : Math.round(target).toLocaleString('en-US');
    };
    requestAnimationFrame(step);
  };
  if (counters.length) {
    if ('IntersectionObserver' in window && !reduced) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => { if (en.isIntersecting) { run(en.target); io.unobserve(en.target); } });
      }, { threshold: 0.5 });
      counters.forEach((c) => io.observe(c));
    } else counters.forEach(run);
  }

  /* ── The career spine fills as you read ────────────────── */
  const tl = $('#tl');
  const tlFill = $('#tl-fill');
  const items = $$('.tl-item');
  const onTl = () => {
    if (!tl || !tlFill) return;
    const r = tl.getBoundingClientRect();
    const start = innerHeight * 0.62;
    const end = innerHeight * 0.8;
    const total = r.height - (start - end);
    const p = total > 0 ? clamp((start - r.top) / total) : 0;
    tlFill.style.height = (p * 100) + '%';
    items.forEach((it) => {
      const b = it.getBoundingClientRect();
      it.classList.toggle('is-on', b.top < innerHeight * 0.72);
    });
  };
  onTl();
  addEventListener('scroll', onTl, { passive: true });
  addEventListener('resize', onTl);

  /* ══════════════════════════════════════════════════════════
     PROLOGUE — a sheet drawing itself, scrubbed by scroll
     ══════════════════════════════════════════════════════════ */
  const pro = $('#prologue');
  if (!pro || reduced) return;

  const stage = $('#pl-stage');
  const view = pro.querySelector('.prologue__view');
  const grid = $('#pl-grid');
  const skip = $('#pl-skip');
  const hint = $('#pl-hint');

  const el = {
    kicker: $('#pl-kicker'),
    name: $('#pl-name'),
    ar: $('#pl-ar'),
    under: $('#pl-underline'),
    b1: $('#pl-b1'), b2: $('#pl-b2'), b3: $('#pl-b3'),
    claim: $('#pl-claim')
  };

  /* The grid: lines drawn from the middle out */
  let vlines = [], hlines = [];
  const buildGrid = () => {
    grid.innerHTML = '';
    const NS = 'http://www.w3.org/2000/svg';
    vlines = []; hlines = [];
    for (let x = 0; x <= 1600; x += 100) {
      const l = document.createElementNS(NS, 'line');
      l.setAttribute('x1', x); l.setAttribute('y1', 0);
      l.setAttribute('x2', x); l.setAttribute('y2', 900);
      l.setAttribute('stroke-dasharray', 900);
      l.setAttribute('stroke-dashoffset', 900);
      if (x % 500 === 0) l.setAttribute('class', 'is-major');
      grid.appendChild(l); vlines.push(l);
    }
    for (let y = 0; y <= 900; y += 100) {
      const l = document.createElementNS(NS, 'line');
      l.setAttribute('x1', 0); l.setAttribute('y1', y);
      l.setAttribute('x2', 1600); l.setAttribute('y2', y);
      l.setAttribute('stroke-dasharray', 1600);
      l.setAttribute('stroke-dashoffset', 1600);
      if (y % 500 === 0) l.setAttribute('class', 'is-major');
      grid.appendChild(l); hlines.push(l);
    }
    const path = el.under.querySelector('path');
    const len = path.getTotalLength ? path.getTotalLength() : 780;
    path.style.strokeDasharray = len;
    path.style.strokeDashoffset = len;
    el.under.dataset.len = len;
  };

  let tall = false;
  const fit = () => {
    const vw = view.clientWidth;
    const vh = view.clientHeight;
    tall = vh > vw * 1.02;
    const W = tall ? 480 : 1600;
    const H = tall ? 1000 : 900;
    stage.classList.toggle('is-tall', tall);
    stage.style.width = W + 'px';
    stage.style.height = H + 'px';
    grid.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const k = Math.min(vw / W, vh / H);
    stage.style.transform = `translate(${(vw - W * k) / 2}px, ${(vh - H * k) / 2}px) scale(${k})`;
    buildGrid();
    last = -1;
  };

  /* helpers */
  const put = (node, t, a, outAt, o = {}) => {
    if (!node) return;
    const d = o.d || 0.7;
    const p = easeOut(span(t, a, a + d));
    const q = outAt === undefined ? 0 : easeInOut(span(t, outAt, outAt + (o.od || 0.45)));
    node.style.opacity = String(p * (1 - q));
    const dy = (1 - p) * (o.y || 20) - q * (o.oy || 14);
    node.style.transform = `translateY(${dy.toFixed(2)}px)`;
  };
  const wipe = (node, t, a, b) => {
    if (!node) return;
    const p = easeInOut(span(t, a, b));
    node.style.clipPath = `inset(-20% ${((1 - p) * 100).toFixed(2)}% -20% -2%)`;
  };

  const END = 12.5;

  const frame = (t) => {
    /* grid draws first */
    const gv = span(t, 0.1, 1.9);
    vlines.forEach((l, i) => {
      const p = easeOut(span(gv, (i / vlines.length) * 0.75, (i / vlines.length) * 0.75 + 0.35));
      l.setAttribute('stroke-dashoffset', String(900 * (1 - p)));
    });
    const gh = span(t, 0.5, 2.5);
    hlines.forEach((l, i) => {
      const p = easeOut(span(gh, (i / hlines.length) * 0.8, (i / hlines.length) * 0.8 + 0.35));
      l.setAttribute('stroke-dashoffset', String(1600 * (1 - p)));
    });

    /* the name, then the Arabic name, then the pen line */
    wipe(el.name, t, 1.5, 3.0);
    el.name.style.opacity = String(1 - easeInOut(span(t, 4.2, 4.9)));
    el.name.style.transform = `translateY(${-18 * easeInOut(span(t, 4.2, 4.9))}px)`;

    put(el.kicker, t, 2.9, 4.2, { y: 14 });
    put(el.ar, t, 2.3, 4.3, { y: 14 });

    const up = el.under.querySelector('path');
    const len = Number(el.under.dataset.len || 780);
    const pu = easeInOut(span(t, 2.5, 3.4)) * (1 - easeInOut(span(t, 4.2, 4.8)));
    up.style.strokeDashoffset = String(len * (1 - pu));
    el.under.style.opacity = t > 2.4 && t < 4.9 ? '1' : '0';

    /* the three beats land and stay */
    put(el.b1, t, 5.2, undefined, { d: 0.6, y: 26 });
    put(el.b2, t, 6.4, undefined, { d: 0.6, y: 26 });
    put(el.b3, t, 7.6, undefined, { d: 0.6, y: 26 });

    /* the claim lands under them, one frame */
    put(el.claim, t, 9.2, undefined, { d: 0.7, y: 16 });

    /* the sheet closes on the merged frame */
    const fade = 1 - easeInOut(span(t, 11.4, 12.4));
    grid.style.opacity = String(0.15 + 0.85 * fade);

    hint.style.opacity = String(clamp(span(t, 2.8, 3.4)) * (1 - clamp(span(t, 3.6, 4.2))));
    skip.style.opacity = String(1 - clamp(span(t, 10.4, 11.4)));
  };

  /* scroll → time */
  const AUTO = 3.5;
  let t0 = performance.now();
  let shown = 0;
  let last = -1;
  let raf = 0;

  const progress = () => clamp((scrollY - pro.offsetTop) / Math.max(1, pro.offsetHeight - innerHeight));

  const setChrome = () => {
    const on = scrollY < pro.offsetTop + pro.offsetHeight - innerHeight * 0.9;
    root.classList.toggle('is-prologue', on);
    if (!on) {
      try { sessionStorage.setItem('ee-intro', '1'); } catch (e) { /* ignore */ }
    }
  };

  const tick = (now) => {
    raf = 0;
    const p = progress();
    const auto = Math.min(AUTO, (now - t0) / 1000);
    const target = p > 0 ? AUTO + p * (END - AUTO) : auto;
    shown += (target - shown) * (Math.abs(target - shown) > 3 ? 1 : 0.16);
    if (Math.abs(target - shown) < 0.002) shown = target;
    if (Math.abs(shown - last) > 0.0006) { frame(shown); last = shown; }
    setChrome();
    if (shown !== target || auto < AUTO) raf = requestAnimationFrame(tick);
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(tick); };

  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', () => { fit(); wake(); });

  if (skip) {
    skip.addEventListener('click', () => {
      try { sessionStorage.setItem('ee-intro', '1'); } catch (e) { /* ignore */ }
      scrollTo({ top: pro.offsetTop + pro.offsetHeight, behavior: 'instant' });
    });
  }

  fit();
  t0 = performance.now();
  frame(0);
  wake();

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { fit(); wake(); });
  }

  /* Watched already in this tab: open at the hero. */
  if (root.classList.contains('intro-seen')) {
    const jump = () => {
      scrollTo({ top: pro.offsetTop + pro.offsetHeight, behavior: 'instant' });
      root.classList.remove('intro-seen');
      setChrome();
    };
    if (document.readyState === 'complete') jump();
    else addEventListener('DOMContentLoaded', jump, { once: true });
  }
})();
