/** Offline replay: only the supplied JSON files are read. */
import { readFile } from "node:fs/promises";
import { Command } from "commander";
import { calibrateJudge } from "../lib/evals/judgeCalibration";

const options = new Command()
  .requiredOption("--report <file>", "eval:serial report.json with frozen Judge attempts")
  .requiredOption("--labels <file>", "human labels for the same run")
  .option("--floors <values>", "comma-separated heuristic percentage floors", "60,70,75,80,85")
  .option("--judge-thresholds <values>", "comma-separated Judge macro cutoffs (0–10)", "5")
  .parse().opts<{ report: string; labels: string; floors: string; judgeThresholds: string }>();

function numberList(values: string): number[] {
  return values.split(",").map(value => value.trim() === "" ? NaN : Number(value));
}

try {
  const [report, labels] = await Promise.all([readFile(options.report, "utf8"), readFile(options.labels, "utf8")]);
  const result = calibrateJudge(JSON.parse(report), JSON.parse(labels),
    numberList(options.floors), numberList(options.judgeThresholds));
  console.log(JSON.stringify(result, null, 2));
  if (!result.judge.matched) process.exitCode = 2;
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
