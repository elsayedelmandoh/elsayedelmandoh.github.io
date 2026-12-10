/* ============================================================
   Site signals — page views, time on page, and clicks on the
   three things that matter (CV, LinkedIn, email).

   What it sends: the page path, how long the page was open, which
   of those three was clicked, and whether this browser has been
   here before. Nothing else. No cookie, no id, no user agent, no
   IP, nothing about the person. The "returning" flag is one key in
   this site's own localStorage and never leaves it.

   It posts to the same small Worker the assistant uses. If the
   Worker is down the calls fail silently and the page is unaffected.
   ============================================================ */
(function () {
  'use strict';

  var ENDPOINT = 'https://ask-elsayed.elsayedelmandoh.workers.dev/api/event';
  var VISIT_KEY = 'ee_seen';
  var LINKEDIN = 'https://www.linkedin.com/in/elsayed-elmandoh-b5849a1b8/';
  var sent = {};

  var visitor = 'new';
  try {
    if (localStorage.getItem(VISIT_KEY)) visitor = 'returning';
    else localStorage.setItem(VISIT_KEY, '1');
  } catch (e) {}

  function send(payload) {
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

  // One page view per page, once.
  if (!sent['view:' + page()]) {
    sent['view:' + page()] = 1;
    send({ t: 'pageview', p: page(), v: visitor });
  }

  // Time on page, sent when the page is hidden or left.
  var started = Date.now();
  var dwellSent = false;
  function sendDwell() {
    if (dwellSent) return;
    dwellSent = true;
    var ms = Date.now() - started;
    if (ms < 1000) return;
    send({ t: 'dwell', p: page(), d: ms, v: visitor });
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
    send({ t: type, p: page(), v: visitor });
  }, true);
})();
