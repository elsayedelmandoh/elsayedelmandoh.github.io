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
    marks.append(
        '<svg class="hcolumn__sign hcolumn__name" viewBox="-1.5 -1.5 %.1f %.1f" style="--i:%d">'
        '<path vector-effect="non-scaling-stroke" d="%s"/></svg>'
        % (g['w'], g['h'], len(base) + k, g['d'])
    )
inner = ''.join(marks)
n = 0
for tag in ('div', 'span'):
    pat = re.compile(r'<%s class="hcolumn__col">.*?</%s>' % (tag, tag), re.S)
    new = '<%s class="hcolumn__col">%s</%s>' % (tag, inner, tag)
    s, c = pat.subn(new, s)
    n += c
assert n == 2, n
open('index.html', 'w').write(s)
print('marks', len(marks), 'cols replaced', n)
