import type { JournalEntry } from "./model.js"

/**
 * Append-only journal. The entry list is replaced by a longer list.
 * Existing entries are frozen and are never edited or removed.
 */
export class Journal {
  #entries: readonly JournalEntry[] = []

  get entries(): readonly JournalEntry[] {
    return this.#entries
  }

  get length(): number {
    return this.#entries.length
  }

  append(entry: JournalEntry): JournalEntry {
    const expected = this.#entries.length + 1
    if (entry.seq !== expected) {
      throw new Error(`journal sequence must be ${expected}, got ${entry.seq}`)
    }
    const frozen = Object.freeze({
      ...entry,
      postings: Object.freeze([...entry.postings]),
      authorizations: Object.freeze([...entry.authorizations]),
      fees: Object.freeze([...entry.fees]),
      accruals: Object.freeze([...entry.accruals]),
    })
    this.#entries = Object.freeze([...this.#entries, frozen])
    return frozen
  }
}
