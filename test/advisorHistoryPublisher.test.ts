import assert from "node:assert/strict";
import test from "node:test";
import { publishAdvisorReport } from "../src/hive/advisorHistoryPublisher.js";
import type { AdvisorReport } from "../src/hive/advisorOrchestrator.js";

test("durable publisher safely skips when ingestion credentials are absent", async () => {
  const report = {} as AdvisorReport;
  const result = await publishAdvisorReport(report, {});
  assert.equal(result, false);
});
