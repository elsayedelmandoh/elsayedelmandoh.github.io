/* ============================================================
   Ask Elsayed AI — the site's own assistant
   A floating button that opens a chat panel. It speaks in the first
   person, as Elsayed. Anything about him comes from this site's
   published text: data/elsayed-profile.json is generated from
   index.html, so it cannot claim more than the page does. A small set
   of general AI answers covers questions about the field that the site
   never claims, and those are marked as general in the answer. Anything
   else it declines and points at his email.

   Two layers:
   1. local  — BM25 over the profile, curated answers, no network
               beyond loading the profile file itself. Always works.
   2. fluent — optional. If CFG.endpoint is set, the question and
               the retrieved passages go to a small proxy that holds
               the model key server-side; on any failure the local
               answer is used instead. The key is never in this file.

   No key in this file and no cookies. A question is logged, with the answer it was given, so the answers can be improved; nothing else is kept.
   ============================================================ */
(function () {
  'use strict';

  var CFG = {
    endpoint: 'https://ask-elsayed.elsayedelmandoh.workers.dev', // fluent layer (Cloudflare Worker, key stays server-side)
    // The fluent layer is back on: its prompt now answers in his own voice, in
    // Egyptian Arabic when the visitor writes Arabic, and routes money and
    // availability to his email. Turn this off to answer from the corpus alone.
    fluent: true,
    profileUrl: 'data/elsayed-profile.json?v=34', // bump with the corpus: Pages caches for ten minutes
    email: 'elsayedelmandoh7@gmail.com',
    topK: 3,
    minScore: 2.6,                // below this, the site has nothing to say
    fluentTimeout: 14000
  };

  var T = {
    en: {
      fab: 'Ask Elsayed AI',
      title: 'Ask Elsayed AI',
      sub: 'My work, my projects, and general AI',
      placeholder: 'Ask about my work, projects, skills…',
      send: 'Send',
      close: 'Close',
      greeting: 'Hello. Ask me about my work, projects, services, education, awards or how to reach me, and I answer from this site. I also take general AI questions that are not about me.',
      chips: ['What have I built?', 'My experience', 'Skills and stack', 'Am I available?'],
      from: 'From',
      site: 'the site',
      unknown: 'I do not cover that here, and I would rather say so than guess. Write to me directly: ',
      emailBtn: 'Write to Elsayed',
      cite: 'Plate',
      note: 'Site answers are read from this site. General AI answers come from the model. Questions may be logged to improve the answers.',
      thinking: 'Reading the site…',
      fallback: 'From my site\'s text.',
      generalNote: 'General background, not from this site',
      meta: {
        identity: "I'm Elsayed. Ask me about my work, my projects, my skills or how to reach me. I answer from this site, and I take general AI questions that aren't about me. Or just email me: elsayedelmandoh7@gmail.com.",
        greeting: "Hi. Ask me about my work, projects, skills or availability, and I answer from what this site says. General AI questions are welcome too."
      }
    },
    ar: {
      fab: 'اسأل السيد',
      title: 'اسأل السيد',
      sub: 'شغلي، مشاريعي، وأسئلة عامة عن الذكاء الاصطناعي',
      placeholder: 'اسأل عن شغلي، مشاريعي، مهاراتي…',
      send: 'إرسال',
      close: 'إغلاق',
      greeting: 'أهلاً. اسألني عن شغلي، مشاريعي، خدماتي، تعليمي، جوائزي، أو إزاي توصلني، وبجاوبك من الموقع. وبقبل كمان أسئلة عامة عن الذكاء الاصطناعي مش عني.',
      chips: ['بنيت إيه؟', 'خبرتي', 'المهارات', 'متاح للشغل؟'],
      from: 'من',
      site: 'الموقع',
      unknown: 'الحاجة دي مش موجودة عندي هنا، وأفضل أقول كده بدل ما أخمّن. اكتبلي مباشرة: ',
      emailBtn: 'اكتب للسيد',
      cite: 'لوحة',
      note: 'إجابات الموقع من الموقع. الإجابات العامة من الموديل. الأسئلة ممكن تتسجل عشان الإجابات تتحسن.',
      thinking: 'بقرأ الموقع…',
      fallback: 'من نص موقعي.',
      generalNote: 'معرفة عامة، مش من الموقع',
      meta: {
        identity: 'أنا السيد. اسألني عن شغلي، مشاريعي، مهاراتي أو إزاي توصلني. بجاوب من الموقع، وبقبل أسئلة عامة عن الذكاء الاصطناعي مش عني. أو ابعتلي على elsayedelmandoh7@gmail.com.',
        greeting: 'أهلاً. اسألني عن شغلي، مشاريعي، مهاراتي، أو إني متاح للشغل، وبجاوب من اللي الموقع بيقوله. والأسئلة العامة عن الذكاء الاصطناعي كمان مرحّب بيها.'
      }
    }
  };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var el = function (tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  /* ── text handling ─────────────────────────────────────── */

  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '')   // Arabic tashkeel + tatweel
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/[’'`´]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isArabic(s) { return /[\u0600-\u06ff]/.test(s || ''); }

  var STOP = ('a an the and or of to in on for with is are was were be been being do does did what which who whom how why ' +
    'when where can could would should i you he she it they me him his her them their this that these those there here ' +
    'about tell give show please your my more most any all some from as at by not no yes just also very much many ' +
    'في من علي على عن الي إلى ان أن انه إنه هو هي هم كان كانت يكون مع ايه إيه دا ده دي كده ازاي إزاي ليه لماذا هل ممكن ' +
    'اكون أكون عند عندك عنده فيه فيها اللي التي الذي ما ماذا يا لو كمان برضو برضه').split(/\s+/);

  function tokens(s) {
    var out = [], seen = {};
    var parts = norm(s).split(/[^\p{L}\p{N}+#._-]+/u);
    for (var i = 0; i < parts.length; i++) {
      var t = parts[i].replace(/^[._-]+|[._-]+$/g, '');
      if (!t || t.length < 2) continue;
      if (STOP.indexOf(t) !== -1) continue;
      if (seen[t]) continue;
      seen[t] = 1;
      out.push(t);
    }
    return out;
  }

  var SYN = {
    llm: ['language model', 'llms', 'gpt', 'generative'], nlp: ['natural language processing', 'text'],
    rag: ['retrieval', 'hybrid', 'retrieval augmented'], cv: ['resume', 'curriculum vitae', 'السيرة'],
    resume: ['cv', 'السيرة'], job: ['role', 'hiring', 'position', 'opportunity', 'available'],
    hire: ['hiring', 'job', 'role', 'available', 'recruit'], study: ['education', 'degree', 'university', 'msc', 'bsc'],
    uni: ['university', 'queens', 'eru'], masters: ['msc', 'master', 'thesis', 'queens'],
    thesis: ['minimallm', 'msc', 'research'], paper: ['luhme', 'publication', 'research'],
    email: ['contact', 'reach', 'mail'], contact: ['email', 'reach', 'linkedin', 'phone'],
    experience: ['work', 'job', 'career', 'employer', 'role'], work: ['experience', 'job', 'employer'],
    skill: ['skills', 'stack', 'tools', 'expertise'], project: ['projects', 'built', 'build'],
    award: ['awards', 'competition', 'hackathon', 'prize'], cert: ['certificate', 'certification', 'credly'],
    teach: ['teaching', 'instructor', 'students', 'taught'], who: ['about', 'biography', 'background'],
    salary: ['pay', 'compensation', 'راتب'], agent: ['agents', 'langgraph', 'langchain'],
    'خبره': ['experience', 'work', 'شغل'], 'مشاريع': ['projects'], 'مهارات': ['skills'], 'تعليم': ['education'],
    'شغل': ['experience', 'work'], 'تواصل': ['contact', 'email'], 'ماجستير': ['msc', 'queens']
  };

  /* ── state ─────────────────────────────────────────────── */

  var data = null, loading = null;
  var lang = 'en';
  var fluentFailures = 0;
  var open = false, busy = false, lastFocus = null;
  var ui = {};

  // Chrome (labels, greeting, chips, notes) is English on every page of the site.
  // The answers still follow the language the visitor writes in.
  function L() { return T.en; }

  /* ── load + index ──────────────────────────────────────── */

  function load() {
    if (data) return Promise.resolve(data);
    if (loading) return loading;
    loading = fetch(CFG.profileUrl, { cache: 'force-cache' })
      .then(function (r) {
        if (!r.ok) throw new Error('profile ' + r.status);
        return r.json();
      })
      .then(function (p) {
        p.chunks.forEach(function (c, i) {
          c.id = i;
          c.tokens = tokens(c.title + ' ' + c.text);
          c.len = c.tokens.length;
          var tf = {};
          c.tokens.forEach(function (t) { tf[t] = (tf[t] || 0) + 1; });
          c.tf = tf;
        });
        var df = {}, total = 0;
        p.chunks.forEach(function (c) {
          total += c.len;
          Object.keys(c.tf).forEach(function (t) { df[t] = (df[t] || 0) + 1; });
        });
        p.df = df;
        p.avgdl = total / Math.max(1, p.chunks.length);
        data = p;
        return p;
      });
    return loading;
  }

  var K1 = 1.4, B = 0.72;

  function idf(t) {
    var n = data.chunks.length, d = data.df[t] || 0;
    return Math.log(1 + (n - d + 0.5) / (d + 0.5));
  }

  function expand(q) {
    var base = tokens(q), out = base.slice();
    base.forEach(function (t) {
      var syn = SYN[t];
      if (syn) syn.forEach(function (s) {
        tokens(s).forEach(function (x) { if (out.indexOf(x) === -1) out.push(x); });
      });
    });
    return out;
  }

  function rank(q) {
    var base = tokens(q), qt = expand(q);
    if (!qt.length) return [];
    // a chunk has to match most of what was asked, not one common word
    var need = base.length <= 2 ? 1 : Math.ceil(base.length * 0.6);
    var out = [];
    data.chunks.forEach(function (c) {
      var matchedBase = 0;
      base.forEach(function (t) { if (c.tf[t]) matchedBase++; });
      if (matchedBase < need) return;
      var s = 0;
      qt.forEach(function (t) {
        var f = c.tf[t];
        if (!f) return;
        // a synonym counts, but the words actually asked count more
        var w = base.indexOf(t) !== -1 ? 1 : 0.3;
        s += w * idf(t) * (f * (K1 + 1)) / (f + K1 * (1 - B + B * c.len / data.avgdl));
      });
      // a hit in the title is worth more than a hit in a long paragraph
      base.forEach(function (t) { if (c.tf[t] && tokens(c.title).indexOf(t) !== -1) s += 0.4 * idf(t); });
      // a section's one-line intro is orientation, not an answer
      if (c.kind === 'section') s *= 0.45;
      out.push({ chunk: c, score: s });
    });
    return out.sort(function (a, b) { return b.score - a.score; });
  }

  // Arabic runs its letters together inside a word, so a plain substring test
  // made the one-word phrase "أجر" fire inside "المتاجر" and "إلكترو" inside
  // "الإلكترونية", which handed visitors a confident wrong answer. A phrase
  // now has to match whole words, on both ends.
  function arWords(s) {
    return String(s || '').replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
  }
  // A word may carry a possessive clitic and still be the same word, so
  // "مهاراتك" counts as "مهارات". Nothing else is allowed to hang off it.
  var AR_CLITIC = ['ه', 'ها', 'هم', 'هن', 'ك', 'كم', 'كن', 'نا', 'ي'];
  var AR_PREFIX = ['وال', 'بال', 'كال', 'فال', 'ال', 'لل'];
  function arStrip(w) {
    for (var i = 0; i < AR_PREFIX.length; i++) {
      var p = AR_PREFIX[i];
      if (w.length > p.length + 1 && w.indexOf(p) === 0) return w.slice(p.length);
    }
    return w;
  }
  function arWordHit(qw, pw) {
    if (qw === pw) return true;
    var qb = arStrip(qw), pb = arStrip(pw);
    if (qb === pb) return true;
    if (qb.indexOf(pb) !== 0) return false;
    return AR_CLITIC.indexOf(qb.slice(pb.length)) !== -1;
  }
  function hasPhrase(nq, np) {
    if (!np) return false;
    if (/[\u0600-\u06ff]/.test(np)) {
      var p = arWords(np), qw = arWords(nq).split(' '), pw = p.split(' ');
      if (!p || pw.length > qw.length) return false;
      for (var i = 0; i + pw.length <= qw.length; i++) {
        var ok = true;
        for (var j = 0; j < pw.length; j++) {
          var hit = (j === pw.length - 1) ? arWordHit(qw[i + j], pw[j]) : qw[i + j] === pw[j];
          if (!hit) { ok = false; break; }
        }
        if (ok) return true;
      }
      return false;
    }
    var esc = np.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(^|[^\\p{L}\\p{N}])' + esc + '($|[^\\p{L}\\p{N}])', 'u').test(nq);
  }

  function curated(q) {
    var nq = norm(q), best = null, bestScore = 0;
    (data.answers || []).forEach(function (a) {
      var s = 0;
      (a.phrases || []).forEach(function (p) {
        var np = norm(p);
        if (!hasPhrase(nq, np)) return;
        s = Math.max(s, np.split(' ').length * 6 + np.length / 4);
      });
      if (s > bestScore) { bestScore = s; best = a; }
    });
    return bestScore >= 6 ? best : null;
  }

  function clip(text, n) {
    if (text.length <= n) return text;
    var cut = text.slice(0, n);
    var stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('؟ '), cut.lastIndexOf('! '));
    return (stop > n * 0.5 ? cut.slice(0, stop + 1) : cut.replace(/[,;: ]+\S*$/, '') + '…');
  }

  /* ── who the bot is, and hello ─────────────────────────── */
  // Two kinds of message are about the assistant itself, not about him: a
  // question about who is answering, and a plain greeting. They get a short
  // human reply instead of the abstain line, which is for questions about him
  // that the site cannot answer. Nothing here claims anything about him that
  // the site does not already say.

  // "Who are you" is not here on purpose: that is a question about him, and the
  // biography entry answers it properly. Only questions about the bot itself,
  // its name and how it works land in the short identity line.
  var META_EN = [
    /\bwhat (are|r|is) (you|u)\b/,
    /\bwho r u\b/,
    /\bare you (a |an |the )?(bot|robot|ai|human|real|person|assistant|chatbot|chatgpt|gemini|gpt)\b/,
    /\bwhat (can|do) you do\b/,
    /\bwho (made|built|created|trained|programmed) you\b/,
    /\bwhat('s| is) your name\b/,
    /\bhow do you work\b/,
    /\bwhat is this (chat|bot|assistant)\b/
  ];

  var META_AR = [
    /(انت|انتي) (ايه|إيه)(\s|$)/,
    /انت (بوت|روبوت|ذكاء|مساعد|برنامج|شات)/,
    /بتعمل (ايه)/,
    /مين (عملك|بناك|صنعك|طورك)/,
    /اسمك (ايه|مين)/,
    /بتشتغل ازاي/
  ];

  var HELLO_EN = /^(hi|hey|hello|yo|hola|salam|salaam|salam alaikum|assalamu alaikum|good (morning|afternoon|evening)|greetings|howdy)\b/;
  var HELLO_AR = /^(اهلا|هاي|هلا|مرحبا|السلام عليكم|سلام|صباح الخير|مساء الخير|ازيك)/;

  function matchMeta(q) {
    var nq = norm(q).replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (!nq) return null;
    var ar = isArabic(q);
    var pats = ar ? META_AR : META_EN;
    for (var i = 0; i < pats.length; i++) {
      if (pats[i].test(nq)) return 'identity';
    }
    if (nq.split(' ').length <= 4 && (ar ? HELLO_AR : HELLO_EN).test(nq)) return 'greeting';
    return null;
  }

  /* ── the local answer ──────────────────────────────────── */

  function answerLocal(q) {
    var arabic = isArabic(q);
    var t = T[arabic ? 'ar' : 'en'];
    var meta = matchMeta(q);
    if (meta) return { text: t.meta[meta], plates: [], kind: 'meta' };
    var hit = curated(q);
    if (hit) {
      return { text: hit[arabic ? 'ar' : 'en'], plates: hit.plates || [], general: !!hit.general, kind: 'curated' };
    }
    // a question built on words this site never uses has no answer here
    var base = tokens(q);
    var known = base.filter(function (t) { return (data.df[t] || 0) > 0; });
    if (!base.length || known.length / base.length < 0.7) {
      return { text: null, plates: [], kind: 'unknown' };
    }
    var ranked = rank(q);
    if (!ranked.length || ranked[0].score < CFG.minScore) {
      return { text: null, plates: [], kind: 'unknown' };
    }
    var picked = [], seenText = {};
    for (var i = 0; i < ranked.length && picked.length < CFG.topK; i++) {
      var c = ranked[i].chunk;
      if (ranked[i].score < CFG.minScore * 0.62) break;
      var key = c.text.slice(0, 80);
      if (seenText[key]) continue;
      // a named project or role answers as one block, not a mixed plate
      if (picked.length && (picked[0].kind === 'project' || picked[0].kind === 'role') &&
          (c.kind !== picked[0].kind || c.title !== picked[0].title)) continue;
      seenText[key] = 1;
      picked.push(c);
    }
    if (!picked.length) return { text: null, plates: [], kind: 'unknown' };
    var lead = arabic ? 'من موقعي:' : 'From my site:';
    var body = picked.map(function (c) {
      var t = (arabic && c.ar) ? c.ar : c.text;
      t = t.replace(/^This section of the site, /, '');
      if (c.kind === 'project' || c.kind === 'role') t = c.title + ' — ' + t;
      return clip(t, 620);
    }).join('\n\n');
    return {
      text: lead + '\n\n' + body,
      plates: picked.map(function (c) { return c.plate; }).filter(function (v, i, a) { return a.indexOf(v) === i; }),
      kind: 'extract'
    };
  }

  /* ── the fluent layer (optional) ───────────────────────── */

  // The page-visit token track.js keeps in sessionStorage. Same key and the
  // same shape, so a question and the pageviews around it carry one session.
  function sessionId() {
    try {
      var s = sessionStorage.getItem('ee_session');
      if (!s) {
        s = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
        sessionStorage.setItem('ee_session', s);
      }
      return s;
    } catch (e) { return ''; }
  }

  // A question the widget answers without the model is still a question a
  // visitor asked: send it so the log has it, and ignore the receipt.
  // The worker cannot tell a real answer from the decline line, so the page
  // says which one it is showing: meta, curated and extract are answers from
  // this site, unknown is the decline line. Nothing is guessed from the text.
  function logQuestion(q, text, kind) {
    if (!CFG.endpoint) return;
    try {
      fetch(CFG.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        keepalive: true,
        body: JSON.stringify({
          q: q, lang: isArabic(q) ? 'ar' : 'en', context: [],
          local: text, session: sessionId(), mode: 'log',
          local_kind: kind || ''
        })
      }).catch(function () {});
    } catch (e) {}
  }

  function askWorker(q, ctx, localText, kind) {
    if (!CFG.endpoint || fluentFailures >= 2) return Promise.resolve(null);
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, CFG.fluentTimeout);
    return fetch(CFG.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({
        q: q, lang: isArabic(q) ? 'ar' : 'en', context: ctx,
        local: localText || '', session: sessionId(),
        local_kind: kind || ''
      }),
      signal: ctrl.signal
    }).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw new Error('worker ' + r.status);
      return r.json();
    }).then(function (j) {
      if (!j || !j.answer || typeof j.answer !== 'string') throw new Error('shape');
      return j.answer;
    }).catch(function () {
      clearTimeout(timer);
      fluentFailures++;
      return null;
    });
  }

  /* ── rendering ─────────────────────────────────────────── */

  function scrollLog() { ui.log.scrollTop = ui.log.scrollHeight; }

  // The footer disclosure follows the language of the answer on screen. It is
  // driven by isArabic() on the answer text itself, the same test that sets the
  // bubble's direction, so the line and the answer cannot disagree. Before any
  // answer it stays English.
  function setFoot(ar) {
    if (!ui.note) return;
    ui.note.textContent = ar ? T.ar.note : T.en.note;
    if (ar) {
      ui.note.setAttribute('dir', 'rtl');
      ui.note.setAttribute('lang', 'ar');
      ui.note.classList.add('ask-foot--ar');
    } else {
      ui.note.removeAttribute('dir');
      ui.note.removeAttribute('lang');
      ui.note.classList.remove('ask-foot--ar');
    }
  }

  /* ── the reveal ────────────────────────────────────────── */
  // The answer is already computed; this is presentation. Every word goes into
  // the bubble up front and is only hidden, so the bubble takes its final size
  // on the first frame: nothing reflows line by line, and Arabic right-to-left
  // lays out exactly as it will when finished. A tap, or the send button,
  // finishes it at once; reduced motion skips it.

  var activeReveal = null;

  function reveal(row, text, done) {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var b = el('div', 'ask-bubble');
    if (isArabic(text)) { b.setAttribute('dir', 'rtl'); b.classList.add('ask-bubble--ar'); }
    setFoot(isArabic(text));
    var words = [];
    String(text || '').split('\n\n').forEach(function (para, i) {
      if (i) { b.appendChild(el('br')); b.appendChild(el('br')); }
      para.split(/(\s+)/).forEach(function (tok) {
        if (!tok) return;
        if (/^\s+$/.test(tok)) { b.appendChild(document.createTextNode(tok)); return; }
        var w = el('span', 'ask-w');
        w.textContent = tok;
        if (!reduce) w.style.visibility = 'hidden';
        b.appendChild(w);
        words.push(w);
      });
    });
    row.appendChild(b);
    var finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      for (var i = 0; i < words.length; i++) words[i].style.visibility = 'visible';
      row.classList.remove('is-revealing');
      if (activeReveal === finish) activeReveal = null;
      if (done) done();
    }
    if (reduce || !words.length) { finish(); return; }
    row.classList.add('is-revealing');
    activeReveal = finish;
    row.addEventListener('click', finish);
    // five sentences land in about four seconds whatever the word count
    var per = Math.max(12, Math.min(60, 4000 / words.length));
    var i = 0;
    (function step() {
      if (finished) return;
      words[i].style.visibility = 'visible';
      i++;
      if (i >= words.length) { finish(); return; }
      setTimeout(step, per);
    })();
  }

  function bubble(who, text) {
    var row = el('div', 'ask-msg ask-msg--' + who);
    var b = el('div', 'ask-bubble');
    if (isArabic(text)) { b.setAttribute('dir', 'rtl'); b.classList.add('ask-bubble--ar'); }
    if (who === 'bot') setFoot(isArabic(text));
    String(text || '').split('\n\n').forEach(function (para, i) {
      if (i) b.appendChild(el('br'));
      if (i) b.appendChild(el('br'));
      b.appendChild(document.createTextNode(para));
    });
    row.appendChild(b);
    ui.log.appendChild(row);
    scrollLog();
    return row;
  }

  function cites(plates) {
    if (!plates || !plates.length) return null;
    var wrap = el('div', 'ask-cites');
    plates.slice(0, 3).forEach(function (p) {
      var m = /^Plate (\d+):\s*(.+)$/.exec(p);
      if (!m) return;
      var a = el('a', 'ask-cite');
      a.href = '#' + m[2].toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
      a.appendChild(el('span', 'ask-cite__no', L().cite + ' ' + m[1]));
      a.appendChild(el('span', 'ask-cite__name', m[2]));
      a.appendChild(el('span', 'ask-cite__arrow', '↗'));
      a.addEventListener('click', function () { closePanel(); });
      wrap.appendChild(a);
    });
    return wrap.children.length ? wrap : null;
  }

  function unknownAnswer(t) {
    var row = el('div', 'ask-msg ask-msg--bot');
    var b = el('div', 'ask-bubble');
    b.appendChild(document.createTextNode(t.unknown));
    var a = el('a', 'ask-mail', CFG.email);
    a.href = 'mailto:' + CFG.email;
    b.appendChild(a);
    row.appendChild(b);
    var btn = el('a', 'ask-cta', t.emailBtn + ' ↗');
    btn.href = 'mailto:' + CFG.email + '?subject=Question%20from%20your%20site';
    row.appendChild(btn);
    ui.log.appendChild(row);
    scrollLog();
  }

  function typing() {
    var row = el('div', 'ask-msg ask-msg--bot ask-msg--typing');
    var b = el('div', 'ask-bubble');
    b.innerHTML = '<span class="ask-dot"></span><span class="ask-dot"></span><span class="ask-dot"></span>';
    row.appendChild(b);
    row.setAttribute('aria-label', L().thinking);
    ui.log.appendChild(row);
    scrollLog();
    return row;
  }

  function setBusy(v) {
    busy = v;
    ui.send.disabled = v;
    ui.input.disabled = v;
    ui.form.classList.toggle('is-busy', !!v);
  }

  function ask(q) {
    q = String(q || '').trim();
    if (activeReveal) activeReveal();
    if (!q || busy) return;
    lang = isArabic(q) ? 'ar' : 'en';   // answer language only; the panel chrome stays English
    document.documentElement.setAttribute('data-ask-lang', 'en');
    ui.suggest.hidden = true;
    if (window.__eeTrack) window.__eeTrack('ask');
    bubble('user', q);
    ui.input.value = '';
    autosize();
    setBusy(true);
    var dots = typing();

    load().then(function () {
      var local = answerLocal(q);
      if (local.kind === 'meta') {
        dots.remove();
        bubble('bot', local.text);
        logQuestion(q, local.text, 'meta');
        setBusy(false);
        ui.input.focus();
        return;
      }
      if (local.kind === 'unknown') {
        dots.remove();
        unknownAnswer(L());
        logQuestion(q, L().unknown || '', 'unknown');
        setBusy(false);
        ui.input.focus();
        return;
      }
      // A curated answer is his own approved sentence: show it exactly and do
      // not ask the worker to reword it. No fallback note, since it was not asked.
      if (local.kind === 'curated') {
        dots.remove();
        showAnswer(local, null, false);
        logQuestion(q, local.text, 'curated');
        setBusy(false);
        ui.input.focus();
        return;
      }
      var ctx = rank(q).slice(0, 3).map(function (r) {
            var body = (isArabic(q) && r.chunk.ar) ? r.chunk.ar : r.chunk.text;
            return { plate: r.chunk.plate, title: r.chunk.title, text: clip(body, 900) };
          });
      var fluentP = CFG.fluent ? askWorker(q, ctx, local.text, local.kind) : Promise.resolve(null);
      return fluentP.then(function (fluent) {
        dots.remove();
        showAnswer(local, fluent, true);
        setBusy(false);
        ui.input.focus();
      });
    }).catch(function () {
      dots.remove();
      unknownAnswer(L());
      setBusy(false);
    });
  }

  // Renders one answer bubble. asked tells it whether the worker was consulted,
  // so the fallback note only appears when a fluent answer was expected.
  function showAnswer(local, fluent, asked) {
    var text = fluent || local.text;
    var row = el('div', 'ask-msg ask-msg--bot');
    ui.log.appendChild(row);
    scrollLog();
    reveal(row, text, function () {
      if (local.general) {
        row.appendChild(el('p', 'ask-note', L().generalNote));
      } else {
        var c = cites(local.plates);
        if (c) row.appendChild(c);
      }
      if (asked && CFG.fluent && !fluent) {
        row.appendChild(el('p', 'ask-note', L().fallback));
      }
      scrollLog();
    });
  }

  function autosize() {
    ui.input.style.height = 'auto';
    ui.input.style.height = Math.min(ui.input.scrollHeight, 96) + 'px';
  }

  /* ── panel ─────────────────────────────────────────────── */

  function build() {
    if (ui.panel) return;

    var fab = el('button', 'ask-fab');
    fab.type = 'button';
    fab.id = 'ask-fab';
    fab.setAttribute('aria-label', T.en.fab);
    fab.setAttribute('aria-expanded', 'false');
    var ring = el('span', 'ask-fab__ring');
    var img = el('img', 'ask-fab__img');
    img.src = 'img/portrait-elmandoh-2026.jpg';
    img.alt = '';
    img.width = 720; img.height = 964;
    img.loading = 'lazy'; img.decoding = 'async';
    ring.appendChild(img);
    fab.appendChild(ring);
    fab.appendChild(el('span', 'ask-fab__label', T.en.fab));
    fab.addEventListener('click', toggle);
    document.body.appendChild(fab);
    ui.fab = fab;

    var panel = el('section', 'ask-panel');
    panel.id = 'ask-panel';
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'false');
    panel.setAttribute('aria-label', T.en.title);

    var head = el('header', 'ask-head');
    var who = el('div', 'ask-who');
    var mark = el('span', 'ask-who__mark');
    var mimg = el('img', 'ask-who__img');
    mimg.src = 'img/portrait-elmandoh-2026.jpg';
    mimg.alt = '';
    mark.appendChild(mimg);
    who.appendChild(mark);
    var names = el('div', 'ask-who__names');
    names.appendChild(el('p', 'ask-who__title', T.en.title));
    names.appendChild(el('p', 'ask-who__sub', T.en.sub));
    who.appendChild(names);
    head.appendChild(who);
    var closeBtn = el('button', 'ask-close', '✕');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', T.en.close);
    closeBtn.addEventListener('click', closePanel);
    head.appendChild(closeBtn);
    panel.appendChild(head);

    var log = el('div', 'ask-log');
    log.setAttribute('role', 'log');
    log.setAttribute('aria-live', 'polite');
    panel.appendChild(log);

    var suggest = el('div', 'ask-suggest');
    T.en.chips.forEach(function (c) {
      var b = el('button', 'ask-chip', c);
      b.type = 'button';
      b.addEventListener('click', function () { ask(c); });
      suggest.appendChild(b);
    });
    panel.appendChild(suggest);

    var form = el('form', 'ask-form');
    var input = el('textarea', 'ask-input');
    input.rows = 1;
    input.placeholder = T.en.placeholder;
    input.setAttribute('aria-label', T.en.placeholder);
    input.addEventListener('input', autosize);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (activeReveal) { activeReveal(); return; }
        ask(input.value);
      }
    });
    var send = el('button', 'ask-send', '→');
    send.type = 'submit';
    send.setAttribute('aria-label', T.en.send);
    form.appendChild(input);
    form.appendChild(send);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      // A question sent mid-reveal finishes the answer on screen and is then
      // answered itself; the reveal is presentation, never a reason to drop it.
      if (activeReveal) activeReveal();
      ask(input.value);
    });
    panel.appendChild(form);

    var note = el('p', 'ask-foot', T.en.note);
    panel.appendChild(note);

    document.body.appendChild(panel);

    ui.panel = panel; ui.log = log; ui.suggest = suggest; ui.form = form;
    ui.input = input; ui.send = send; ui.note = note;

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && open) closePanel();
    });
  }

  function greet() {
    if (ui.log.children.length) return;
    bubble('bot', L().greeting);
  }

  function openPanel() {
    build();
    if (open) return;
    open = true;
    lastFocus = document.activeElement;
    ui.panel.hidden = false;
    ui.panel.classList.add('is-open');
    ui.fab.classList.add('is-hidden');
    ui.fab.setAttribute('aria-expanded', 'true');
    greet();
    load().catch(function () {});
    setTimeout(function () { ui.input.focus(); }, 60);
  }

  function closePanel() {
    if (!open) return;
    open = false;
    ui.panel.classList.remove('is-open');
    ui.fab.classList.remove('is-hidden');
    ui.fab.setAttribute('aria-expanded', 'false');
    setTimeout(function () { if (!open) ui.panel.hidden = true; }, 220);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function toggle() { open ? closePanel() : openPanel(); }

  /* ── start ─────────────────────────────────────────────── */

  function start() {
    if (document.body) build();
    else document.addEventListener('DOMContentLoaded', build);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  window.AskElsayed = {
    open: openPanel, close: closePanel, ask: ask,
    _local: function (q) { return load().then(function () { return answerLocal(q); }); },
    _rank: function (q) { return load().then(function () { return rank(q).slice(0, 5).map(function (r) { return [r.score.toFixed(2), r.chunk.plate, r.chunk.title]; }); }); }
  };
})();
