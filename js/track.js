/* ============================================================
   Site signals — page views, time on page, scroll depth, field
   Core Web Vitals, and clicks on the three things that matter
   (CV, LinkedIn, email).

   What it sends: the page path, how long the page was open, how far
   down it was read, LCP/CLS/INP, which link was clicked, whether the
   assistant was used, and whether this browser has been here before.
   Nothing else. No cookie, no user agent, no IP, nothing about the
   person. The "returning" flag and the session token are this site's
   own localStorage and sessionStorage and never leave it: the token is
   a random string that dies with the tab, so a visit can be measured
   without identifying anyone.

   It posts to the same small Worker the assistant uses. If the Worker
   is down the calls fail silently and the page is unaffected.
   ============================================================ */
(function () {
  'use strict';

  var ENDPOINT = 'https://ask-elsayed.elsayedelmandoh.workers.dev/api/event';
  var VISIT_KEY = 'ee_seen';
  var SESSION_KEY = 'ee_session';
  var LINKEDIN = 'https://www.linkedin.com/in/elsayed-elmandoh-b5849a1b8/';
  var sent = {};

  var visitor = 'new';
  try {
    if (localStorage.getItem(VISIT_KEY)) visitor = 'returning';
    else localStorage.setItem(VISIT_KEY, '1');
  } catch (e) {}

  // A random per-tab token, so pages of one visit can be counted together.
  // It is never stored anywhere but this tab's sessionStorage.
  var session = '';
  try {
    session = sessionStorage.getItem(SESSION_KEY) || '';
    if (!session) {
      session = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      sessionStorage.setItem(SESSION_KEY, session);
    }
  } catch (e) {}

  function send(payload) {
    payload.v = visitor;
    if (session) payload.s = session;
    var body = JSON.stringify(payload);
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'text/plain;charset=UTF-8' }));
        return;
      }
    } catch (e) {}
    try {
      fetch(ENDPOINT, {
        method: 'POST',
        mode: 'cors',
        keepalive: true,
        headers: { 'content-type': 'text/plain;charset=UTF-8' },
        body: body
      });
    } catch (e) {}
  }

  function page() {
    return location.pathname.replace(/\/index\.html$/, '/');
  }

  // ── scroll depth: the furthest point reached, as a percentage ──
  var depth = 0;
  function measureDepth() {
    var doc = document.documentElement;
    var h = Math.max(doc.scrollHeight, document.body ? document.body.scrollHeight : 0);
    var view = window.innerHeight || doc.clientHeight || 0;
    var room = h - view;
    var pct = room <= 0 ? 100 : Math.round(((window.pageYOffset || doc.scrollTop || 0) / room) * 100);
    if (pct > depth) depth = Math.min(100, Math.max(0, pct));
  }
  window.addEventListener('scroll', measureDepth, { passive: true });
  measureDepth();

  // ── field Core Web Vitals ──
  var lcp = 0, cls = 0, inp = 0;
  try {
    if (window.PerformanceObserver) {
      try {
        new PerformanceObserver(function (l) {
          var es = l.getEntries();
          var last = es[es.length - 1];
          if (last) lcp = Math.round(last.startTime);
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      } catch (e) {}
      try {
        new PerformanceObserver(function (l) {
          l.getEntries().forEach(function (e) {
            if (!e.hadRecentInput) cls += e.value;
          });
        }).observe({ type: 'layout-shift', buffered: true });
      } catch (e) {}
      try {
        new PerformanceObserver(function (l) {
          l.getEntries().forEach(function (e) {
            var d = e.duration || 0;
            if (d > inp) inp = Math.round(d);
          });
        }).observe({ type: 'event', durationThreshold: 40, buffered: true });
      } catch (e) {}
    }
  } catch (e) {}

  function vitals() {
    return { lcp: lcp || null, cls: Math.round(cls * 1000) / 1000, inp: inp || null };
  }

  // One page view per page, once.
  if (!sent['view:' + page()]) {
    sent['view:' + page()] = 1;
    var v0 = vitals();
    send({ t: 'pageview', p: page(), lcp: v0.lcp, cls: v0.cls, inp: v0.inp });
  }

  // Time on page, scroll depth and the final vitals, when the page is hidden or left.
  var started = Date.now();
  var dwellSent = false;
  function sendDwell() {
    if (dwellSent) return;
    dwellSent = true;
    measureDepth();
    var ms = Date.now() - started;
    if (ms < 1000) return;
    var v = vitals();
    send({ t: 'dwell', p: page(), d: ms, scroll: depth, lcp: v.lcp, cls: v.cls, inp: v.inp });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') sendDwell();
  });
  window.addEventListener('pagehide', sendDwell);

  // The three clicks worth counting.
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    var type = null;
    if (/\.pdf(\?|$)/i.test(href) && /cv/i.test(href)) type = 'cv';
    else if (href.indexOf(LINKEDIN) === 0) type = 'linkedin';
    else if (href.indexOf('mailto:') === 0) type = 'email';
    if (!type) return;
    send({ t: type, p: page() });
  }, true);

  // The assistant reports its own use through this, so the share of visits
  // that ask something can be read off the same table.
  window.__eeTrack = function (type) {
    if (type !== 'ask') return;
    send({ t: 'ask', p: page() });
  };
})();
