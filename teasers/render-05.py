# Teaser 03, manga page: several panels in one shot. Real output from teaser2/data.json
# (prosemirror-markdown 1.14.1 vs prosemirror-lossless-markdown 1.1.0, same edit on docs/release-checklist.md).
import json, math, os, sys, random, re
from multiprocessing import Pool
from PIL import Image, ImageDraw, ImageFont

# ---- CJK fallback: draw CJK runs with Noto Sans CJK SC, Latin with the original font ----
_CJK = re.compile(r'([⺀-⿿　-〿㐀-䶿一-鿿豈-﫿︰-﹏＀-￯]+)')
_cjkc = {}
def _cjkfont(f):
    p = getattr(f, 'path', ''); mono = 'Mono' in p
    bold = any(k in p for k in ('Bold', 'Black', 'SemiBold'))
    k = (mono, bold, f.size)
    if k not in _cjkc:
        _cjkc[k] = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-%s.ttc' % ('Bold' if bold else 'Regular'), int(f.size * (1.0 if mono else 0.94)), index=7 if mono else 2)
    return _cjkc[k]
_o_text, _o_len, _o_bbox = ImageDraw.ImageDraw.text, ImageDraw.ImageDraw.textlength, ImageDraw.ImageDraw.textbbox
def _mixed(text, font): return isinstance(text, str) and font is not None and hasattr(font, 'path') and '\n' not in text and _CJK.search(text)
def _segs(text, font): return [(seg, _cjkfont(font) if _CJK.fullmatch(seg) else font) for seg in _CJK.split(text) if seg]
def _text(self, xy, text, fill=None, font=None, anchor=None, *a, **kw):
    if not _mixed(text, font) or anchor not in (None, 'la'): return _o_text(self, xy, text, fill, font, anchor, *a, **kw)
    x, y = xy; by = y + font.getmetrics()[0]
    for seg, f in _segs(text, font):
        _o_text(self, (x, by), seg, fill, f, 'ls', *a, **kw); x += _o_len(self, seg, font=f)
def _len(self, text, font=None, *a, **kw):
    if not _mixed(text, font): return _o_len(self, text, font, *a, **kw)
    return sum(_o_len(self, seg, font=f) for seg, f in _segs(text, font))
def _bbox(self, xy, text, font=None, anchor=None, *a, **kw):
    if not _mixed(text, font) or anchor not in (None, 'la'): return _o_bbox(self, xy, text, font, anchor, *a, **kw)
    x, y = xy; by = y + font.getmetrics()[0]; bs = []
    for seg, f in _segs(text, font):
        bs.append(_o_bbox(self, (x, by), seg, font=f, anchor='ls', **{k: v for k, v in kw.items() if k == 'stroke_width'})); x += _o_len(self, seg, font=f)
    return (math.floor(min(b[0] for b in bs)), math.floor(min(b[1] for b in bs)), math.ceil(max(b[2] for b in bs)), math.ceil(max(b[3] for b in bs)))
ImageDraw.ImageDraw.text, ImageDraw.ImageDraw.textlength, ImageDraw.ImageDraw.textbbox = _text, _len, _bbox
D = json.load(open(sys.argv[1])); OUT = sys.argv[2]; os.makedirs(OUT, exist_ok=True)
W, H, S, FPS, TOTAL = 1920, 1080, 2, 30, 12.1
PM, LL = D['sides']['prosemirror-markdown'], D['sides']['prosemirror-lossless-markdown']
INS = D['insert']
IF = '/usr/share/fonts/opentype/inter/'; MONOF = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'
_fc = {}
def font(name, size):
    k = (name, size)
    if k not in _fc: _fc[k] = ImageFont.truetype(MONOF if name == 'mono' else IF + f'Inter-{name}.otf', max(1, int(size * S)))
    return _fc[k]
def ease(t): t = max(0., min(1., t)); return t * t * (3 - 2 * t)
def eout(t): t = max(0., min(1., t)); return 1 - (1 - t) ** 3
def mix(c1, c2, t):
    a = [int(c1[i:i+2], 16) for i in (1, 3, 5)]; b = [int(c2[i:i+2], 16) for i in (1, 3, 5)]
    return '#' + ''.join(f'{int(x + (y - x) * max(0, min(1, t))):02x}' for x, y in zip(a, b))
def R(*v): return tuple(int(x * S) for x in v)
T_TYPE0, T_TYPE1, T_SAVE = 0.55, 2.0, 2.3
# ---------- editor (light WYSIWYG box) ----------
EX0, EY0, EX1, EY1 = 60, 130, 820, 1040
ED_BG, ED_INK, ED_DIM = '#fbfaf7', '#1c1f26', '#6b7280'
STY = {'p': ('Regular', 18), 'strong': ('SemiBold', 18), 'em': ('Italic', 18), 'code': ('mono', 15.5), 'link': ('Regular', 18)}
def tokens(runs, typed):
    out = []
    for r in runs:
        st = 'code' if 'code' in r['marks'] else 'strong' if 'strong' in r['marks'] else 'em' if 'em' in r['marks'] else 'link' if 'link' in r['marks'] else 'p'
        txt = r['text']
        if '\u0001' in txt:
            a, b = txt.split('\u0001')
            for w in split(a): out.append((w, st, None))
            for w in split(typed): out.append((w, st, 'typed'))
            out.append(('', st, 'caret'))
            for w in split(b): out.append((w, st, None))
        elif st == 'code': out.append((txt, st, None))
        else:
            for w in split(txt): out.append((w, st, None))
    return out
