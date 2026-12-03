import { describe, expect, it } from "vitest";
import { calibrateJudge } from "./judgeCalibration";

const run = { id: "run-a" };
function attempt(chapter_index: number, heuristic_pct: number, macro_score: number) {
  return {
    id: `a${chapter_index}`, run_id: run.id, chapter_index, prompt_version: "v2",
    window_chapters: [chapter_index - 2, chapter_index - 1, chapter_index],
    status: "ok", heuristic_pct, quality_floor: 85, gate_pass: heuristic_pct >= 85,
    macro_score, would_block: macro_score < 5,
  };
}
function labels(...pairs: Array<[number, "good" | "fatiguing", string?]>) {
  return { run_id: run.id, labels: pairs.map(([chapter_index, label, snapshot_id]) => ({ chapter_index, label, snapshot_id })) };
}

describe("per-attempt judge calibration", () => {
  it("replays the judge decision and sweeps only heuristic percentage floors", () => {
    const snapshots = [attempt(21, 80, 4.9), attempt(22, 68, 5), attempt(23, 85, 7), attempt(24, 65, 3)];
    const report = calibrateJudge({ run, judge_snapshots: snapshots },
      labels([21, "good", "a21"], [22, "fatiguing", "a22"], [23, "good", "a23"], [24, "fatiguing", "a24"]), [65, 85], [4, 5, 6]);
    expect(report.judge).toEqual({ true_positives: 1, false_positives: 1, true_negatives: 1, false_negatives: 1, matched: 4, unknown: 0, agreement: 0.5 });
    expect(report.heuristic_floor_only[0]).toMatchObject({ true_positives: 0, false_positives: 0, false_negatives: 2 });
    expect(report.heuristic_floor_only[1]).toMatchObject({ true_positives: 2, false_positives: 1, true_negatives: 1 });
    expect(report.judge_macro_thresholds[0]).toMatchObject({ true_positives: 1, false_positives: 0, false_negatives: 1 });
    expect(report.judge_macro_thresholds[1]).toMatchObject(report.judge);
    expect(report.judge_macro_thresholds[2]).toMatchObject({ true_positives: 2, false_positives: 1, false_negatives: 0 });
    expect(report.simulated_judge_blocks.map(row => row.chapter_index)).toEqual([21, 24]);
  });

  it("honors cold start in the heuristic comparison and preserves failures as unknown judge calls", () => {
    const failed = { ...attempt(3, 40, 0), status: "call_failed", macro_score: null, would_block: null };
    const first = { ...attempt(1, 30, 5), window_chapters: [1] };
    const report = calibrateJudge({ run, novel: { chapters: [{ chapter_index: 1 }, { chapter_index: 7 }] }, judge_snapshots: [first, failed] },
      labels([1, "good", "a1"], [3, "fatiguing", "a3"], [7, "good"]), [85]);
    expect(report.judge).toMatchObject({ matched: 1, unknown: 2, true_negatives: 1, agreement: 1 });
    expect(report.heuristic_floor_only[0]).toMatchObject({ matched: 2, unknown: 1, true_negatives: 1, true_positives: 1 });
    expect(report.chapters_without_snapshot).toEqual([7]);
    expect(report.unscored_judge_attempts).toEqual([{ chapter_index: 3, snapshot_id: "a3", status: "call_failed" }]);
    expect(report.chapters.map(row => row.issue)).toEqual([null, "call_failed", "no_snapshot"]);
  });

  it("never attaches a chapter-only label for an edited manuscript to its sole retained attempt", () => {
    const snapshot = { ...attempt(7, 60, 3), messages: [{ role: "user", content: "第七章旧稿" }] };
    const data = { run, novel: { chapters: [{ chapter_index: 7, content: "第七章人工修订稿" }] }, judge_snapshots: [snapshot] };
    const unbound = calibrateJudge(data, labels([7, "good"]));
    expect(unbound.chapters[0]).toMatchObject({ issue: "snapshot_id_required", snapshot_id: null, attempt_ids: ["a7"] });
    expect(unbound.judge).toMatchObject({ matched: 0, unknown: 1, false_positives: 0 });
    expect(unbound.judge_macro_thresholds[0].matched).toBe(0);
    expect(unbound.heuristic_floor_only.every(row => row.matched === 0)).toBe(true);
    expect(calibrateJudge(data, labels([7, "fatiguing", "a7"])).judge.true_positives).toBe(1);
  });

  it("requires an attempt ID for retried chapters even if only one attempt succeeded", () => {
    const snapshot = attempt(7, 60, 4);
    const other = { ...snapshot, id: "b7", status: "invalid_response", would_block: null, macro_score: null };
    const data = { run, judge_snapshots: [snapshot, other] };
    expect(calibrateJudge(data, labels([7, "fatiguing"])).chapters[0].issue).toBe("multiple_attempts");
    expect(calibrateJudge(data, labels([7, "fatiguing", "wrong"])).chapters[0].issue).toBe("snapshot_id_not_found");
    expect(calibrateJudge(data, labels([7, "fatiguing", "a7"])).judge.true_positives).toBe(1);
  });

  it("refuses to mix runs or count a label or attempt twice", () => {
    const snapshot = attempt(4, 60, 5);
    expect(() => calibrateJudge({ run }, { ...labels([4, "good"]), run_id: "other" })).toThrow("same run");
    expect(() => calibrateJudge({ run, judge_snapshots: [{ ...snapshot, run_id: "other" }] }, labels([4, "good"]))).toThrow("different run");
    expect(() => calibrateJudge({ run }, labels([4, "good"], [4, "fatiguing"]))).toThrow("one human label");
    expect(() => calibrateJudge({ run, judge_snapshots: [snapshot, snapshot] }, labels([4, "good"]))).toThrow("Duplicate");
  });

  it("reports historical exports as unscored and rejects invalid floor percentages", () => {
    const report = calibrateJudge({ run }, labels([21, "good"]));
    expect(report).toMatchObject({ snapshot_export_present: false, judge: { unknown: 1, matched: 0, agreement: null } });
    expect(() => calibrateJudge({ run }, labels([3, "good"]), [101])).toThrow();
    expect(() => calibrateJudge({ run }, labels([3, "good"]), [85], [11])).toThrow();
  });
});
