/* ── Plates: five cards, then the rest on demand ────────────
   A plate's card list carries data-show-more="5". This file shows the
   first five cards of each such list and puts one control underneath
   that reveals the rest in place. A list with five items or fewer gets
   no control at all.

   One behaviour for the whole site: a card added to any of these lists
   later is folded the same way, with no other change. The count can be
   set per list (data-show-more="3"), and data-show-more="off" opts out.
   ─────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  var DEFAULT_COUNT = 5;

  function build(list) {
    var setting = list.getAttribute('data-show-more');
    if (setting === 'off') return null;
    var count = parseInt(setting, 10);
    if (!isFinite(count) || count < 1) count = DEFAULT_COUNT;

    var items = [].filter.call(list.children, function (el) {
      return el.nodeType === 1;
    });
    if (items.length <= count) return null;

    var folded = items.slice(count);
    if (!list.id) list.id = 'plate-list-' + (list.closest('section[id]') || {}).id;
    if (!list.id || list.id === 'plate-list-undefined') list.id = 'plate-list-' + Math.random().toString(36).slice(2, 7);

    var control = document.createElement('div');
    control.className = 'plate-more';
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn--more';
    button.setAttribute('aria-controls', list.id);
    control.appendChild(button);

    function paint(open) {
      button.setAttribute('aria-expanded', open ? 'true' : 'false');
      button.innerHTML = open
        ? 'Show less <span class="btn__arrow" aria-hidden="true">↑</span>'
        : 'Show ' + folded.length + ' more <span class="btn__arrow" aria-hidden="true">↓</span>';
    }

    folded.forEach(function (el) { el.classList.add('is-folded'); });
    paint(false);

    button.addEventListener('click', function () {
      var open = button.getAttribute('aria-expanded') === 'true';
      folded.forEach(function (el) {
        if (open) {
          el.classList.add('is-folded');
        } else {
          el.classList.remove('is-folded');
          // cards below the fold never met the reveal observer
          if (el.hasAttribute('data-reveal')) el.classList.add('is-in');
        }
      });
      paint(!open);
      // the button keeps focus through a keyboard toggle, so no ring is forced
      // onto a pointer click by calling focus() here
    });

    list.parentNode.insertBefore(control, list.nextSibling);
    return { plate: (list.closest('section[id]') || {}).id || '', shown: count, folded: folded.length };
  }

  function run() {
    var out = [];
    [].forEach.call(document.querySelectorAll('[data-show-more]'), function (list) {
      var made = build(list);
      if (made) out.push(made);
    });
    window.__eeShowMore = out;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run);
  } else {
    run();
  }
})();
