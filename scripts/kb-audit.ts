import { runDefaultKbAudit } from "@/server/kb/audit";

const report = runDefaultKbAudit();

console.log(`KB Audit @ ${report.generatedAt}`);
console.log(`Extracted ${report.facts.length} date/fee/duration facts.`);
console.log(`Flagged ${report.conflicts.length} potential conflict(s):`);
for (const conflict of report.conflicts) {
  console.log(`\n- [${conflict.topic} / ${conflict.kind}] ${conflict.description}`);
  for (const v of conflict.values) {
    console.log(`    (${v.source}) ${v.value} — "${v.context}"`);
  }
}
