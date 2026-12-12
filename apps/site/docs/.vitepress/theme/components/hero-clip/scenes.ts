/**
 * The home page clip, drawn live on a canvas instead of shipped as a video.
 *
 * Two scenes play in a loop: fixing one line of a release checklist, then ticking one box in a migration plan
 * for an AI agent. Each scene shows the rich editor, then the Markdown file as a typical WYSIWYG editor saves it
 * next to how prosemirror-lossless-markdown saves it. The rows come from real output (prosemirror-markdown 1.14.1
 * vs prosemirror-lossless-markdown 1.1.0, see launch-materials on the `launch-materials` branch); this file is
 * a port of the Pillow scripts that rendered the launch teasers, so the clip matches them frame for frame in
 * layout and timing, but stays sharp at any size.
 *
 * Everything is drawn in a 1920 x 1080 scene; the caller scales the context to the canvas.
 */
import editALine from './edit-a-line.json'
import tickABox from './tick-a-box.json'

type Run = { text: string; marks: string[] }
type Block =
  | { type: 'heading'; level: number; runs: Run[] }
  | { type: 'code'; text: string }
  | { type: 'table'; rows: string[][] }
  | { type: 'paragraph'; runs: Run[]; bullet?: string | null; quote?: boolean; target?: boolean }
type Row = { t: '+' | '-' | ' '; s: string }
type Side = { rows: Row[]; add: number; del: number }
type SceneData = { insert: string; blocks: Block[]; sides: { typical: Side; lossless: Side } }

export const W = 1920
export const H = 1080
/** Each scene's length; the clip ends before the teasers' end card. */
export const SCENE = 9.3
export const LOOP = SCENE * 2
const FADE = 0.3

// ---------- timing and palette (shared by both scenes) ----------
const T_TYPE0 = 1.0, T_TYPE1 = 2.5, T_SAVE = 2.9
const T_KEY0 = 2.55, T_KEY1 = 2.8
const T_SHRINK0 = 3.02, T_SHRINK1 = 3.37
const T_HIT = 3.39
const T_TICK = 1.6
const T_VS = 3.12
const EX0 = 60, EY0 = 130, EX1 = 1060
const ED_BG = '#fbfaf7', ED_INK = '#1c1f26', ED_DIM = '#6b7280'
const PAPER = '#f3efe6', FADE_TO = '#f1ede4', INK = '#111111', RED = '#ff3b30', TEAL = '#3ddc97', GREEN = '#2fd17f'
const DEEP_RED = '#a3201a', STAMP_RED = '#ff5a4e'
const LH = 18.6, TOPROW = 62
const AUTO_X = 44, LOSS_X = 112, TAG_Y = 64, TAG_SIZE = 34, STAMP_SIZE = 56
const AG_FIND = 'Run the migration'
const AGENT_MSG = 'Can you tick “Run the migration on staging”?'

// ---------- helpers ----------
const clamp01 = (t: number) => Math.max(0, Math.min(1, t))
const ease = (t: number) => { t = clamp01(t); return t * t * (3 - 2 * t) }
const eout = (t: number) => { t = clamp01(t); return 1 - (1 - t) ** 3 }
const back = (t: number, s = 1.7) => { t = clamp01(t) - 1; return 1 + t * t * ((s + 1) * t + s) }
const spring = (p: number) => (p <= 0 ? 0 : 1 - Math.exp(-6.5 * p) * Math.cos(12 * p))
function mix(c1: string, c2: string, t: number) {
  t = clamp01(t)
  let out = '#'
  for (const i of [1, 3, 5]) {
    const a = parseInt(c1.slice(i, i + 2), 16), b = parseInt(c2.slice(i, i + 2), 16)
    out += Math.round(a + (b - a) * t).toString(16).padStart(2, '0')
  }
  return out
}

type FontName = 'Regular' | 'Medium' | 'SemiBold' | 'Bold' | 'Black' | 'Italic' | 'BlackItalic' | 'mono'
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace'
const WEIGHT: Record<FontName, string> = {
  Regular: '400', Medium: '500', SemiBold: '600', Bold: '700', Black: '900', Italic: 'italic 400', BlackItalic: 'italic 900', mono: '400',
}
const fontCss = (name: FontName, size: number) => `${WEIGHT[name]} ${size}px ${name === 'mono' ? MONO : 'Inter, sans-serif'}`
/** Font specs to load before drawing, so the first frame isn't drawn in a fallback face. */
export const FONTS_TO_LOAD = ['400', '500', '600', '700', '900', 'italic 400', 'italic 900'].map((w) => `${w} 20px Inter`)

