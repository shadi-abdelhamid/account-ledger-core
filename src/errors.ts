import { Data } from "effect"

/** Invariant failure. Domain rejections are recorded and do not use this. */
export class LedgerInvariant extends Data.TaggedError("LedgerInvariant")<{
  readonly reason: string
}> {}
