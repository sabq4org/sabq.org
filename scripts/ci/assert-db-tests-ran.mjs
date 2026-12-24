#!/usr/bin/env node
/**
 * يفشل إذا تُخطي أي اختبار قاعدة بيانات في تقرير vitest (JSON). الاختبارات
 * تُتخطى بصمت حين يغيب متغير رابطها، فبقي 92 منها بلا تشغيل حتى 2026-12-24.
 * اختبار جديد بمتغير جديد: أضف المتغير لخطوة Unit tests في build-and-unit-tests.yml.
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";

// تعمل في خطوة Service-guide المستقلة على مقبس محلي، وتتحقق هناك من نفسها.
const RUN_ELSEWHERE = new Set([
  "serviceGuideFlow.integration.test.ts",
  "serviceGuideDesk.integration.test.ts",
  "newsroom.integration.test.ts",
]);
// اختبار قاعدة بيانات واحد خارج تسمية *.integration.test.ts.
const EXTRA = new Set(["botPersonalSchedule.test.ts"]);

const report = JSON.parse(readFileSync(process.argv[2], "utf8"));
const suites = report.testResults.filter(({ name }) => {
  const file = basename(name);
  return (file.endsWith(".integration.test.ts") || EXTRA.has(file)) && !RUN_ELSEWHERE.has(file);
});
const notRun = suites.flatMap(({ name, assertionResults }) =>
  assertionResults
    .filter(({ status }) => status !== "passed" && status !== "failed")
    .map(({ fullName }) => `${basename(name)}: ${fullName}`),
);

if (suites.length === 0) {
  console.error("No database suites found in the report.");
  process.exit(1);
}
if (notRun.length > 0) {
  console.error(`${notRun.length} database tests were skipped:\n${notRun.join("\n")}`);
  process.exit(1);
}
const total = suites.reduce((sum, suite) => sum + suite.assertionResults.length, 0);
console.log(`${total} database tests ran in ${suites.length} files.`);
