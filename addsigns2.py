import json, re

s = open('index.html').read()
sigs = json.load(open('/tmp/egsig.json'))
old = open('/tmp/rail_inner3.txt').read()
svgs = re.findall(r'<svg.*?</svg>', old, re.S)
base = svgs[:7]


def reindex(svg, i):
    return re.sub(r'style="--i:\d+"', 'style="--i:%d"' % i, svg)


marks = [reindex(x, i) for i, x in enumerate(base)]
for k, g in enumerate(sigs):
    w, h = g['w'], g['h']
    vw, vh = w + 6, h + 6
    marks.append(
        '<svg class="hcolumn__sign hcolumn__name hcolumn__name--eg" '
        'viewBox="-3 -3 %.1f %.1f" style="--i:%d">'
        '<rect x="-3" y="-3" width="%.1f" height="%.1f" vector-effect="non-scaling-stroke"/>'
        '<path vector-effect="non-scaling-stroke" d="%s"/></svg>'
        % (vw, vh, len(base) + k, vw, vh, g['d'])
    )
inner = ''.join(marks)
n = 0
for tag in ('div', 'span'):
    pat = re.compile(r'<%s class="hcolumn__col">.*?</%s>' % (tag, tag), re.S)
    new = '<%s class="hcolumn__col">%s</%s>' % (tag, inner, tag)
    s, c = pat.subn(new, s)
    n += c
assert n == 2, n

css_anchor = '.hcolumn__name{width:100%;max-width:5.2vh;height:5.2vh;opacity:.85}'
css_new = (css_anchor +
           '\n.hcolumn__name--eg{stroke-width:2.4}'
           '\n.hcolumn__name--eg rect{fill:none;stroke:currentColor;stroke-width:2.4}')
assert s.count(css_anchor) == 1
s = s.replace(css_anchor, css_new)

open('index.html', 'w').write(s)
print('marks', len(marks), 'cols', n)
