# In-memory account ledger core

Append-only ledger for two accounts over a six-day window. No web layer, no persistence, no UI, no database. The core is TypeScript, and the replay is an Effect program.

- ACC-001, AED, opening 0.00
- ACC-002, BHD, opening 0.000

The replay walks the event stream in the order given in the brief, closes each day, capitalizes interest at the end of Day 6, and prints closing balances, fee assessments, authorization states, and errors.

NestJS was not used. It is a web framework, and this core has no HTTP layer. Effect fits an in-memory program: the ledger state lives in a `Ref`, domain rejections are recorded and the stream continues, and invariant failures are typed `LedgerInvariant` errors.

## Run

Requires Node.js 22.19 or newer. From the repository root:

```sh
npm install
npm run replay
make replay
```

The passing suite:

```sh
npm test
make test
```

`npm test` loads the money, ledger, and report tests. It does not load the deliberate failure.

That failing test is separate, and a non-zero exit is the expected result:

```sh
npm run test:failing
make failing
```

It asserts that reversing E7 restores the pre-E7 balance and removes the overdraft fees. This design keeps those fees, so the assertion fails. The comment in the test says what that reveals.

Typecheck:

```sh
npm run typecheck
```

## How to read the output

Each `=== Day N ===` block is the state at that day's close, using only events processed by then.

- **Events processed** — stream events applied on that open day. E10 is booked Day 5 but arrives after E9, so it is processed on Day 6.
- **closing ledger balance** — sum of postings with `value_day <= N`, including overdraft fees already booked. Holds are not subtracted.
- **holds / available** — active approved holds, and ledger balance minus those holds. A settled or declined authorization holds nothing.
- **interest accrued** — that day's rounded 0.04% accrual on the positive closing balance. Accruals are not spendable until capitalization.
- **Fee assessments** — overdraft fees booked on this processing day. A backdated debit can book fees for earlier value days. The line shows the value day the fee hits and the day it was booked.
- **Authorization states** — latest state of every authorization seen so far: `APPROVED`, `DECLINED`, or `SETTLED`.
- **Errors** — rejected events and declined authorizations processed that day. `none` means nothing was refused.

Day 6's block is the close before the interest credit. The capitalization section that follows shows the credit and the final closing balance.

The restated table recomputes each day's value-dated closing after the whole stream, including E7, E9, retained fees, and the late BHD credit. Day 2 at the original Day 2 close is AED 250.00. After E7 and before E9, the same Day 2 close is negative. After E9 and the retained Day 2 fee, restated Day 2 is AED 225.00.

The last line answers the retrospective query: Day 2 closing ledger balance at end of Day 5, before any fee, is AED -370.00.

## Result of this stream

| Item | ACC-001 | ACC-002 |
| --- | --- | --- |
| Final closing balance | AED 390.93 | BHD 10.008 |
| Overdraft fees kept | 3 × AED 25.00, value days 2, 4, and 5 | none |
| Interest capitalized | AED 0.93 | BHD 0.008 |
| Auth-A | approved Day 2, settled Day 4 for AED 185.00 | |
| Auth-B | declined Day 5 | |
| Auth-Z | E6 rejected, no debit | |

## Design rules used by the replay

- The journal only appends. A reversal adds opposite postings and leaves the original entry in place.
- Closing balance for day D includes every posting with value day on or before D, whenever it was booked.
- An overdraft fee of AED 25.00 is assessed at most once per AED account per value day when that day's closing balance is negative. Closed days are reassessed when a later posting changes them. Fees are applied in day order, so an earlier fee is inside a later day's close.
- BHD has no overdraft fee in the brief, so ACC-002 is never charged one.
- Interest is 0.04% per day on a positive closing balance, rounded half to even at the currency's precision. If a later posting changes a closed day's balance, the accrual is restated by appending a new accrual record. Capitalization credits the sum of the six rounded accruals. Nothing is discarded.
- An authorization is approved only when available balance stays at or above zero after the hold. A hold reduces available balance and leaves ledger balance unchanged.
- A settlement is accepted only against an approved authorization on that account, for a positive amount no greater than the hold. The debit is the settlement amount and the whole hold is released. An unknown authorization id is rejected and no funds leave.
- E10's BHD 10.000 is posted as 3.334, 3.333, and 3.333 so the three instalments sum to 10.000.

Decisions the brief left open are in [AMBIGUITIES.md](AMBIGUITIES.md). Constants are in [NUMBERS.md](NUMBERS.md). Refused acceptance criteria are in [REJECTED.md](REJECTED.md). Production trade-offs are in [ARCHITECTURE.md](ARCHITECTURE.md).

## Layout

```
src/money.ts       minor units, rounding, interest, instalment split
src/journal.ts     append-only entry list
src/ledger.ts      Effect ledger: postings, holds, fees, accruals
src/stream.ts      accounts and the event stream
src/replay.ts      day-by-day Effect replay
src/report.ts      daily text report
src/main.ts        command entry
test/              passing checks, plus the annotated failing test
```
