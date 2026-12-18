// Text rain buffer — the single source of rain glyphs.
//
// Every glyph that falls in the rain is a real character from the model's visible output.
// Characters are stored in arrival order and handed out exactly once, oldest first: `take()`
// removes the returned characters from the pending queue, so each character falls once and
// is never recycled. When the queue is drained the canvas goes blank until new text arrives.
// The distinct-glyph registry (uniqueChars / indexOf / version) lives as long as the buffer:
// characters already handed to a drop still on screen must stay resolvable in the sprite
// atlas until they leave the bottom.

/** Hard cap on pending characters; the oldest pending characters are dropped beyond this. */
export const RAIN_TEXT_MAX_CHARS = 65536
/** Hard cap on distinct glyphs that get painted into sprite atlases. */
export const RAIN_TEXT_MAX_UNIQUE = 1200

export class TextRainBuffer {
  private chars: string[] = []
  private readonly unique: string[] = []
  private readonly uniqueIndex = new Map<string, number>()
  private versionValue = 0

  /** Number of characters still waiting to fall. */
  get length(): number {
    return this.chars.length
  }

  /** Distinct glyphs in first-seen order; this is what gets painted into the atlas. */
  get uniqueChars(): readonly string[] {
    return this.unique
  }

  /** Bumped whenever a new distinct glyph is added, so atlases know to repaint. */
  get version(): number {
    return this.versionValue
  }

  /** Append visible model output. Whitespace and control characters never become rain. */
  push(text: string): boolean {
    let added = false
    for (const ch of text) {
      if (/\s/u.test(ch)) continue
      const code = ch.codePointAt(0) ?? 0
      if (code < 0x20 || code === 0x7f) continue
      this.chars.push(ch)
      if (!this.uniqueIndex.has(ch) && this.unique.length < RAIN_TEXT_MAX_UNIQUE) {
        this.uniqueIndex.set(ch, this.unique.length)
        this.unique.push(ch)
        this.versionValue += 1
        added = true
      }
    }
    const overflow = this.chars.length - RAIN_TEXT_MAX_CHARS
    if (overflow > 0) this.chars.splice(0, overflow)
    return added
  }

  /** Index of a distinct glyph in the atlas, or undefined when it is not painted. */
  indexOf(ch: string): number | undefined {
    return this.uniqueIndex.get(ch)
  }

  /**
   * Take up to `count` characters from the front of the pending queue and remove them for
   * good. Returns null when nothing is pending (or count <= 0); a shorter array when fewer
   * than `count` characters remain. A taken character is never handed out again.
   */
  take(count: number): readonly string[] | null {
    const total = this.chars.length
    if (total === 0 || count <= 0) return null
    if (count >= total) {
      const out = this.chars
      this.chars = []
      return out
    }
    return this.chars.splice(0, count)
  }

  /** Character at a wrapping position of the pending queue; used by the deterministic still frame. */
  at(position: number): string | undefined {
    const total = this.chars.length
    if (total === 0) return undefined
    const wrapped = ((position % total) + total) % total
    return this.chars[wrapped]
  }

  /** Snapshot of the pending queue in arrival order, without consuming it. */
  pending(): readonly string[] {
    return this.chars.slice()
  }

  clear(): void {
    this.chars = []
    this.unique.length = 0
    this.uniqueIndex.clear()
    this.versionValue = 0
  }
}
