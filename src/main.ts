import { Effect } from "effect"
import { formatReport } from "./report.js"
import { replay } from "./replay.js"

const report = Effect.runSync(replay())
process.stdout.write(formatReport(report))