def split(s):
    return re.findall(r'\s+|[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]|[^\s\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]+', s)
def draw_inline(dr, toks, x0, y, width, lh, color, quote=False):
    x = x0; caret = None
    for w, st, flag in toks:
        f = font(*STY[st]); tw = dr.textlength(w, font=f) / S
        if not w.isspace() and x + tw > x0 + width and x > x0: x = x0; y += lh
        if w.isspace() and x == x0: continue
        if flag == 'caret': caret = (x, y); continue
        if st == 'code':
            dr.rounded_rectangle(R(x - 2, y + 3, x + tw + 2, y + lh - 5), int(4 * S), fill='#ece8df')
        if flag == 'typed' and not w.isspace(): dr.rectangle(R(x, y + 2, x + tw, y + lh - 3), fill='#fde68a')
        if flag == 'typed' and w.isspace(): dr.rectangle(R(x, y + 2, x + tw, y + lh - 3), fill='#fde68a')
        c = '#2556b8' if st == 'link' else ('#4b5563' if quote else color)
        dr.text(R(x, y + (6 if st == 'code' else 4)), w, font=f, fill=c)
        if st == 'link': dr.line(R(x, y + lh - 5, x + tw, y + lh - 5), fill=c, width=int(1.2 * S))
        x += tw
    return y + lh, caret
def draw_editor(dr, t):
    typed = INS[:int(len(INS) * min(1, max(0, (t - T_TYPE0) / (T_TYPE1 - T_TYPE0))))] if t > T_TYPE0 else ''
    dr.rounded_rectangle(R(EX0, EY0, EX1, EY1), int(14 * S), fill=ED_BG)
    dr.rounded_rectangle(R(EX0, EY0, EX1, EY0 + 46), int(14 * S), fill='#eeebe4'); dr.rectangle(R(EX0, EY0 + 30, EX1, EY0 + 46), fill='#eeebe4')
    for i, c in enumerate(['#ff5f57', '#febc2e', '#28c840']): dr.ellipse(R(EX0 + 18 + i * 20, EY0 + 17, EX0 + 30 + i * 20, EY0 + 29), fill=c)
    dr.text(R(EX0 + 90, EY0 + 13), 'docs / 发布清单.md', font=font('Medium', 16), fill='#4b5563')
    saved = t >= T_SAVE
    lab = '已保存' if saved else ('已编辑' if typed else '')
    if lab:
        f = font('SemiBold', 14); tw = dr.textlength(lab, font=f) / S
        dr.rounded_rectangle(R(EX1 - tw - 40, EY0 + 11, EX1 - 16, EY0 + 35), int(12 * S), fill='#d9f7e8' if saved else '#e5e7eb')
        dr.text(R(EX1 - tw - 28, EY0 + 14), lab, font=f, fill='#047857' if saved else '#374151')
    # toolbar
    ty = EY0 + 58
    for lbl, fn in [('B', 'Bold'), ('I', 'Italic'), ('</>', 'Medium'), ('H1', 'SemiBold'), ('H2', 'SemiBold'), ('• List', 'Medium'), ('1. List', 'Medium'), ('Link', 'Medium')]:
        f = font(fn if fn != 'Italic' else 'Italic', 15); tw = dr.textlength(lbl, font=f) / S
        dr.text(R(EX0 + 34 + (sum_w[0]), ty), lbl, font=f, fill='#4b5563'); sum_w[0] += tw + 24
    sum_w[0] = 0
    dr.line(R(EX0, ty + 32, EX1, ty + 32), fill='#e5e2da', width=int(S))
    x0, width = EX0 + 48, EX1 - EX0 - 96
    y = ty + 58; caret = None
    for b in D['blocks']:
        if b['type'] == 'heading':
            f = font('Bold', 34) if b['level'] == 1 else font('SemiBold', 24)
            if b['level'] == 2: y += 8
            dr.text(R(x0, y), ''.join(r['text'] for r in b['runs']), font=f, fill=ED_INK)
            y += 56 if b['level'] == 1 else 42
        elif b['type'] == 'code':
            h = 22 * len(b['text'].split('\n')) + 26
            dr.rounded_rectangle(R(x0, y + 4, x0 + width, y + 4 + h), int(8 * S), fill='#f0ede6')
            dr.text(R(x0 + 18, y + 16), b['text'], font=font('mono', 15.5), fill='#374151')
            y += h + 22
        else:
            lh = 29; ind = 0
            if b.get('bullet') is not None and 'bullet' in b:
                ind = 30
                if b['bullet']: dr.text(R(x0 + 6, y + 4), b['bullet'], font=font('Medium', 18), fill=ED_DIM)
            if b.get('quote'):
                ind = 22
            y0 = y
            y, c = draw_inline(dr, tokens(b['runs'], typed), x0 + ind, y, width - ind, lh, ED_INK, quote=b.get('quote'))
            if c: caret = c
            if b.get('quote'): dr.rectangle(R(x0, y0 + 3, x0 + 4, y - 3), fill='#d6d0c4')
            y += 6 if b.get('bullet') is not None and 'bullet' in b else 18
    if caret and (t < T_SAVE + 0.3 or int(t * 2) % 2 == 0):
        cx, cy = caret; dr.rectangle(R(cx + 1, cy + 3, cx + 3, cy + 27), fill='#2563eb')
    return caret
