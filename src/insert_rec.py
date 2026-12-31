# SPENT: a one-off edit, already applied to the page. Kept for the record only.
# It rewrote index.html in place and expected to be run from the repository root;
# the page it edits is now docs/index.html.

import re

s = open('index.html').read()

section = '''
  <section class="section" id="recommendations">
      <header class="section__head" data-reveal>
        <p class="section__index">
          <span class="section__no">Plate 11: Recommendations</span>
          <span class="section__ar" lang="ar" dir="rtl">ما يقوله الناس</span>
        </p>
        <h2 class="section__title display">What the people I worked with <span class="mark">say</span>.</h2>
        <p class="section__sub">Recommendations left on LinkedIn, quoted as written.</p>
      </header>

      <ol class="rec">
        <li class="rec__row" data-reveal>
          <div class="rec__who">
            <img class="rec__photo" src="img/rec-menna-hamed.jpg" alt="Menna Hamed" width="100" height="100" loading="lazy" decoding="async">
            <p class="rec__name">Menna Hamed</p>
            <p class="rec__role">Freelance Data Analyst | Data Analytics &amp; Visualization Expert | Tech Instructor &amp; Mentor @ Udacity | Freelancing Coach @ EYouth | Empowering Learners with Digital &amp; Analytical Skills</p>
            <p class="rec__rel">December 28, 2025 · Menna was Elsayed’s teacher</p>
          </div>
          <blockquote class="rec__quote">
            <p>He is a proactive and interactive student with a strong willingness to learn. He consistently engaged in discussions, showed initiative, and demonstrated genuine curiosity. I highly recommend him.</p>
          </blockquote>
        </li>
      </ol>
    </section>
'''

anchor = '  <section class="section" id="contact">'
assert s.count(anchor) == 1
s = s.replace(anchor, section + anchor)

# nav: add the new plate and renumber contact
nav_old = '      <a href="#contact" data-n="11">Contact</a>'
nav_new = ('      <a href="#recommendations" data-n="11">Recommendations</a>\n'
           '      <a href="#contact" data-n="12">Contact</a>')
assert s.count(nav_old) == 1
s = s.replace(nav_old, nav_new)

plate_old = '<span class="section__no">Plate 11: Contact</span>'
plate_new = '<span class="section__no">Plate 12: Contact</span>'
assert s.count(plate_old) == 1
s = s.replace(plate_old, plate_new)

css_anchor = '.contact{margin-top:clamp(34px,3.6vw,54px);padding-top:clamp(22px,2.4vw,30px);border-top:1px solid var(--rule)}'
css = css_anchor + '''
.section__ar{font-family:var(--font-ar);font-size:var(--fs-sm);color:var(--ink-3);margin-inline-start:14px}
.rec{list-style:none;margin:clamp(28px,3.4vw,48px) 0 0;padding:0;border-top:1px solid var(--rule)}
.rec__row{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,7fr);gap:clamp(24px,3.4vw,60px);padding:clamp(26px,3vw,42px) 0;border-bottom:1px solid var(--rule)}
.rec__who{display:grid;gap:10px;align-content:start;justify-items:start}
.rec__photo{width:56px;height:56px;border-radius:50%;object-fit:cover;border:1px solid rgba(210,167,90,.38);filter:grayscale(.12)}
.rec__name{font-family:var(--font-body);font-size:var(--fs-body);color:var(--ink);letter-spacing:.01em}
.rec__role{font-size:var(--fs-xs);color:var(--ink-2);line-height:1.5;max-width:34ch}
.rec__rel{font-family:var(--font-mono);font-size:var(--fs-micro);letter-spacing:.1em;text-transform:uppercase;color:var(--ink-3);line-height:1.6}
.rec__quote{position:relative;margin:0;padding-inline-start:clamp(24px,2.6vw,40px);color:var(--ink-2);font-size:clamp(15px,1.15vw,17px);line-height:1.8}
.rec__quote::before{content:"\\201C";position:absolute;inset-inline-start:0;top:-8px;font-family:var(--font-display);font-size:42px;line-height:1;color:rgba(210,167,90,.55)}
.rec__quote p{margin:0}
@media (max-width:900px){.rec__row{grid-template-columns:1fr;gap:18px}}'''
assert s.count(css_anchor) == 1
s = s.replace(css_anchor, css)

open('index.html', 'w').write(s)
print('inserted')
