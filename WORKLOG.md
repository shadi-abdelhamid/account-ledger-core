# Work log

Times are Africa/Cairo (EET, UTC+2).

## 2026-12-30

- 21:34 — Goal armed. Workspace was empty: no checkout, no Origin repo. Origin `create-repo` refused because the team has not finished the one-time Origin setup.
- 21:36 — Confirmed Python 3.12 and Node are available. Chose Python 3 standard library only, money as integer minor units.
- 21:36 — Recomputed the stream by hand and with a throwaway script before writing the engine. Day 2 at end of Day 5, before fees, is AED −370.00. After E7, value-dated closings for Day 2, Day 4, and Day 5 are negative, so a single Day 2 fee cannot be the whole assessment. Three equal BHD instalments of 3.334 sum to 10.002, not 10.000.
- 21:36 — Initialized git on `cursor/account-ledger-core-9fe9`. Starting the money and journal core.
- 21:37 — Engine replayed cleanly on the first full run. Day 5 close ACC-001 AED −230.00 with fees on value days 2, 4, and 5. Auth-B declined. E6 rejected. Day 2 pre-fee balance at end of Day 5 is −370.00.
- 21:38 — Passing suite: 23 tests, OK. Deliberate failure `tests.test_failing_fee_retention` fails as designed: Day 6 balance is 390.00, not the pre-E7 465.00.
- 21:38 — Declined Auth-B is listed under Day 5 errors, with available AED −205.00 at the decision. Writing README, NUMBERS, AMBIGUITIES, and REJECTED.
- 21:39 — Criteria refused: 2, 6, 7, and 8. Criteria accepted: 1, 3, 4, and 5. Origin repo creation is still blocked on team setup, so the git history stays local until a remote exists.
- 21:47 — Moved the core from Python to Effect 4.2.3. The ledger stays an in-memory program with no HTTP layer.
- 21:48 — Effect replay matches the Python figures: Day 5 close AED −230.00, final AED 390.93 and BHD 10.008, Day 2 pre-fee balance −370.00. Passing suite: 22 tests. The fee-retention test still fails on 390.00 versus 465.00.
- 21:49 — Removed the Python sources. README, NUMBERS, and REJECTED now describe the Effect core.
- 22:06 — Goal armed for a production architecture note. Re-read the Effect journal, ledger scans, authorization states, and reversal path before writing.
- 22:08 — Wrote ARCHITECTURE.md from the current code: full-journal scans as the first scale break, a backdating gate as the pre-live control, authorization endings the model actually has, and the scope cuts with the risk each one defers. Checked that the note does not replay the sample stream.
- 22:35 — Removed the unused-framework notes from README, REJECTED, and this log. The runnable core is unchanged.