sum_w = [0]
PAPER, INK, RED, TEAL, GREEN = '#f3efe6', '#111111', '#ff3b30', '#3ddc97', '#2fd17f'
T_B, T_C, T_D, T_HIT, T_END = 2.2, 2.75, 2.9, 3.85, 9.3
A = [(36, 36), (1110, 36), (1088, 388), (36, 388)]
B = [(1132, 36), (1884, 36), (1884, 388), (1110, 388)]
C = [(36, 410), (985, 410), (925, 1044), (36, 1044)]
DP = [(1007, 410), (1884, 410), (1884, 1044), (947, 1044)]
def bbox(p): xs = [x for x, _ in p]; ys = [y for _, y in p]; return min(xs), min(ys), max(xs), max(ys)

def paste_panel(sc, img, poly, dx=0, dy=0, scale=1.0):
    x0, y0, x1, y1 = bbox(poly)
    if scale != 1.0:
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        poly = [(cx + (x - cx) * scale, cy + (y - cy) * scale) for x, y in poly]
        img = img.resize((max(1, int(img.width * scale)), max(1, int(img.height * scale))))
        x0, y0, x1, y1 = bbox(poly)
    poly = [(x + dx, y + dy) for x, y in poly]; x0 += dx; y0 += dy
    m = Image.new('L', img.size, 0)
    ImageDraw.Draw(m).polygon([((x - x0) * S, (y - y0) * S) for x, y in poly], fill=255)
    sc.paste(img, (int(x0 * S), int(y0 * S)), m)
    pts = [(x * S, y * S) for x, y in poly]
    ImageDraw.Draw(sc).line(pts + [pts[0], pts[1]], fill=INK, width=int(7 * S), joint='curve')

