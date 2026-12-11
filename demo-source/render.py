# Renders the before/after animation from frames.json (real library output) into PNG frames.
import json, os, sys
from PIL import Image, ImageDraw, ImageFont
W, H = 1920, 1080
F = '/usr/share/fonts/opentype/inter/'
def inter(w, s): return ImageFont.truetype(F + f'Inter-{w}.otf', s)
MONO = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', 16)
MONO_B = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf', 16)
INK, MUTED, LINE, BG, CARD = '#10131a', '#5b6472', '#d9dde3', '#f4f5f7', '#ffffff'
RED_BG, RED_INK, GRN_BG, GRN_INK, HUNK_BG = '#ffebe9', '#b3261e', '#e6ffec', '#116329', '#eef3fb'
ACCENT = '#0b4f8a'
d = json.load(open('frames.json'))
frames = d['frames']
OUT = sys.argv[1] if len(sys.argv) > 1 else 'out/frames'
os.makedirs(OUT, exist_ok=True)

def rr(dr, box, fill, outline=None, r=14): dr.rounded_rectangle(box, r, fill=fill, outline=outline, width=2)

def rich(dr, x, y, w, runs, size=22, lh=34, color=INK):
    fonts = {'': inter('Regular', size), 'i': inter('Italic', size), 'b': inter('SemiBold', size),
             'code': ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', size - 3),
             'link': inter('Regular', size), 'new': inter('Regular', size)}
    cx, cy = x, y
    caret = None
    for text, st in runs:
        f = fonts[st]
        for tok in ([text] if st == 'code' else text.split(' ') if text else ['']):
            pieces = tok
            tw = dr.textlength(pieces, font=f) + 6 if st == 'code' else dr.textlength(pieces + ' ', font=f)
            if cx + dr.textlength(pieces, font=f) > x + w and cx > x:
                cx, cy = x, cy + lh
            if st == 'code':
                bw = dr.textlength(pieces, font=f)
                dr.rounded_rectangle((cx - 4, cy + 3, cx + bw + 4, cy + lh - 5), 5, fill='#eceef2')
            if st == 'new' and pieces:
                bw = dr.textlength(pieces, font=f)
                dr.rectangle((cx - 1, cy + 2, cx + bw + 1, cy + lh - 4), fill='#dbeafe')
            dr.text((cx, cy + 4), pieces, font=f, fill=ACCENT if st == 'link' else color)
            if st == 'link':
                bw = dr.textlength(pieces, font=f); dr.line((cx, cy + lh - 6, cx + bw, cy + lh - 6), fill=ACCENT, width=2)
            if st == 'new': caret = (cx + dr.textlength(pieces, font=f), cy)
            cx += tw
    return cy + lh, caret

