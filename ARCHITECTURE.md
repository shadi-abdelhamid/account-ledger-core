# Architecture decisions and production considerations

This note covers the Effect ledger in `src/`. It does not replay the sample stream or restate the exercise rules.

The journal is the source of truth. Entries are frozen and only appended. Balances, holds, fee days, and the latest accrual for a day are recomputed by scanning that journal. A domain refusal is stored in an in-memory rejection list. An invariant failure stops the Effect. Day numbers are integers. There is no clock, no persistence, and no second book.

## Append-only at scale

At 100× volume, the first break is read latency, not disk. Every closing balance, available-balance check, fee-day lookup, accrual lookup, and reversal lookup walks the whole journal. A backdated posting then reassesses every closed day and may restate every closed day's accrual, and each of those steps scans the journal again. Authorization approval does the same walk to rebuild the latest state of every hold. Fee assessment also calls the closing-balance scan once per candidate day. The work grows with journal length times closed days, and a backdated item pays that cost before the next customer decision.

The append path has a second cost. Each append copies the entry array. That is quadratic allocation over a run, and it shows up after the scans are already too slow for an authorization decision.

Unbounded state in the current design:

- The journal entry list, including fee, accrual, day-close, and capitalization entries. Nothing is snapshotted or archived.
- The rejection list. Refused events are not written to the journal, so this list is the only record of them, and it only grows.
- The reversed-event set.
- Replay day reports, which retain a full snapshot per closed day.

Account maps stay small only because the exercise fixes the account list. The journal does not.

The cheapest structural change that defers this is an incremental projection beside the journal, not a rewrite of the journal. On each append, update per account: current ledger balance, active hold total, latest authorization state, fee days already charged, and the latest accrual per closed day. Keep a closing-balance checkpoint per account per day. A balance or hold check then reads the projection. A backdated posting recomputes checkpoints from the earliest affected value day instead of rescanning from the first entry. The journal stays append-only and remains the audit source. Archival, partitioning, and a persistent store can wait until the projection is in place. Changing append to push onto one array, without copying it, is worth doing at the same time and is not a substitute for the projection.

## Value-dated entries in production

A value date that differs from the booking day splits one customer fact into two dates. This ledger already does that: the closing balance for a day includes every posting whose value day is on or before that day, whenever it was booked. A late item can change a day that has already closed, and the engine then reassesses fees and restates interest for the days already closed.

For a UAE-licensed bank, that split is an operating and regulatory surface:

- Customer statements and app balances. A day-close figure already shown to the customer can change after a backdated debit, fee, reversal, or credit. The customer needs a restatement, not a silent rewrite.
- Fees and interest. A fee booked today with an earlier value day changes later closes and the interest base. Interest already accrued, and a capitalization credit already paid, can become wrong unless the restatement is controlled and disclosed.
- Complaints and conduct. The Central Bank of the UAE expects fair treatment, clear charges, and a complaint path. Retroactive overdraft fees, and fees that remain after the debit that caused them is reversed, will be disputed. The current reversal path restores only the original postings.
- Regulatory returns and accounting close. An as-of balance used in a return or a general-ledger feed can move after the return date. Booking date and value date have to be reconcilable, and the adjusting entry needs a period.
- Financial-crime monitoring. Scenarios that key off booking time will miss the economic date, and the reverse is also true. A backdated credit or debit can move activity across a monitoring window.
- Payment cut-off. UAE clearing and card settlement arrive on Asia/Dubai time, including after the bank's customer cut-off and across weekends and holidays. This ledger has integer days only, so it cannot tell a late item from an on-time item.
- Record keeping. Supervisors and internal audit need the original close, the later value-dated entry, and the restated close. An in-memory journal that disappears with the process cannot support that. Rejected events are even weaker: they never reach the journal.

One control to add before go-live: a backdating gate. A value day earlier than the open business day is rejected unless it carries a reason code, falls inside a maximum lookback, and has maker-checker approval. Acceptance writes a restatement record listing each changed close, fee, and interest accrual. Customer statements and regulatory figures are not republished until that record exists. The gate sits in front of the current reassessment logic. It does not replace the append-only journal.

## Authorization lifecycle

An authorization in this model is recorded as `APPROVED`, `DECLINED`, or `SETTLED`. A matching settlement is the ordinary end of an approved hold. The other endings, and the cases the model leaves open, are below.

**Declined at decision time.** The hold would take available balance below zero. In production this is a card or transfer authorization the account cannot cover, including cover already reserved by another hold. The model records `DECLINED`, places no hold, and leaves the ledger balance unchanged. Mandate: the decline is final, the network or channel is told the request was refused, and a later credit does not reopen it. A settlement that names a declined authorization is rejected and moves no money.

**Refused before any authorization record exists.** The request has no authorization id, repeats an id already recorded, carries a non-positive hold, uses the wrong currency, or names an unknown account. In production this is a malformed or duplicate authorization message, or a retry that must not place a second hold. The model writes a rejection and no authorization record. Mandate: retries with the same id stay idempotent, the refusal is durable, and the original authorization, if any, is left unchanged.

**Settlement against an authorization that is not open.** The id is unknown, already settled, or declined. In production this is a capture with no matching approval, a duplicate capture, or a capture after a decline. The model rejects the settlement and appends no posting. Mandate: no debit, a durable exception for operations, and no automatic force-post.