def screentone(img, color='#c9c3b6', step=9, r=1.7):
    d = ImageDraw.Draw(img)
    for yy in range(0, img.height, int(step * S)):
        off = (yy // int(step * S)) % 2 * step * S / 2
        for xx in range(0, img.width + int(step * S), int(step * S)):
            d.ellipse((xx + off - r * S, yy - r * S, xx + off + r * S, yy + r * S), fill=color)

def speedlines(d, cx, cy, r0, r1, n, color, width=2, seed=1, alpha_img=None):
    rnd = random.Random(seed)
    for i in range(n):
        a = rnd.uniform(0, 2 * math.pi); ra = r0 * rnd.uniform(0.85, 1.3)
        w = rnd.uniform(0.6, 1.0) * width
        d.line(((cx + math.cos(a) * ra) * S, (cy + math.sin(a) * ra) * S, (cx + math.cos(a) * r1) * S, (cy + math.sin(a) * r1) * S), fill=color, width=max(1, int(w * S)))

def caption_box(d, x, y, text, size=26, fill='#ffffff'):
    f = font('Bold', size); tw = d.textlength(text, font=f) / S
    d.rectangle(R(x, y, x + tw + 32, y + size + 26), fill=fill, outline=INK, width=int(4 * S))
    d.text(R(x + 16, y + 11), text, font=f, fill=INK)

def sfx(sc, text, x, y, size, fill, stroke, angle, sw=6, alpha=1.0, scale=1.0):
    f = font('BlackItalic', size * scale)
    tmp = ImageDraw.Draw(Image.new('RGBA', (1, 1)))
    bb = tmp.textbbox((0, 0), text, font=f, stroke_width=int(sw * S))
    im = Image.new('RGBA', (bb[2] - bb[0] + 20, bb[3] - bb[1] + 20), (0, 0, 0, 0))
    ImageDraw.Draw(im).text((10 - bb[0], 10 - bb[1]), text, font=f, fill=fill, stroke_width=int(sw * S), stroke_fill=stroke)
    im = im.rotate(angle, expand=True, resample=Image.BICUBIC)
    if alpha < 1: im.putalpha(im.getchannel('A').point(lambda v: int(v * alpha)))
    sc.alpha_composite(im, (int(x * S - im.width / 2), int(y * S - im.height / 2)))

# ---- panel A: WYSIWYG editor close-up ----
CARET = None
def panel_a(t):
    x0, y0, x1, y1 = bbox(A); pw, ph = x1 - x0, y1 - y0
    full = Image.new('RGB', (W * S, H * S), PAPER); d = ImageDraw.Draw(full)
    draw_editor(d, t)
    z = 1.55 + 0.08 * ease(t / T_SAVE)
    cw, ch = pw / z, ph / z; cx, cy = CARET[0] + 150, CARET[1] - 5
    img = full.crop((int((cx - cw / 2) * S), int((cy - ch / 2) * S), int((cx + cw / 2) * S), int((cy + ch / 2) * S))).resize((int(pw * S), int(ph * S)), Image.LANCZOS)
    d = ImageDraw.Draw(img)
    lab = '你只改了文档里的一行。'; caption_box(d, pw - img_d_len(lab, font('Bold', 26)) - 110, ph - 82, lab)
    return img

# ---- panel B: save ----
def panel_b(t):
    x0, y0, x1, y1 = bbox(B); pw, ph = x1 - x0, y1 - y0
    img = Image.new('RGB', R(pw, ph), '#ffffff'); screentone(img, '#d8d2c6', 10, 1.5)
    d = ImageDraw.Draw(img)
    cx, cy = pw / 2 + 10, ph / 2 + 8
    p = eout((t - T_SAVE) / 0.25)
    speedlines(d, cx, cy, 120 + 30 * (1 - p), 700, 140, INK, 2.2, seed=3)
    press = 1 - 0.08 * math.exp(-((t - T_SAVE - 0.05) / 0.08) ** 2) if t > T_SAVE - 0.2 else 1
    kw, kh = 230 * press, 130 * press
    d.rounded_rectangle(R(cx - kw / 2 + 8, cy - kh / 2 + 12, cx + kw / 2 + 8, cy + kh / 2 + 12), int(22 * S), fill=INK)
    d.rounded_rectangle(R(cx - kw / 2, cy - kh / 2, cx + kw / 2, cy + kh / 2), int(22 * S), fill='#ffffff', outline=INK, width=int(6 * S))
    f = font('Black', 64 * press); tw = d.textlength('⌘ S', font=f) / S
    d.text(R(cx - tw / 2, cy - 40 * press), '⌘ S', font=f, fill=INK)
    img = img.convert('RGBA')
    if t >= T_SAVE:
        sfx(img, 'SAVE!', pw - 150, 82, 74, '#ffffff', INK, 10, sw=7, scale=0.8 + 0.2 * p)
    return img.convert('RGB')

# ---- panels C and D: the raw Markdown source ----
LH, TOPROW = 18.6, 62
def header(d, pw, label, col, ox=0):
    d.rectangle(R(0, 0, pw, 46), fill='#1a1e27')
    d.rectangle(R(18 + ox, 10, 270 + ox, 46), fill='#0f1218')
    d.text(R(32 + ox, 18), '发布清单.md', font=font('mono', 14), fill='#c9d1dc')
    f = font('SemiBold', 16); tw = d.textlength(label, font=f) / S
    d.text(R(pw - tw - 24, 14), label, font=f, fill=col)
def spring(p): return 0 if p <= 0 else 1 - math.exp(-6.5 * p) * math.cos(12 * p)
BADGE_AUTO, BADGE_LOSS = '自动格式化', '无损'
DEEP_RED, STAMP_RED = '#a3201a', '#ff5a4e'
AUTO_X, LOSS_X, TAG_Y = 44, 112, 64          # tag top-left (panel coords)
TAG_SIZE, STAMP_SIZE = 34, 56
def label_block(img, t, t_tag, t_stamp, label, tfill, ttxt, x, stamp_text, sfill, slam):
    """Tag sticker with the line count under it, both on one rounded half-opacity black backdrop."""
    if t < t_tag: return
    ft = font('Black', TAG_SIZE); fs = font('BlackItalic', STAMP_SIZE)
    tw = img_d_len(label, ft); bw, bh = tw + 48, 62
    sw_ = img_d_len(stamp_text, fs)
    pad = 18
    # backdrop grows to hold the stamp when it lands
    g = eout((t - t_stamp) / 0.22) if t >= t_stamp else 0
    w = max(bw, sw_ + 8) * g + bw * (1 - g)
    h = bh + (STAMP_SIZE * 1.12 + 10) * g
    a = eout((t - t_tag) / 0.2)
    ov = Image.new('RGBA', img.size, (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
    od.rounded_rectangle(R(x - pad, TAG_Y - pad, x + w + pad, TAG_Y + h + pad), int(18 * S), fill=(0, 0, 0, int(150 * a)))
    img.alpha_composite(ov)
    # tag: spring pop
    p = (t - t_tag) / 0.35
    sc = 1 + 0.5 * math.exp(-6.5 * p) * math.cos(12 * p) if p < 3 else 1
    lay = Image.new('RGBA', R(bw + 12, bh + 12), (0, 0, 0, 0)); ld = ImageDraw.Draw(lay)
    ld.rounded_rectangle(R(8, 8, bw + 8, bh + 8), int(12 * S), fill=INK)
    ld.rounded_rectangle(R(2, 2, bw + 2, bh + 2), int(12 * S), fill=tfill, outline=INK, width=int(3 * S))
    ld.text(R(24, 11), label, font=ft, fill=ttxt)
    lay = lay.resize((max(1, int(lay.width * sc)), max(1, int(lay.height * sc))), Image.BICUBIC)
    cx, cy = (x + bw / 2) * S, (TAG_Y + bh / 2) * S
    img.alpha_composite(lay, (int(cx - lay.width / 2), max(0, int(cy - lay.height / 2))))
    # line count under the tag, no stroke
    if t >= t_stamp:
        q = eout((t - t_stamp) / (0.22 if slam else 0.4))
        k = (1.4 - 0.4 * q) if slam else (0.85 + 0.15 * q)
        al = 1 if slam else q
        sfx(img, stamp_text, x + sw_ / 2 + 2, TAG_Y + bh + 10 + STAMP_SIZE * 0.62, STAMP_SIZE, sfill, sfill, 0, sw=0, alpha=al, scale=k)
T_VS = 3.12
def draw_vs(sc, t, C, DP):
    """Big VS in the gutter between the two source panels, popping in as the editor shrinks."""
    if t < T_VS: return
    ytop = max(C[1][1], DP[0][1]); ybot = 1044
    y = ytop + (ybot - ytop) * 0.5
    def gx(pa, pb, y):
        (ax0, ay0), (ax1, ay1) = pa; (bx0, by0), (bx1, by1) = pb
        fa = (y - ay0) / (ay1 - ay0); fb = (y - by0) / (by1 - by0)
        return ((ax0 + (ax1 - ax0) * fa) + (bx0 + (bx1 - bx0) * fb)) / 2
    x = gx((C[1], C[2]), (DP[0], DP[3]), y)
    p = (t - T_VS) / 0.4
    k = 1 + 0.9 * math.exp(-6 * p) * math.cos(11 * p) if p < 3 else 1
    sfx(sc, 'VS', x + 6, y + 8, 120, INK, INK, 8, sw=10, scale=k)
    sfx(sc, 'VS', x, y, 120, '#ffd60a', INK, 8, sw=10, scale=k)

def panel_c(t):
    x0, y0, x1, y1 = bbox(C); pw, ph = x1 - x0, y1 - y0
    img = Image.new('RGB', R(pw, ph), '#0f1218'); d = ImageDraw.Draw(img)
    rows = PM['rows']; rnd = random.Random(5)
    shake = 9 * math.exp(-(t - T_HIT) * 6) * math.sin((t - T_HIT) * 70) if t > T_HIT else 0
    y = TOPROW; ln = 0; texts = []
    for i, r in enumerate(rows):
        j = rnd.uniform(0, 0.09); p = (t - T_HIT - j) / 0.9
        if r['t'] == '+': h = LH * max(0, spring(p))
        else: h = LH
        if h < 0.3: continue
        if r['t'] != '+': ln += 1
        hit = p > 0
        if hit and r['t'] != ' ':
            fl = math.exp(-max(0, p) * 5)
            base = '#4a1517' if r['t'] == '-' else '#123d26'
            bright = '#ff4d40' if r['t'] == '-' else '#38e08a'
            d.rectangle(R(0, y, pw, y + h), fill=mix(base, bright, fl))
            d.rectangle(R(0, y, 5, y + h), fill=RED if r['t'] == '-' else GREEN)
        texts.append((y, h, r, hit, ln))
        y += h
    for y, h, r, hit, ln in texts:
        if h < LH * 0.6: continue
        g = (r['t'] if hit and r['t'] != ' ' else str(ln) if r['t'] != '+' else '+')
        col = '#ffb4ad' if hit and r['t'] == '-' else '#a6f5c9' if hit and r['t'] == '+' else '#aeb7c4'
        d.text(R(14 + shake, y + 1.5), g.rjust(2), font=font('mono', 14), fill='#5d6676' if not hit or r['t'] == ' ' else col)
        d.text(R(48 + shake, y + 1.5), r['s'], font=font('mono', 14), fill=col)
        if hit and r['t'] == '-' and r['s']:
            tw = d.textlength(r['s'], font=font('mono', 14)) / S
            d.line(R(48 + shake, y + h / 2 + 1, 48 + shake + tw, y + h / 2 + 1), fill='#ffb4ad', width=int(1.2 * S))
    header(d, pw, '普通所见即所得编辑器保存后', '#ff8a80')
    img = img.convert('RGBA')
    if T_HIT <= t < T_HIT + 0.6:
        a = 1 - (t - T_HIT) / 0.6
        ov = Image.new('RGBA', img.size, (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
        speedlines(od, pw / 2, ph / 2, 160, 900, 90, (255, 59, 48, int(200 * a)), 3, seed=9)
        if t < T_HIT + 0.12: od.rectangle((0, 0, img.width, img.height), fill=(255, 255, 255, int(150 * (1 - (t - T_HIT) / 0.12))))
        img.alpha_composite(ov)
    # yellow tags on real reformats
    tags = []
    _unused_tags = [('** 被转义成 \\*\\*', lambda r: '必读' in r['s']), ('中文里多出空格', lambda r: r['s'].endswith('手动')), ('1) 变成 1.', lambda r: r['s'].startswith('2)'))]
    for k, (lab, pred) in enumerate(tags):
        tk = T_HIT + 1.7 + k * 0.45
        if t < tk: continue
        idx = [i for i, r in enumerate(rows) if r['t'] == '-' and pred(r)][0]
        yy = TOPROW + idx * LH  # approx (all + rows fully open by then)
        pp = eout((t - tk) / 0.25); f = font('Bold', 21); tw = img_d_len(lab, f)
        xx = pw - tw - (45 if k == 0 else 120) - k * 30
        dd = ImageDraw.Draw(img)
        dd.rounded_rectangle(R(xx, yy - 6, xx + tw + 28, yy + 30), int(18 * S), fill=mix('#0f1218', '#ffd60a', pp), outline=INK, width=int(3 * S))
        dd.text(R(xx + 14, yy - 1), lab, font=f, fill=mix('#0f1218', INK, pp))
    label_block(img, t, T_HIT + 0.25, T_HIT + 0.55, BADGE_AUTO, DEEP_RED, '#ffffff', AUTO_X, f'改动 {PM["add"] + PM["del"]} 行', STAMP_RED, True)
    return img.convert('RGB')
def img_d_len(s, f): return ImageDraw.Draw(Image.new('RGB', (1, 1))).textlength(s, font=f) / S
def panel_d(t):
    x0, y0, x1, y1 = bbox(DP); pw, ph = x1 - x0, y1 - y0
    img = Image.new('RGB', R(pw, ph), '#0f1218'); d = ImageDraw.Draw(img)
    rows = [r for r in LL['rows'] if r['t'] != '+']
    ci = [i for i, r in enumerate(rows) if r['t'] == '-'][0]
    xoff = (bbox(DP)[2] - bbox(DP)[0]) - (bbox(C)[2] - bbox(C)[0])
    LX = 120
    p = ease((t - T_HIT - 0.25) / 0.9)
    f = font('mono', 14)
    for i, r in enumerate(rows):
        y = TOPROW + i * LH
        d.text(R(LX - 34, y + 1.5), str(i + 1).rjust(2), font=f, fill='#5d6676')
        if i != ci:
            d.text(R(LX, y + 1.5), r['s'], font=f, fill='#aeb7c4'); continue
        k = r['s'].index(D['find']) + len(D['find'])
        pre, suf = r['s'][:k], r['s'][k:]
        if p > 0:
            glow = 0.35 + 0.65 * math.exp(-max(0, t - T_HIT - 1.1) * 2.5)
            d.rectangle(R(0, y, pw, y + LH), fill=mix('#0f1218', '#14452c', glow))
            d.rectangle(R(0, y, 5, y + LH), fill=TEAL)
        d.text(R(LX, y + 1.5), pre, font=f, fill='#ffffff' if p > 0 else '#aeb7c4')
        xa = LX + img_d_len(pre, f); full = img_d_len(INS, f); wv = full * p
        if p > 0:
            d.rectangle(R(xa, y + 1, xa + wv, y + LH - 1), fill='#1f8f5a')
            d.text(R(xa, y + 1.5), INS, font=f, fill='#eafff4')
            d.rectangle(R(xa + wv, y, xa + full + 4, y + LH), fill=mix('#0f1218', '#14452c', glow))
        d.text(R(xa + wv, y + 1.5), suf, font=f, fill='#ffffff' if p > 0 else '#aeb7c4')
    header(d, pw, 'prosemirror-lossless-markdown 保存后', TEAL, ox=70)
    img = img.convert('RGBA')
    label_block(img, t, T_HIT + 0.45, T_HIT + 1.15, BADGE_LOSS, TEAL, INK, LOSS_X, '只改 1 行', TEAL, False)
    return img.convert('RGB')

KEYS = [(0, 560, 280, 2.0), (T_TYPE1, 590, 280, 2.0), (T_B, 600, 280, 1.95), (T_C - 0.05, 960, 260, 1.32), (T_D + 0.35, 960, 540, 1.0),
        (T_HIT - 0.02, 960, 540, 1.0), (T_HIT + 0.12, 880, 720, 1.1), (T_HIT + 1.0, 960, 540, 1.0), (T_END, 960, 560, 1.035)]
def camera(t):
    for (t0, x0, y0, z0), (t1, x1, y1, z1) in zip(KEYS, KEYS[1:]):
        if t0 <= t <= t1:
            q = ease((t - t0) / (t1 - t0)) if t1 > t0 else 1
            return x0 + (x1 - x0) * q, y0 + (y1 - y0) * q, z0 * (z1 / z0) ** q
    return KEYS[-1][1:]

def endcard(t):
    sc = Image.new('RGB', (W * S, H * S), PAPER); screentone(sc, '#e3ddd0', 12, 1.4)
    p = eout((t - T_END) / 0.3)
    img = Image.new('RGB', R(1848, 1008), INK); d = ImageDraw.Draw(img)
    speedlines(d, 924, 504, 420, 1400, 160, '#2a2a2a', 3, seed=11)
    def c(txt, f, y, col):
        tw = d.textlength(txt, font=f) / S; d.text(R(924 - tw / 2, y), txt, font=f, fill=col)
    c('Change one line.', font('Black', 96), 250, '#ffffff')
    c('Commit one line.', font('Black', 96), 370, TEAL)
    c('prosemirror-lossless-markdown', font('SemiBold', 40), 530, '#ffffff')
    c('A WYSIWYG Markdown editor that keeps every byte you did not touch.', font('Regular', 26), 595, '#b8bec8')
    txt = 'npm i prosemirror-lossless-markdown'; f = font('mono', 32); tw = d.textlength(txt, font=f) / S
    d.rectangle(R(924 - tw / 2 - 28, 680, 924 + tw / 2 + 28, 748), fill='#ffffff', outline='#ffffff')
    d.text(R(924 - tw / 2, 694), txt, font=f, fill=INK)
    paste_panel(sc, img, [(36, 36), (1884, 36), (1884, 1044), (36, 1044)], scale=1.06 - 0.06 * p)
    return sc.resize((W, H), Image.LANCZOS)

def render(fi):
    t = fi / FPS
    if t >= T_END:
        endcard(t).save(f'{OUT}/{fi:04d}.png'); return fi
    sc = Image.new('RGBA', (W * S, H * S), PAPER)
    paste_panel(sc, panel_a(t), A, dx=-80 * (1 - eout(t / 0.35)))
    if t >= T_B: paste_panel(sc, panel_b(t), B, scale=0.85 + 0.15 * eout((t - T_B) / 0.2))
    if t >= T_C: paste_panel(sc, panel_c(t), C, dx=-120 * (1 - eout((t - T_C) / 0.35)))
    if t >= T_D: paste_panel(sc, panel_d(t), DP, dx=120 * (1 - eout((t - T_D) / 0.35)))
    if T_C + 0.3 <= t < T_HIT + 0.2:
        sc2 = sc; d = ImageDraw.Draw(sc2)
        caption_box(d, 60, 432 + 14 - 14, '') if False else None
    sc = sc.convert('RGB')
    cx, cy, z = camera(t); cw, ch = W / z, H / z
    x0 = min(max(cx - cw / 2, 0), W - cw); y0 = min(max(cy - ch / 2, 0), H - ch)
    fr = sc.crop((int(x0 * S), int(y0 * S), int((x0 + cw) * S), int((y0 + ch) * S))).resize((W, H), Image.LANCZOS)
    fr.save(f'{OUT}/{fi:04d}.png'); return fi

# ---- version 6: editor starts full size; plain key slides up, gets pressed, then the editor shrinks ----
EX0, EY0, EX1, EY1 = 60, 130, 1060, 1040
T_TYPE0, T_TYPE1, T_SAVE = 1.0, 2.5, 2.9
T_KEY0, T_KEY1 = 2.55, 2.8
T_SHRINK0, T_SHRINK1 = 3.02, 3.37
T_HIT, T_END = 3.39, 9.39
def back(t, s=1.7):
    t = max(0., min(1., t)) - 1; return 1 + t * t * ((s + 1) * t + s)
def yb_at(t):
    if t < T_SHRINK0: return 650
    return 650 + (300 - 650) * back((t - T_SHRINK0) / (T_SHRINK1 - T_SHRINK0), 1.2)
def layout(t):
    yb = yb_at(t)
    A = [(36, 36), (1884, 36), (1884, yb - 12), (36, yb + 12)]
    def ytop(x): return yb + 34 + 12 - 24 * (x - 36) / 1848
    C = [(36, ytop(36)), (985, ytop(985)), (925, 1044), (36, 1044)]
    DP = [(1007, ytop(1007)), (1884, ytop(1884)), (1884, 1044), (947, 1044)]
    return A, C, DP
def panel_a(t, poly):
    x0, y0, x1, y1 = bbox(poly); pw, ph = x1 - x0, y1 - y0
    full = Image.new('RGB', (W * S, H * S), PAPER); d = ImageDraw.Draw(full)
    draw_editor(d, t)
    z = pw / (EX1 - EX0 + 40)
    cw, ch = pw / z, ph / z; cx = (EX0 + EX1) / 2; cy = CARET[1] - 40 + ch * 0.08
    cy = max(EY0 + ch / 2, cy)
    img = full.crop((int((cx - cw / 2) * S), int((cy - ch / 2) * S), int((cx + cw / 2) * S), int((cy + ch / 2) * S))).resize((int(pw * S), int(ph * S)), Image.LANCZOS).convert('RGBA')
    d = ImageDraw.Draw(img)
    lab = '你只改了文档里的一行。'
    if not (T_KEY0 <= t < T_SHRINK1):
        caption_box(d, pw - img_d_len(lab, font('Bold', 28)) - 90, 34, lab, size=28)
    if T_KEY0 <= t < T_SHRINK1:
        slide = eout((t - T_KEY0) / (T_KEY1 - T_KEY0))
        fade = 1 - ease((t - T_SHRINK0 - 0.05) / (T_SHRINK1 - T_SHRINK0 - 0.1))
        kw, kh, dep = 260, 150, 14
        kx = pw * 0.62; ky_rest = ph * 0.52; ky = ky_rest + (ph * 0.5 + kh) * (1 - slide)
        pr = ease((t - T_SAVE + 0.06) / 0.06)          # key travels down and stays down
        sh = dep * (1 - pr); ky += dep * pr * 0.85
        if fade > 0.02:
            kc = Image.new('RGBA', img.size, (0, 0, 0, 0)); kd = ImageDraw.Draw(kc)
            kd.rounded_rectangle(R(kx - kw / 2 + sh * 0.7, ky - kh / 2 + sh, kx + kw / 2 + sh * 0.7, ky + kh / 2 + sh), int(26 * S), fill=(17, 17, 17, 255))
            kd.rounded_rectangle(R(kx - kw / 2, ky - kh / 2, kx + kw / 2, ky + kh / 2), int(26 * S), fill=(255, 255, 255, 255), outline=(17, 17, 17, 255), width=int(7 * S))
            f = font('Black', 76); tw = kd.textlength('⌘ S', font=f) / S
            kd.text(R(kx - tw / 2, ky - 48), '⌘ S', font=f, fill=(17, 17, 17, 255))
            if fade < 1:
                kc.putalpha(kc.getchannel('A').point(lambda v: int(v * fade)))
            img.alpha_composite(kc)
    return img.convert('RGB')

def endcard(t):
    sc = Image.new('RGB', (W * S, H * S), PAPER); screentone(sc, '#e3ddd0', 12, 1.4)
    p = eout((t - T_END) / 0.3)
    img = Image.new('RGB', R(1848, 1008), INK); d = ImageDraw.Draw(img)
    speedlines(d, 924, 504, 420, 1400, 160, '#2a2a2a', 3, seed=11)
    def c(txt, f, y, col):
        tw = d.textlength(txt, font=f) / S; d.text(R(924 - tw / 2, y), txt, font=f, fill=col)
    c('改一行，', font('Black', 96), 290, '#ffffff')
    c('就只提交一行。', font('Black', 96), 410, TEAL)
    a, b = 'npm i prosemirror-', 'lossless-markdown'
    f = font('mono', 38); wa = d.textlength(a, font=f) / S; wb = d.textlength(b, font=f) / S
    x = 924 - (wa + wb) / 2; y = 600
    d.rounded_rectangle(R(x - 34, y - 20, x + wa + wb + 34, y + 62), int(12 * S), fill='#1f232b', outline='#ffffff', width=int(3 * S))
    d.text(R(x, y), a, font=f, fill='#ffffff')
    d.text(R(x + wa, y), b, font=f, fill=TEAL)
    paste_panel(sc, img, [(36, 36), (1884, 36), (1884, 1044), (36, 1044)], scale=1.06 - 0.06 * p)
    return sc.resize((W, H), Image.LANCZOS)
KEYS = [(0, 960, 540, 1.0), (T_HIT - 0.02, 960, 540, 1.0), (T_HIT + 0.12, 880, 700, 1.07), (T_HIT + 1.0, 960, 540, 1.0), (T_END, 960, 560, 1.03)]
def render(fi):
    global C, DP
    t = fi / FPS
    if t >= T_END:
        endcard(t).save(f'{OUT}/{fi:04d}.png'); return fi
    A_, C, DP = layout(t)
    sc = Image.new('RGBA', (W * S, H * S), PAPER)
    paste_panel(sc, panel_a(t, A_), A_)
    paste_panel(sc, panel_c(t), C)
    paste_panel(sc, panel_d(t), DP)
    draw_vs(sc, t, C, DP)
    sc = sc.convert('RGB')
    cx, cy, z = camera(t); cw, ch = W / z, H / z
    x0 = min(max(cx - cw / 2, 0), W - cw); y0 = min(max(cy - ch / 2, 0), H - ch)
    fr = sc.crop((int(x0 * S), int(y0 * S), int((x0 + cw) * S), int((y0 + ch) * S))).resize((W, H), Image.LANCZOS)
    fr.save(f'{OUT}/{fi:04d}.png'); return fi
_tmp = ImageDraw.Draw(Image.new('RGB', (W * S, H * S)))
CARET = draw_editor(_tmp, T_TYPE0)
if __name__ == '__main__':
    only = [int(a) for a in sys.argv[3:]]
    frames = only or list(range(int(TOTAL * FPS)))
    with Pool(4) as pool: pool.map(render, frames, chunksize=3)
    print(len(frames), 'frames')
