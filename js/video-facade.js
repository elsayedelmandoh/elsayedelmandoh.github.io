/* Click-to-load demo videos: nothing from YouTube is requested until the
   visitor presses play, and the player is served from youtube-nocookie.com. */
(function () {
  'use strict';
  var buttons = document.querySelectorAll('button.vid[data-yt]');
  Array.prototype.forEach.call(buttons, function (btn) {
    btn.addEventListener('click', function () {
      var id = (btn.getAttribute('data-yt') || '').trim();
      if (!id) return;
      var frame = document.createElement('iframe');
      frame.src = 'https://www.youtube-nocookie.com/embed/' + id +
        '?autoplay=1&rel=0&modestbranding=1&playsinline=1';
      frame.title = btn.getAttribute('aria-label') || 'Demo video';
      frame.className = 'vid__frame';
      frame.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
      frame.setAttribute('allowfullscreen', '');
      frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      btn.replaceWith(frame);
    });
  });
})();