/** Pillow places text by the top of the ascender; canvas by the baseline. Cache each font's ascent. */
const ascents = new Map<string, number>()
function setFont(ctx: CanvasRenderingContext2D, name: FontName, size: number) {
  const css = fontCss(name, size)
  ctx.font = css
  let a = ascents.get(css)
  if (a === undefined) {
    const m = ctx.measureText('Hg')
    a = m.fontBoundingBoxAscent ?? size * 0.97
    ascents.set(css, a)
  }
  return a
}
function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, name: FontName, size: number, fill: string) {
  const a = setFont(ctx, name, size)
  ctx.fillStyle = fill
  ctx.fillText(s, x, y + a)
}
function textLen(ctx: CanvasRenderingContext2D, s: string, name: FontName, size: number) {
  setFont(ctx, name, size)
  return ctx.measureText(s).width
}
function rrectPath(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0), Math.max(0, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2)))
}
/** A rounded box like Pillow's: the outline sits inside the box. */
function rbox(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, r: number, fill?: string, outline?: string, width = 0) {
  if (fill) { rrectPath(ctx, x0, y0, x1, y1, r); ctx.fillStyle = fill; ctx.fill() }
  if (outline && width > 0) {
    const h = width / 2
    rrectPath(ctx, x0 + h, y0 + h, x1 - h, y1 - h, r - h)
    ctx.strokeStyle = outline; ctx.lineWidth = width; ctx.stroke()
  }
}
function rect(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, fill?: string, outline?: string, width = 0) {
  if (fill) { ctx.fillStyle = fill; ctx.fillRect(x0, y0, x1 - x0, y1 - y0) }
  if (outline && width > 0) {
    const h = width / 2
    ctx.strokeStyle = outline; ctx.lineWidth = width; ctx.strokeRect(x0 + h, y0 + h, x1 - x0 - width, y1 - y0 - width)
  }
}
function line(ctx: CanvasRenderingContext2D, pts: [number, number][], color: string, width: number, round = false) {
  ctx.beginPath()
  ctx.moveTo(pts[0]![0], pts[0]![1])
  for (const [x, y] of pts.slice(1)) ctx.lineTo(x, y)
  ctx.strokeStyle = color; ctx.lineWidth = width
  ctx.lineJoin = round ? 'round' : 'miter'; ctx.lineCap = round ? 'round' : 'butt'
  ctx.stroke()
}
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function speedlines(ctx: CanvasRenderingContext2D, cx: number, cy: number, r0: number, r1: number, n: number, color: string, width: number, seed: number) {
  const rnd = rng(seed)
  ctx.strokeStyle = color; ctx.lineCap = 'butt'
  for (let i = 0; i < n; i++) {
    const a = rnd() * 2 * Math.PI, ra = r0 * (0.85 + rnd() * 0.45), w = (0.6 + rnd() * 0.4) * width
    ctx.lineWidth = Math.max(0.5, w)
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(a) * ra, cy + Math.sin(a) * ra)
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1)
    ctx.stroke()
  }
}
function captionBox(ctx: CanvasRenderingContext2D, x: number, y: number, s: string, size = 26) {
  const tw = textLen(ctx, s, 'Bold', size)
  rect(ctx, x, y, x + tw + 32, y + size + 26, '#ffffff', INK, 4)
  text(ctx, s, x + 16, y + 11, 'Bold', size, INK)
}
/** Comic lettering: black italic, stroked, rotated, centred on (x, y). */
function sfx(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, fill: string, stroke: string, angle: number, sw = 6, alpha = 1, scale = 1) {
  if (alpha <= 0) return
  ctx.save()
  ctx.globalAlpha *= alpha
  ctx.translate(x, y)
  ctx.rotate((-angle * Math.PI) / 180)
  ctx.scale(scale, scale)
  ctx.font = fontCss('BlackItalic', size)
  const m = ctx.measureText(s)
  const dx = -(m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2
  const dy = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
  if (sw > 0) {
    ctx.lineJoin = 'round'; ctx.lineWidth = sw * 2; ctx.strokeStyle = stroke
    ctx.strokeText(s, dx, dy)
  }
  ctx.fillStyle = fill
  ctx.fillText(s, dx, dy)
  ctx.restore()
}
type Pt = [number, number]
function bbox(p: Pt[]) {
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const
}
/** Draws a manga panel: content clipped to the polygon (in panel-local coordinates), then a thick ink border. */
function panel(ctx: CanvasRenderingContext2D, poly: Pt[], draw: (pw: number, ph: number) => void) {
  const [x0, y0, x1, y1] = bbox(poly)
  ctx.save()
  ctx.beginPath()
  poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
  ctx.clip()
  ctx.translate(x0, y0)
  draw(x1 - x0, y1 - y0)
  ctx.restore()
  ctx.beginPath()
  poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
  ctx.strokeStyle = INK; ctx.lineWidth = 7; ctx.lineJoin = 'round'
  ctx.stroke()
}

// ---------- the scene ----------
type Kind = 'edit' | 'tick'

class Scene {
  readonly d: SceneData
  readonly typical: Side
  readonly lossless: Side
  /** Where the edit happens in the editor (caret or the target box), used to frame the editor panel. */
  focus: Pt = [0, 0]
  constructor(readonly kind: Kind, measure: CanvasRenderingContext2D) {
    this.d = (kind === 'edit' ? editALine : tickABox) as SceneData
    this.typical = this.d.sides.typical
    this.lossless = this.d.sides.lossless
    this.focus = this.drawEditor(measure, kind === 'edit' ? T_TYPE0 : 0) ?? [EX0, EY0]
  }

  // ----- the WYSIWYG editor, in scene coordinates -----
  private tokens(runs: Run[], typed: string) {
    type Tok = [string, string, null | 'typed' | 'caret']
    const out: Tok[] = []
    const split = (s: string) => s.match(/\s+|\S+/g) ?? []
    for (const r of runs) {
      const st = r.marks.includes('code') ? 'code' : r.marks.includes('strong') ? 'strong' : r.marks.includes('em') ? 'em' : r.marks.includes('link') ? 'link' : 'p'
      if (r.text.includes('\u0001')) {
        const [a = '', b = ''] = r.text.split('\u0001')
        for (const w of split(a)) out.push([w, st, null])
        for (const w of split(typed)) out.push([w, st, 'typed'])
        out.push(['', st, 'caret'])
        for (const w of split(b)) out.push([w, st, null])
      } else if (st === 'code') out.push([r.text, st, null])
      else for (const w of split(r.text)) out.push([w, st, null])
    }
    return out
  }
  private inline(ctx: CanvasRenderingContext2D, toks: ReturnType<Scene['tokens']>, x0: number, y: number, width: number, lh: number, quote: boolean) {
    const STY: Record<string, [FontName, number]> = { p: ['Regular', 18], strong: ['SemiBold', 18], em: ['Italic', 18], code: ['mono', 15.5], link: ['Regular', 18] }
    let x = x0
    let caret: Pt | null = null
    for (const [w, st, flag] of toks) {
      const [fn, fs] = STY[st]!
      const tw = textLen(ctx, w, fn, fs)
      const space = /^\s+$/.test(w)
      if (!space && x + tw > x0 + width && x > x0) { x = x0; y += lh }
      if (space && x === x0) continue
      if (flag === 'caret') { caret = [x, y]; continue }
      if (st === 'code') rbox(ctx, x - 2, y + 3, x + tw + 2, y + lh - 5, 4, '#ece8df')
      if (flag === 'typed') rect(ctx, x, y + 2, x + tw, y + lh - 3, '#fde68a')
      const c = st === 'link' ? '#2556b8' : quote ? '#4b5563' : ED_INK
      text(ctx, w, x, y + (st === 'code' ? 6 : 4), fn, fs, c)
      if (st === 'link') line(ctx, [[x, y + lh - 5], [x + tw, y + lh - 5]], c, 1.2)
      x += tw
    }
    return { y: y + lh, caret }
  }
  drawEditor(ctx: CanvasRenderingContext2D, t: number): Pt | null {
    const edit = this.kind === 'edit'
    const INS = this.d.insert
    const typed = edit && t > T_TYPE0 ? INS.slice(0, Math.floor(INS.length * clamp01((t - T_TYPE0) / (T_TYPE1 - T_TYPE0)))) : ''
    const tick = !edit && t >= T_TICK ? ease((t - T_TICK) / 0.16) : 0
    const EY1 = 1040
    rbox(ctx, EX0, EY0, EX1, EY1, 14, ED_BG)
    rbox(ctx, EX0, EY0, EX1, EY0 + 46, 14, '#eeebe4')
    rect(ctx, EX0, EY0 + 30, EX1, EY0 + 46, '#eeebe4')
    ;['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => {
      ctx.beginPath(); ctx.ellipse(EX0 + 24 + i * 20, EY0 + 23, 6, 6, 0, 0, Math.PI * 2); ctx.fillStyle = c; ctx.fill()
    })
    text(ctx, edit ? 'docs / release-checklist.md' : 'docs / migration-plan.md', EX0 + 90, EY0 + 13, 'Medium', 16, '#4b5563')
    const saved = t >= T_SAVE
    const lab = saved ? 'Saved' : edit && typed ? 'Edited' : ''
    if (lab) {
      const tw = textLen(ctx, lab, 'SemiBold', 14)
      rbox(ctx, EX1 - tw - 40, EY0 + 11, EX1 - 16, EY0 + 35, 12, saved ? '#d9f7e8' : '#e5e7eb')
      text(ctx, lab, EX1 - tw - 28, EY0 + 14, 'SemiBold', 14, saved ? '#047857' : '#374151')
    }
    // toolbar
    const ty = EY0 + 58
    const tools: [string, FontName][] = edit
      ? [['B', 'Bold'], ['I', 'Italic'], ['</>', 'Medium'], ['H1', 'SemiBold'], ['H2', 'SemiBold'], ['• List', 'Medium'], ['1. List', 'Medium'], ['Link', 'Medium']]
      : [['B', 'Bold'], ['I', 'Italic'], ['</>', 'Medium'], ['H1', 'SemiBold'], ['H2', 'SemiBold'], ['• List', 'Medium'], ['☐ Tasks', 'Medium'], ['Table', 'Medium'], ['Link', 'Medium']]
    let sx = 0
    for (const [lbl, fn] of tools) {
      text(ctx, lbl, EX0 + 34 + sx, ty, fn, 15, '#4b5563')
      sx += textLen(ctx, lbl, fn, 15) + 24
    }
    line(ctx, [[EX0, ty + 32], [EX1, ty + 32]], '#e5e2da', 1)
    const x0 = EX0 + 48, width = EX1 - EX0 - 96
    let y = ty + 58
    let caret: Pt | null = null
    let target: Pt | null = null
    for (const b of this.d.blocks) {
      if (b.type === 'heading') {
        if (b.level === 2) y += 8
        text(ctx, b.runs.map((r) => r.text).join(''), x0, y, b.level === 1 ? 'Bold' : 'SemiBold', b.level === 1 ? 34 : 24, ED_INK)
        y += b.level === 1 ? 56 : 42
      } else if (b.type === 'code') {
        const lines = b.text.split('\n')
        const h = 22 * lines.length + 26
        rbox(ctx, x0, y + 4, x0 + width, y + 4 + h, 8, '#f0ede6')
        lines.forEach((l, i) => text(ctx, l, x0 + 18, y + 16 + i * 22, 'mono', 15.5, '#374151'))
        y += h + 22
      } else if (b.type === 'table') {
        const cw = [200, 160, 160] as const, rh = 40, tot = 520
        b.rows.forEach((row, ri) => {
          let xx = x0
          if (ri === 0) rect(ctx, x0, y, x0 + tot, y + rh, '#f0ede6')
          row.forEach((cell, ci) => { text(ctx, cell, xx + 14, y + 9, ri === 0 ? 'SemiBold' : 'Regular', 17, ED_INK); xx += cw[ci] ?? 160 })
          line(ctx, [[x0, y + rh], [x0 + tot, y + rh]], '#e0dbd0', 1)
          y += rh
        })
        rect(ctx, x0, y - rh * b.rows.length, x0 + tot, y, undefined, '#d6d0c4', 1.2)
        y += 22
      } else {
        const lh = 29
        let ind = 0
        const bl = 'bullet' in b ? b.bullet : undefined
        const isList = bl !== undefined && bl !== null
        if (isList) {
          ind = edit ? 30 : 34
          if (bl === '[ ]' || bl === '[x]') {
            const on = bl === '[x]' || (b.target && tick > 0)
            const k = b.target ? tick : 1
            const bx = x0 + 4, by = y + 6
            if (b.target) {
              target = [x0, y]
              if (tick > 0) rbox(ctx, x0 - 10, y - 2, x0 + width, y + lh + 1, 6, mix(ED_BG, '#d9f7e8', 1 - 0.6 * ease((t - T_TICK - 0.3) / 0.6)))
            }
            const pop = b.target ? 1 + 0.35 * Math.sin(Math.PI * Math.min(1, tick)) : 1
            const sz = 19 * pop, cx = bx + 9.5, cy = by + 9.5
            if (on) {
              rbox(ctx, cx - sz / 2, cy - sz / 2, cx + sz / 2, cy + sz / 2, 5, mix('#ffffff', '#2563eb', k), '#2563eb', 2)
              if (k > 0.3) line(ctx, [[cx - 5 * pop, cy], [cx - 1.5 * pop, cy + 4 * pop], [cx + 5.5 * pop, cy - 4.5 * pop]], '#ffffff', 2.6, true)
            } else rbox(ctx, cx - sz / 2, cy - sz / 2, cx + sz / 2, cy + sz / 2, 5, '#ffffff', '#9ca3af', 2)
          } else if (bl) text(ctx, bl, x0 + 6, y + 4, 'Medium', 18, ED_DIM)
        }
        if (b.quote) ind = 22
        const y0 = y
        const r = this.inline(ctx, this.tokens(b.runs, typed), x0 + ind, y, width - ind, lh, !!b.quote)
        y = r.y
        if (r.caret) caret = r.caret
        if (b.quote) rect(ctx, x0, y0 + 3, x0 + 4, y - 3, '#d6d0c4')
        y += isList ? (edit ? 6 : 8) : 18
      }
    }
    if (edit) {
      if (caret && (t < T_SAVE + 0.3 || Math.floor(t * 2) % 2 === 0)) rect(ctx, caret[0] + 1, caret[1] + 3, caret[0] + 3, caret[1] + 27, '#2563eb')
      return caret
    }
    if (target) {
      // the pointer comes in, clicks the box, and drifts away
      const tx = target[0] + 13, ty2 = target[1] + 16
      const p = ease((t - 0.7) / 0.75), sx0 = tx + 520, sy0 = ty2 + 170
      let px = sx0 + (tx - sx0) * p, py = sy0 + (ty2 - sy0) * p
      if (t > T_TICK + 0.25) { const q = ease((t - T_TICK - 0.25) / 0.5); px += 90 * q; py += 40 * q }
      const press = 1 - 0.18 * Math.exp(-(((t - T_TICK + 0.02) / 0.06) ** 2))
      if (T_TICK - 0.05 < t && t < T_TICK + 0.35) {
        const f = (t - T_TICK + 0.05) / 0.4, rr = 10 + 40 * f
        ctx.beginPath(); ctx.ellipse(tx, ty2, Math.max(0, rr - 1.5), Math.max(0, rr - 1.5), 0, 0, Math.PI * 2)
        ctx.strokeStyle = mix('#2563eb', ED_BG, f); ctx.lineWidth = 3; ctx.stroke()
      }
      const k = 1.25 * press
      const pts: Pt[] = [[0, 0], [0, 26], [7, 20], [12, 31], [17, 29], [12, 18], [21, 18]]
      ctx.beginPath()
      pts.forEach(([x, yy], i) => (i ? ctx.lineTo(px + x * k, py + yy * k) : ctx.moveTo(px + x * k, py + yy * k)))
      ctx.closePath()
      ctx.fillStyle = INK; ctx.fill()
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6; ctx.lineJoin = 'miter'; ctx.stroke()
    }
    return target
  }

  // ----- layout: the editor starts full size, then shrinks to make room for the two source panels -----
  private layout(t: number) {
    const yb = t < T_SHRINK0 ? 650 : 650 + (300 - 650) * back((t - T_SHRINK0) / (T_SHRINK1 - T_SHRINK0), 1.2)
    const A: Pt[] = [[36, 36], [1884, 36], [1884, yb - 12], [36, yb + 12]]
    const ytop = (x: number) => yb + 34 + 12 - (24 * (x - 36)) / 1848
    const C: Pt[] = [[36, ytop(36)], [985, ytop(985)], [925, 1044], [36, 1044]]
    const DP: Pt[] = [[1007, ytop(1007)], [1884, ytop(1884)], [1884, 1044], [947, 1044]]
    return { A, C, DP }
  }

  private panelA(ctx: CanvasRenderingContext2D, t: number, pw: number, ph: number) {
    const edit = this.kind === 'edit'
    rect(ctx, 0, 0, pw, ph, PAPER)
    const z = pw / (EX1 - EX0 + 40)
    const cw = pw / z, ch = ph / z, cx = (EX0 + EX1) / 2
    const cy = Math.max(EY0 + ch / 2, this.focus[1] - 40 + ch * (edit ? 0.08 : 0.16))
    ctx.save()
    ctx.scale(z, z)
    ctx.translate(-(cx - cw / 2), -(cy - ch / 2))
    this.drawEditor(ctx, t)
    ctx.restore()
    const lab = edit ? 'You fix one line in your docs.' : 'You tick one box.'
    if (!(T_KEY0 <= t && t < T_SHRINK1)) captionBox(ctx, pw - textLen(ctx, lab, 'Bold', 28) - 90, 34, lab, 28)
    if (!edit && 0.25 <= t && t < T_KEY0) {
      // the agent's request slides up from the bottom
      const slide = eout((t - 0.25) / 0.3), fade = 1 - ease((t - T_KEY0 + 0.25) / 0.25)
      const chei = 92, cwid = 92 + textLen(ctx, AGENT_MSG, 'SemiBold', 25) + 40
      const cx0 = pw - cwid - 70, cy0 = ph - chei - 40 + (chei + 80) * (1 - slide)
      ctx.save()
      ctx.globalAlpha = fade
      rbox(ctx, cx0 + 8, cy0 + 10, cx0 + cwid + 8, cy0 + chei + 10, 22, INK)
      rbox(ctx, cx0, cy0, cx0 + cwid, cy0 + chei, 22, '#ffffff', INK, 5)
      ctx.beginPath(); ctx.ellipse(cx0 + 48, cy0 + 46, 26, 26, 0, 0, Math.PI * 2); ctx.fillStyle = INK; ctx.fill()
      text(ctx, 'AI', cx0 + 34, cy0 + 28, 'Bold', 24, '#ffffff')
      text(ctx, 'Agent', cx0 + 92, cy0 + 12, 'Bold', 20, '#6b7280')
      text(ctx, AGENT_MSG, cx0 + 92, cy0 + 40, 'SemiBold', 25, INK)
      ctx.restore()
    }
    if (T_KEY0 <= t && t < T_SHRINK1) {
      // a plain ⌘S key slides up and is pressed
      const slide = eout((t - T_KEY0) / (T_KEY1 - T_KEY0))
      const fade = 1 - ease((t - T_SHRINK0 - 0.05) / (T_SHRINK1 - T_SHRINK0 - 0.1))
      const kw = 260, kh = 150, dep = 14
      const kx = pw * 0.62
      let ky = ph * 0.52 + (ph * 0.5 + kh) * (1 - slide)
      const pr = ease((t - T_SAVE + 0.06) / 0.06)
      const sh = dep * (1 - pr)
      ky += dep * pr * 0.85
      if (fade > 0.02) {
        ctx.save()
        ctx.globalAlpha = fade
        rbox(ctx, kx - kw / 2 + sh * 0.7, ky - kh / 2 + sh, kx + kw / 2 + sh * 0.7, ky + kh / 2 + sh, 26, INK)
        rbox(ctx, kx - kw / 2, ky - kh / 2, kx + kw / 2, ky + kh / 2, 26, '#ffffff', INK, 7)
        text(ctx, '⌘ S', kx - textLen(ctx, '⌘ S', 'Black', 76) / 2, ky - 48, 'Black', 76, INK)
        ctx.restore()
      }
    }
  }

  private header(ctx: CanvasRenderingContext2D, pw: number, label: string, col: string, ox = 0) {
    rect(ctx, 0, 0, pw, 46, '#1a1e27')
    rect(ctx, 18 + ox, 10, 270 + ox, 46, '#0f1218')
    text(ctx, this.kind === 'edit' ? 'release-checklist.md' : 'migration-plan.md', 32 + ox, 18, 'mono', 14, '#c9d1dc')
    text(ctx, label, pw - textLen(ctx, label, 'SemiBold', 16) - 24, 14, 'SemiBold', 16, col)
  }

  /** A tag sticker with the line count under it, on one rounded half-opacity black backdrop. */
  private labelBlock(ctx: CanvasRenderingContext2D, t: number, tTag: number, tStamp: number, label: string, tfill: string, ttxt: string, x: number, stamp: string, sfill: string, slam: boolean) {
    if (t < tTag) return
    const bw = textLen(ctx, label, 'Black', TAG_SIZE) + 48, bh = 62, pad = 18
    const swd = textLen(ctx, stamp, 'BlackItalic', STAMP_SIZE)
    const g = t >= tStamp ? eout((t - tStamp) / 0.22) : 0
    const w = Math.max(bw, swd + 8) * g + bw * (1 - g)
    const h = bh + (STAMP_SIZE * 1.12 + 10) * g
    const a = eout((t - tTag) / 0.2)
    rbox(ctx, x - pad, TAG_Y - pad, x + w + pad, TAG_Y + h + pad, 18, `rgba(0,0,0,${((150 / 255) * a).toFixed(3)})`)
    const p = (t - tTag) / 0.35
    const sc = p < 3 ? 1 + 0.5 * Math.exp(-6.5 * p) * Math.cos(12 * p) : 1
    ctx.save()
    ctx.translate(x + bw / 2, TAG_Y + bh / 2)
    ctx.scale(sc, sc)
    ctx.translate(-bw / 2 - 2, -bh / 2 - 2)
    rbox(ctx, 8, 8, bw + 8, bh + 8, 12, INK)
    rbox(ctx, 2, 2, bw + 2, bh + 2, 12, tfill, INK, 3)
    text(ctx, label, 24, 11, 'Black', TAG_SIZE, ttxt)
    ctx.restore()
    if (t >= tStamp) {
      const q = eout((t - tStamp) / (slam ? 0.22 : 0.4))
      const k = slam ? 1.4 - 0.4 * q : 0.85 + 0.15 * q
      sfx(ctx, stamp, x + swd / 2 + 2, TAG_Y + bh + 10 + STAMP_SIZE * 0.62, STAMP_SIZE, sfill, sfill, 0, 0, slam ? 1 : q, k)
    }
  }

  private agentPill(ctx: CanvasRenderingContext2D, pw: number, y: number, state: 'lost' | 'ok', t: number, t0: number, n = 0, shake = 0) {
    const a = clamp01((t - t0) / 0.25)
    if (a <= 0) return
    const col = state === 'lost' ? '#ff5a50' : '#3ddc97'
    const lab = state === 'lost' ? `Agent: ${n} lines changed? What did you do?` : 'Agent: 1 line changed. Thanks!'
    const tw = textLen(ctx, lab, 'Bold', 27)
    const x1 = pw - 34 + shake, x0 = x1 - tw - 84, yy = y - 56 + 10 * (1 - eout((t - t0) / 0.3))
    ctx.save()
    ctx.globalAlpha = a
    rbox(ctx, x0 + 6, yy + 7, x1 + 6, yy + 53, 23, INK)
    rbox(ctx, x0, yy, x1, yy + 46, 23, '#ffffff', INK, 3.5)
    ctx.beginPath(); ctx.ellipse(x0 + 25, yy + 23, 16, 16, 0, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill()
    text(ctx, 'AI', x0 + 13.5, yy + 13, 'Black', 16, INK)
    text(ctx, lab, x0 + 54, yy + 7, 'Bold', 27, INK)
    ctx.restore()
  }

  /** The file as a typical WYSIWYG editor saves it: the rows burst open into a long diff. */
  private panelC(ctx: CanvasRenderingContext2D, t: number, pw: number, ph: number) {
    rect(ctx, 0, 0, pw, ph, '#0f1218')
    const rows = this.typical.rows
    const rnd = rng(5)
    const shake = t > T_HIT ? 9 * Math.exp(-(t - T_HIT) * 6) * Math.sin((t - T_HIT) * 70) : 0
    let y = TOPROW, ln = 0
    const texts: { y: number; h: number; r: Row; hit: boolean; ln: number }[] = []
    for (const r of rows) {
      const j = rnd() * 0.09, p = (t - T_HIT - j) / 0.9
      const h = r.t === '+' ? LH * Math.max(0, spring(p)) : LH
      if (h < 0.3) continue
      if (r.t !== '+') ln++
      const hit = p > 0
      if (hit && r.t !== ' ') {
        const fl = Math.exp(-Math.max(0, p) * 5)
        rect(ctx, 0, y, pw, y + h, mix(r.t === '-' ? '#4a1517' : '#123d26', r.t === '-' ? '#ff4d40' : '#38e08a', fl))
        rect(ctx, 0, y, 5, y + h, r.t === '-' ? RED : GREEN)
      }
      texts.push({ y, h, r, hit, ln })
      y += h
    }
    for (const { y, h, r, hit, ln } of texts) {
      if (h < LH * 0.6) continue
      const g = hit && r.t !== ' ' ? r.t : r.t !== '+' ? String(ln) : '+'
      const col = hit && r.t === '-' ? '#ffb4ad' : hit && r.t === '+' ? '#a6f5c9' : '#aeb7c4'
      text(ctx, g.padStart(2), 14 + shake, y + 1.5, 'mono', 14, !hit || r.t === ' ' ? '#5d6676' : col)
      text(ctx, r.s, 48 + shake, y + 1.5, 'mono', 14, col)
      if (hit && r.t === '-' && r.s) {
        const tw = textLen(ctx, r.s, 'mono', 14)
        line(ctx, [[48 + shake, y + h / 2 + 1], [48 + shake + tw, y + h / 2 + 1]], '#ffb4ad', 1.2)
      }
    }
    this.header(ctx, pw, 'saved by a typical WYSIWYG editor', '#ff8a80')
    if (T_HIT <= t && t < T_HIT + 0.6) {
      const a = 1 - (t - T_HIT) / 0.6
      speedlines(ctx, pw / 2, ph / 2, 160, 900, 90, `rgba(255,59,48,${((200 / 255) * a).toFixed(3)})`, 3, 9)
      if (t < T_HIT + 0.12) rect(ctx, 0, 0, pw, ph, `rgba(255,255,255,${((150 / 255) * (1 - (t - T_HIT) / 0.12)).toFixed(3)})`)
    }
    const n = this.typical.add + this.typical.del
    if (this.kind === 'tick') {
      const tg = texts.find((x) => x.r.t === '-' && x.r.s.includes(AG_FIND))
      if (tg) {
        const lost = t >= T_HIT + 0.9
        const sh = lost ? 6 * Math.sin((t - T_HIT) * 40) * Math.exp(-Math.max(0, t - T_HIT - 0.9) * 3) : 0
        this.agentPill(ctx, pw, tg.y, 'lost', t, T_HIT + 0.9, n, sh)
        if (lost) for (let k = 0; k < 3; k++) {
          const tq = T_HIT + 0.95 + k * 0.18
          if (t < tq) continue
          const pq = eout((t - tq) / 0.25)
          sfx(ctx, '?', pw - 120 - k * 55, tg.y - 70 - 18 * Math.sin(t * 4 + k), 54 - k * 8, '#ff5a50', '#0f1218', -12 + k * 14, 4, pq, 0.6 + 0.4 * pq)
        }
      }
    }
    this.labelBlock(ctx, t, T_HIT + 0.25, T_HIT + 0.55, 'AUTO-FORMATTED', DEEP_RED, '#ffffff', AUTO_X, `${n} LINES CHANGED`, STAMP_RED, true)
  }

  /** The same file saved by prosemirror-lossless-markdown: one line lights up. */
  private panelD(ctx: CanvasRenderingContext2D, t: number, pw: number, ph: number) {
    rect(ctx, 0, 0, pw, ph, '#0f1218')
    const INS = this.d.insert
    const rows = this.lossless.rows.filter((r) => r.t !== '+')
    const ci = rows.findIndex((r) => r.t === '-')
    const LX = 120
    const p = ease((t - T_HIT - 0.25) / 0.9)
    const glow = 0.35 + 0.65 * Math.exp(-Math.max(0, t - T_HIT - 1.1) * 2.5)
    rows.forEach((r, i) => {
      const y = TOPROW + i * LH
      text(ctx, String(i + 1).padStart(2), LX - 34, y + 1.5, 'mono', 14, '#5d6676')
      if (i !== ci) { text(ctx, r.s, LX, y + 1.5, 'mono', 14, '#aeb7c4'); return }
      const k = this.kind === 'edit' ? r.s.indexOf('Upload ') + 'Upload '.length : r.s.indexOf('[ ]') + 1
      const pre = r.s.slice(0, k), suf = r.s.slice(this.kind === 'edit' ? k : k + 1)
      if (p > 0) {
        rect(ctx, 0, y, pw, y + LH, mix('#0f1218', '#14452c', glow))
        rect(ctx, 0, y, 5, y + LH, TEAL)
      }
      text(ctx, pre, LX, y + 1.5, 'mono', 14, p > 0 ? '#ffffff' : '#aeb7c4')
      const xa = LX + textLen(ctx, pre, 'mono', 14), full = textLen(ctx, INS, 'mono', 14), wv = full * p
      if (p > 0) {
        rect(ctx, xa, y + 1, xa + wv, y + LH - 1, '#1f8f5a')
        text(ctx, INS, xa, y + 1.5, 'mono', 14, '#eafff4')
        rect(ctx, xa + wv, y, xa + full + 4, y + LH, mix('#0f1218', '#14452c', glow))
      }
      text(ctx, suf, xa + wv, y + 1.5, 'mono', 14, p > 0 ? '#ffffff' : '#aeb7c4')
    })
    this.header(ctx, pw, 'saved by prosemirror-lossless-markdown', TEAL, 70)
    if (this.kind === 'tick') {
      const ia = rows.findIndex((r) => r.s.includes(AG_FIND))
      if (ia >= 0) this.agentPill(ctx, pw, TOPROW + ia * LH, 'ok', t, T_HIT + 1.2)
    }
    this.labelBlock(ctx, t, T_HIT + 0.45, T_HIT + 1.15, 'LOSSLESS', TEAL, INK, LOSS_X, '1 LINE CHANGED', TEAL, false)
  }

  private vs(ctx: CanvasRenderingContext2D, t: number, C: Pt[], DP: Pt[]) {
    const [, c1, c2] = C as [Pt, Pt, Pt, Pt], [d0, , , d3] = DP as [Pt, Pt, Pt, Pt]
    if (t < T_VS) return
    const ytop = Math.max(c1[1], d0[1]), ybot = 1044, y = ytop + (ybot - ytop) * 0.5
    const gx = (pa: [Pt, Pt], pb: [Pt, Pt]) => {
      const fa = (y - pa[0][1]) / (pa[1][1] - pa[0][1]), fb = (y - pb[0][1]) / (pb[1][1] - pb[0][1])
      return (pa[0][0] + (pa[1][0] - pa[0][0]) * fa + (pb[0][0] + (pb[1][0] - pb[0][0]) * fb)) / 2
    }
    const x = gx([c1, c2], [d0, d3])
    const p = (t - T_VS) / 0.4
    const k = p < 3 ? 1 + 0.9 * Math.exp(-6 * p) * Math.cos(11 * p) : 1
    sfx(ctx, 'VS', x + 6, y + 8, 120, INK, INK, 8, 10, 1, k)
    sfx(ctx, 'VS', x, y, 120, '#ffd60a', INK, 8, 10, 1, k)
  }

  private camera(t: number): [number, number, number] {
    const KEYS: [number, number, number, number][] = [[0, 960, 540, 1], [T_HIT - 0.02, 960, 540, 1], [T_HIT + 0.12, 880, 700, 1.07], [T_HIT + 1, 960, 540, 1], [9.39, 960, 560, 1.03]]
    for (let i = 0; i < KEYS.length - 1; i++) {
      const [t0, x0, y0, z0] = KEYS[i]!, [t1, x1, y1, z1] = KEYS[i + 1]!
      if (t0 <= t && t <= t1) {
        const q = t1 > t0 ? ease((t - t0) / (t1 - t0)) : 1
        return [x0 + (x1 - x0) * q, y0 + (y1 - y0) * q, z0 * (z1 / z0) ** q]
      }
    }
    const e = KEYS[KEYS.length - 1]!
    return [e[1], e[2], e[3]]
  }

  /** Draws the scene at local time t (0 to SCENE) in 1920 x 1080 scene units. */
  draw(ctx: CanvasRenderingContext2D, t: number) {
    ctx.save()
    const [cx, cy, z] = this.camera(t)
    const cw = W / z, ch = H / z
    const x0 = Math.min(Math.max(cx - cw / 2, 0), W - cw), y0 = Math.min(Math.max(cy - ch / 2, 0), H - ch)
    ctx.scale(z, z)
    ctx.translate(-x0, -y0)
    rect(ctx, 0, 0, W, H, PAPER)
    const { A, C, DP } = this.layout(t)
    panel(ctx, A, (pw, ph) => this.panelA(ctx, t, pw, ph))
    panel(ctx, C, (pw, ph) => this.panelC(ctx, t, pw, ph))
    panel(ctx, DP, (pw, ph) => this.panelD(ctx, t, pw, ph))
    this.vs(ctx, t, C, DP)
    ctx.restore()
    // each scene fades in and out through the paper colour, as in the video
    const f = t < FADE ? 1 - t / FADE : t > SCENE - FADE ? (t - (SCENE - FADE)) / FADE : 0
    if (f > 0) {
      ctx.save()
      ctx.globalAlpha = clamp01(f)
      rect(ctx, 0, 0, W, H, FADE_TO)
      ctx.restore()
    }
  }
}

export interface Clip {
  /** Draws the loop at time t seconds (wraps every LOOP seconds). */
  draw(ctx: CanvasRenderingContext2D, t: number): void
}

/** Builds both scenes. Call after the fonts have loaded, since text layout is measured once here. */
export function createClip(): Clip {
  const measure = document.createElement('canvas').getContext('2d')!
  const scenes = [new Scene('edit', measure), new Scene('tick', measure)]
  return {
    draw(ctx, t) {
      const lt = ((t % LOOP) + LOOP) % LOOP
      const i = lt < SCENE ? 0 : 1
      scenes[i]!.draw(ctx, lt - i * SCENE)
    },
  }
}
