/**
 * Eval: runs every scenario several times against the real Groq API (the LLM
 * is non-deterministic, so one run proves little) and reports pass rates.
 *
 *   npm run eval            # 3 runs per scenario
 *   npm run eval -- 5       # 5 runs per scenario
 *   GROQ_MODEL=openai/gpt-oss-120b npm run eval   # compare models
 */
import { resolve } from "node:path";
import dotenv from "dotenv";
import { createGroqAdvisor } from "../src/llm/groq.js";
import type { CheckResult } from "./checks.js";
import { SCENARIOS } from "./scenarios.js";

dotenv.config({ path: resolve(import.meta.dirname, "../../.env"), quiet: true });

const runs = Number(process.argv[2] ?? 3);
const minPassRate = Number(process.env.EVAL_MIN_PASS_RATE ?? 0.8);
const { GROQ_API_KEY: apiKey, GROQ_MODEL: model } = process.env;
if (!apiKey || !model) {
  console.error("Set GROQ_API_KEY and GROQ_MODEL in .env to run the eval.");
  process.exit(1);
}

const advisor = createGroqAdvisor({
  apiKey,
  model,
  // More patient than the web app: the eval sends many requests in a row and
  // the free tier limits tokens per minute, so waiting for Retry-After is fine here.
  retryPolicy: { maxAttempts: 6, baseDelayMs: 2000, maxDelayMs: 60_000 },
  logger: { info: () => {}, warn: (m: string) => console.log(`    ${m}`), error: console.error },
});

interface ScenarioResult {
  name: string;
  passed: number;
}

console.log(`Eval: ${SCENARIOS.length} scenarios x ${runs} runs, model ${model}\n`);
const results: ScenarioResult[] = [];

for (const scenario of SCENARIOS) {
  console.log(scenario.name);
  const result: ScenarioResult = { name: scenario.name, passed: 0 };
  for (let run = 1; run <= runs; run++) {
    let checks: CheckResult[];
    try {
      const answer = await advisor.recommend({ ...scenario, date: scenario.weather.date });
      checks = scenario.checks.map((check) => check(answer, scenario.weather));
    } catch (err) {
      checks = [{ name: "valid answer", passed: false, detail: (err as Error).message }];
    }
    const failed = checks.filter((c) => !c.passed);
    if (failed.length === 0) result.passed++;
    const summary = failed.map((c) => `${c.name}${c.detail ? ` (${c.detail})` : ""}`).join("; ");
    console.log(`  run ${run}: ${failed.length === 0 ? "pass" : `FAIL - ${summary}`}`);
  }
  results.push(result);
}

const total = results.reduce((n, r) => n + r.passed, 0);
const possible = SCENARIOS.length * runs;
const pct = (passed: number, of: number) => `${Math.round((passed / of) * 100)}%`;
const width = Math.max(...results.map((r) => r.name.length)) + 2;

console.log(`\n${"Scenario".padEnd(width)}Passed  Rate`);
for (const r of results) {
  console.log(`${r.name.padEnd(width)}${`${r.passed}/${runs}`.padEnd(8)}${pct(r.passed, runs)}`);
}
console.log(`${"Overall".padEnd(width)}${`${total}/${possible}`.padEnd(8)}${pct(total, possible)}`);

if (total / possible < minPassRate) {
  console.log(`\nBelow the ${pct(minPassRate, 1)} threshold (EVAL_MIN_PASS_RATE).`);
  process.exit(1);
}