**Approved, then never settled.** This is not an ending the model implements. An approved hold stays `APPROVED` for the rest of the process and keeps reducing available balance. In production this is a merchant authorization that is never captured, or a capture that never arrives. Mandate: a hold expiry by product and scheme, an automatic release at expiry, and a recorded end state that is neither settled nor declined. Until that exists, operations have no way to free the funds.

**Approved, then cancelled or reversed by the merchant or the customer.** The model cannot do this. A reversal looks for postings, and an authorization entry has none, so the reversal is rejected. In production this is a cancelled purchase or an authorization reversal advice. Mandate: an explicit release that appends a terminal state, drops the hold, and leaves the original approval on the journal.

**Approved, then captured for less than the hold, or captured more than once.** The model treats any settlement up to the hold as final and releases the entire hold. A second settlement is rejected because the status is no longer `APPROVED`. In production, hotels, fuel, and split shipments need the unused hold to remain, and some schemes allow more than one capture. Mandate: partial capture reduces the hold by the captured amount and leaves the rest held until a final capture, a release, or expiry. Over-capture follows the scheme rule and is never a silent extra debit.

**Settlement later reversed.** If a settlement posting is reversed, the model credits the money back and leaves the authorization `SETTLED`. The hold does not return. In production this is a refund or a chargeback after capture. Mandate: the refund is its own credit, the authorization stays settled, and any representment is a new controlled posting rather than a reopened hold.

**Still approved when the window ends.** Capitalization closes the ledger to further events. An open hold is not released. Mandate: end-of-cycle processing either expires remaining holds under the product rule or carries them into the next cycle with the same authorization id. The cycle close must not drop them by omission.

## What you cut and why

Each item below was left out to keep the core in memory and inside the exercise. The risk is deferred, not removed.

- **No persistence, crash recovery, or retention.** The journal, rejections, and reversed-event set live in process memory. A restart loses the book and the refusal trail. Production risk: an unrecoverable ledger and no record that a settlement was refused.
- **Rejected events are not journaled.** Only the in-memory rejection list records them. Production risk: disputes and audit cannot prove what was refused or when.
- **No idempotency on event id.** A repeated credit or debit posts again. Authorization ids are the only duplicate check. Production risk: double posting on retry.
- **No concurrency boundary around a decision.** Sequence allocation and journal append are separate steps, and queries read state outside a single transaction. The replay is single-threaded, so the exercise does not hit this. Production risk: two authorizations can both observe the same available balance and both approve.
- **Single-sided postings.** There is no contra account, suspense account, or nostro. Production risk: the customer ledger cannot be reconciled to the general ledger.
- **Integer days, no timezone, holiday calendar, or cut-off.** Production risk: the wrong business day around the Asia/Dubai close, and late items treated as ordinary current-day events.
- **No limit on how far back a value day may reach.** A posting can rewrite any earlier close. Production risk: unbounded restatement of fees, interest, statements, and returns.
- **Fees and interest restated automatically, with no restatement advice.** Production risk: the customer and the regulatory figure change without a controlled notice.
- **Fees stay after the causal debit is reversed.** The reversal copies only the original postings. Production risk: a fee remains after the overdraft that justified it has been removed, unless a separate refund is posted. No refund path exists.
- **A reversal cannot target an authorization, and it can use a value day other than the original.** Production risk: holds cannot be released by reversal, and a reversal can move value onto a different day from the entry it corrects.
- **Posted debits may overdraw.** Only holds are refused for insufficient available balance. Production risk: any debit channel that skips authorization can drive the ledger negative without a product limit.
- **Overdraft fees exist only for AED.** A negative BHD close accrues no interest and incurs no fee. Production risk: an incomplete fee policy if BHD accounts can overdraw.
- **Two currencies, no FX, fixed account list.** Production risk: the core cannot settle a cross-currency payment or open a new product.
- **Partial settlement releases the whole hold, and settlement above the hold is refused.** Production risk: split capture and scheme over-capture cannot be represented.
- **No hold expiry, cancellation, or incremental authorization.** Production risk: funds stay reserved after the commercial authorization should have ended, and a changed hold amount cannot be applied.
- **Settlement requires a prior approved authorization on the same account.** Production risk: offline approvals, scheme advices, and force-posts have nowhere to land except a manual credit or debit that bypasses the hold.
- **Declines are final and are not rechecked.** Production risk: this is the right default for a duplicate capture, and the wrong outcome if the bank's product promises a retry after funds arrive. The retry policy is unspecified and unimplemented.
- **Interest capitalizes once, at the end of a fixed six-day window, and only after that window closes.** Production risk: this is not a monthly or product-level interest cycle, and a late value-dated item after capitalization cannot be applied.
- **Instalments share one value day and have no schedule.** Production risk: a real instalment plan needs due dates, arrears, and allocation order.
- **No operator identity, maker-checker, or customer notice.** Production risk: a backdated entry, fee, or reversal can be applied with no accountable actor and no customer communication.
- **No statements, disputes, or complaint workflow.** Production risk: the conduct issues created by restatement and retained fees have no operational handling.
- **Replay order can override the booked day of a late event.** The driver processes a late item on the day that is currently open. Production risk: booking-day reporting and value-day accounting diverge unless both dates are stored and reported. The journal stores the processing day as the booked day, so the original booked day of a late item is not retained.
