# SPENT: a one-off edit, already applied to the page. Kept for the record only.
# It rewrote index.html in place and expected to be run from the repository root;
# the page it edits is now docs/index.html.

import re

s = open('index.html').read()

# --- markup: avatar and name on one line, so the name sits on the quote's first line
old_who = '''          <div class="rec__who">
            <img class="rec__photo" src="img/rec-menna-hamed.jpg" alt="Menna Hamed" width="100" height="100" loading="lazy" decoding="async">
            <p class="rec__name">Menna Hamed</p>'''
new_who = '''          <div class="rec__who">
            <div class="rec__id">
              <img class="rec__photo" src="img/rec-menna-hamed.jpg" alt="Menna Hamed" width="100" height="100" loading="lazy" decoding="async">
              <p class="rec__name">Menna Hamed</p>
            </div>'''
assert s.count(old_who) == 1
s = s.replace(old_who, new_who)

# --- CSS: replace the whole recommendation block with one that sits on the plate grid
start = s.index('.section__ar{font-family:var(--font-ar)')
end = s.index('@media (max-width:700px){.section__index{display:flex')
end = s.index('\n', end) + 1
block = '''.rec{list-style:none;margin:0;padding:0}
.rec__row{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));column-gap:var(--gutter);align-items:start;padding:clamp(26px,3vw,42px) 0;border-bottom:1px solid var(--rule)}
.rec__row:last-child{border-bottom:0;padding-bottom:0}
.rec__who{grid-column:1 / span 4;display:grid;gap:10px;align-content:start;justify-items:start}
.rec__id{display:flex;align-items:center;gap:14px}
.rec__photo{width:46px;height:46px;border-radius:50%;object-fit:cover;border:1px solid rgba(210,167,90,.38);filter:grayscale(.12);flex:none}
.rec__name{font-family:var(--font-body);font-size:var(--fs-body);color:var(--ink);letter-spacing:.01em}
.rec__role{font-size:var(--fs-xs);color:var(--ink-2);line-height:1.5}
.rec__rel{font-family:var(--font-mono);font-size:var(--fs-micro);letter-spacing:.1em;text-transform:uppercase;color:var(--ink-3);line-height:1.6}
.rec__quote{grid-column:5 / -1;position:relative;margin:0;padding-inline-start:clamp(24px,2.6vw,40px);padding-top:11px;color:var(--ink-2);font-size:clamp(15px,1.15vw,17px);line-height:1.8}
.rec__quote::before{content:"\\201C";position:absolute;inset-inline-start:0;top:3px;font-family:var(--font-display);font-size:42px;line-height:1;color:rgba(210,167,90,.55)}
.rec__quote p{margin:0}
@media (max-width:900px){.rec__who,.rec__quote{grid-column:1 / -1}.rec__row{row-gap:18px}.rec__quote{padding-top:0}.rec__quote::before{top:-4px}}
'''
s = s[:start] + block + s[end:]

open('index.html', 'w').write(s)
print('ok')
