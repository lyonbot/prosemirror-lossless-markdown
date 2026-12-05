/** A highlighted source range; an empty range renders as a thin marker (e.g. where bytes were deleted). */
export interface SourceMark {
  from: number
  to: number
  class: string
}

export interface Segment {
  text: string
  class: string
}

export interface Line {
  /** 1-based line number. */
  line: number
  segments: Segment[]
}

/**
 * Split `text` into lines of classed segments for the highlight layer drawn
 * behind the source textarea. Overlapping marks combine their classes.
 */
export function segmentLines(text: string, marks: readonly SourceMark[]): Line[] {
  const out: Line[] = []
  let start = 0
  text.split('\n').forEach((content, i) => {
    const end = start + content.length
    const cuts = new Set([start, end])
    for (const m of marks) {
      if (m.from > start && m.from < end) cuts.add(m.from)
      if (m.to > start && m.to < end) cuts.add(m.to)
    }
    const points = [...cuts].sort((a, b) => a - b)
    const segments: Segment[] = []
    points.forEach((a, k) => {
      for (const m of marks) if (m.from === a && m.to === a) segments.push({ text: '', class: m.class })
      const b = points[k + 1]
      if (b === undefined) return
      const cls = marks.filter((m) => m.from < b && m.to > a).map((m) => m.class)
      segments.push({ text: text.slice(a, b), class: cls.join(' ') })
    })
    out.push({ line: i + 1, segments })
    start = end + 1
  })
  return out
}