def editor(dr, box, typed, show_caret):
    x0, y0, x1, y1 = box
    rr(dr, box, CARD, LINE)
    dr.text((x0 + 24, y0 + 20), 'Editor (WYSIWYG)', font=inter('SemiBold', 20), fill=MUTED)
    dr.line((x0, y0 + 62, x1, y0 + 62), fill=LINE, width=2)
    x, w, y = x0 + 32, x1 - x0 - 64, y0 + 86
    dr.text((x, y), 'Project Notes', font=inter('Bold', 36), fill=INK); y += 62
    y, _ = rich(dr, x, y, w, [('This file is', ''), ('hand-written', 'i'), ('and follows', ''), ('our house style.', 'b'),
                              ('Lines are wrapped by hand, the way many docs repos do it.', '')])
    y += 14; caret = None
    for i, item in enumerate(['Fast parsing', 'Small bundle', 'Zero config']):
        dr.ellipse((x + 6, y + 15, x + 14, y + 23), fill=INK)
        runs = [(item, '')] if i else [('Fast', ''), (typed.rstrip(' '), 'new'), ('parsing', '')] if typed else [('Fast parsing', '')]
        ny, c = rich(dr, x + 32, y, w - 32, runs)
        if c: caret = c
        if i == 0 and not typed: caret = (x + 32 + dr.textlength('Fast ', font=inter('Regular', 22)) - 6, y)
        y = ny
    y += 18
    dr.text((x, y), 'Setup', font=inter('Bold', 28), fill=INK); y += 50
    y, _ = rich(dr, x, y, w, [('Run', ''), ('npm install', 'code'), (', then read the', ''), ('guide', 'link'), ('— it takes about five minutes.', '')])
    y += 14
    for i, item in enumerate(['Clone the repo', 'Install dependencies']):
        dr.text((x + 2, y + 4), f'{i+1}.', font=inter('Regular', 22), fill=INK)
        y, _ = rich(dr, x + 32, y, w - 32, [(item, '')])
    y += 16
    rr(dr, (x, y, x + w, y + 52), '#f6f8fa', None, 8)
    dr.text((x + 16, y + 15), "console.log('hello')", font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', 18), fill=INK)
    if show_caret and caret:
        cx, cy = caret; dr.rectangle((cx + 1, cy + 6, cx + 3, cy + 30), fill=ACCENT)

def fit(dr, s, f, w):
    if dr.textlength(s, font=f) <= w: return s
    while s and dr.textlength(s + '…', font=f) > w: s = s[:-1]
    return s + '…'

def diffpanel(dr, box, title, sub, diff, empty_msg, highlight):
    x0, y0, x1, y1 = box
    rr(dr, box, CARD, highlight or LINE)
    dr.text((x0 + 24, y0 + 16), title, font=inter('SemiBold', 22), fill=INK)
    dr.text((x0 + 24, y0 + 46), sub, font=inter('Regular', 17), fill=MUTED)
    adds = sum(l['t'] == '+' for l in diff['lines']); dels = sum(l['t'] == '-' for l in diff['lines'])
    px = x1 - 24
    for txt, col, bg in ((f'−{dels}', RED_INK, RED_BG), (f'+{adds}', GRN_INK, GRN_BG)):
        f = inter('Bold', 22); tw = dr.textlength(txt, font=f)
        rr(dr, (px - tw - 24, y0 + 22, px, y0 + 58), bg, None, 18); dr.text((px - tw - 12, y0 + 26), txt, font=f, fill=col); px -= tw + 36
    dr.line((x0, y0 + 82, x1, y0 + 82), fill=LINE, width=2)
    y = y0 + 94; lh = 22; w = x1 - x0 - 2
    if not diff['lines']:
        f = inter('SemiBold', 26)
        dr.text((x0 + 32, y0 + 140), empty_msg[0], font=f, fill=GRN_INK)
        dr.text((x0 + 32, y0 + 180), empty_msg[1], font=inter('Regular', 20), fill=MUTED)
        return
    for l in diff['lines']:
        if y + lh > y1 - 8: break
        t = l['t']
        bg = {'+': GRN_BG, '-': RED_BG, '@': HUNK_BG}.get(t)
        if bg: dr.rectangle((x0 + 2, y, x1 - 2, y + lh), fill=bg)
        col = {'+': GRN_INK, '-': RED_INK, '@': '#5b6b85'}.get(t, '#3b4250')
        s = l['s'] if t == '@' else (t + ' ' + l['s'])
        dr.text((x0 + 12, y + 2), fit(dr, s, MONO, w - 24), font=MONO_B if t in '+-' and highlight else MONO, fill=col)
        y += lh

def frame(fi, caption, typed_idx, caret=True, glow=False):
    im = Image.new('RGB', (W, H), BG); dr = ImageDraw.Draw(im)
    dr.text((56, 40), 'Same Markdown file. Same one-word edit.', font=inter('Bold', 46), fill=INK)
    dr.text((58, 108), caption, font=inter('Regular', 26), fill=MUTED)
    f = frames[typed_idx]
    top = 172
    editor(dr, (48, top, 640, H - 44), f['typed'], caret)
    diffpanel(dr, (668, top, 1300, H - 44), 'prosemirror-markdown', 'reprints the whole file on save', f['pm'],
              ('', ''), None)
    diffpanel(dr, (1328, top, 1872, H - 44), 'prosemirror-lossless-markdown', 'patches only what you edited', f['ll'],
              ('No changes.', 'Saved bytes are identical to the file.'), ACCENT if glow else None)
    im.save(f'{OUT}/{fi:04d}.png')

def endcard(fi):
    im = Image.new('RGB', (W, H), INK); dr = ImageDraw.Draw(im)
    def c(t, f, y, col):
        tw = dr.textlength(t, font=f); dr.text(((W - tw) / 2, y), t, font=f, fill=col)
    c('prosemirror-lossless-markdown', inter('Bold', 76), 330, '#ffffff')
    c('Edit Markdown in a WYSIWYG editor without reformatting the file.', inter('Regular', 34), 450, '#c9d1dc')
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', 34)
    t = 'npm i prosemirror-lossless-markdown'; tw = dr.textlength(t, font=f)
    rr(dr, ((W - tw) / 2 - 32, 560, (W + tw) / 2 + 32, 636), '#1f2633', '#3a4456', 12)
    dr.text(((W - tw) / 2, 578), t, font=f, fill='#ffffff')
    c('github.com/lyonbot/prosemirror-lossless-markdown', inter('Medium', 30), 700, '#8fb8e8')
    im.save(f'{OUT}/{fi:04d}.png')

# timeline at 10 fps
fi = 0
def hold(n, *a, **k):
    global fi
    for _ in range(n): frame(fi, *a, **k); fi += 1
hold(28, 'Open the file and save it without touching anything.', 0, caret=False)
for k in range(1, len(frames)):
    hold(2, 'Now type one word: “incremental”.', k)
last = len(frames) - 1
hold(40, 'One word typed, one line changed. The rest of the file is untouched.', last, caret=False, glow=True)
for _ in range(26): endcard(fi); fi += 1
print(fi, 'frames')
