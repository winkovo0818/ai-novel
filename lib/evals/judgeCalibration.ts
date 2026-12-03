import { z } from "zod";
import { MIN_WINDOW_FOR_GATE } from "../agent/qualityGate";

const id = z.string().trim().min(1);
const chapter = z.number().int().positive();
const percent = z.number().min(0).max(100);

const Report = z.object({
  run: z.object({ id }),
  novel: z.object({ chapters: z.array(z.object({ chapter_index: chapter })) }).optional(),
  judge_snapshots: z.array(z.object({
    id,
    run_id: id,
    chapter_index: chapter,
    prompt_version: id,
    window_chapters: z.array(chapter).nonempty(),
    heuristic_pct: percent,
    quality_floor: percent,
    gate_pass: z.boolean(),
    status: z.enum(["ok", "pending", "deferred", "invalid_response", "call_failed"]),
    macro_score: z.number().min(0).max(10).nullable(),
    would_block: z.boolean().nullable(),
  })).optional(),
});

const Labels = z.object({
  run_id: id,
  labels: z.array(z.object({
    chapter_index: chapter,
    snapshot_id: id.optional(),
    label: z.enum(["good", "fatiguing"]),
  })).nonempty(),
});

type Snapshot = NonNullable<z.infer<typeof Report>["judge_snapshots"]>[number];
type Label = z.infer<typeof Labels>["labels"][number];

function matchSnapshot(label: Label, attempts: Snapshot[]) {
  if (label.snapshot_id) {
    const snapshot = attempts.find(row => row.id === label.snapshot_id);
    return { snapshot, issue: snapshot ? null : "snapshot_id_not_found" };
  }
  // A sole recorded attempt can differ from the final manuscript after editing
  // or a retry whose diagnostic write failed. Only a reviewed ID binds a label.
  if (attempts.length === 0) return { snapshot: undefined, issue: "no_snapshot" };
  const issue = attempts.length > 1 ? "multiple_attempts" : "snapshot_id_required";
  return { snapshot: undefined, issue };
}

function matrix(decisions: Array<{ fatiguing: boolean; block: boolean | null }>) {
  const counts = { true_positives: 0, false_positives: 0, true_negatives: 0, false_negatives: 0, unknown: 0 };
  for (const { fatiguing, block } of decisions) {
    if (block === null) counts.unknown++;
    else if (block && fatiguing) counts.true_positives++;
    else if (block) counts.false_positives++;
    else if (fatiguing) counts.false_negatives++;
    else counts.true_negatives++;
  }
  const matched = decisions.length - counts.unknown;
  return { ...counts, matched, agreement: matched ? (counts.true_positives + counts.true_negatives) / matched : null };
}

/** Replay decisions over one exported run; chapter labels never cross runs or retries. */
export function calibrateJudge(
  reportInput: unknown, labelsInput: unknown, floors: number[] = [60, 70, 75, 80, 85], judgeThresholds: number[] = [5],
) {
  const report = Report.parse(reportInput);
  const labels = Labels.parse(labelsInput);
  const thresholds = z.array(percent).nonempty().parse(floors);
  const macroThresholds = z.array(z.number().min(0).max(10)).nonempty().parse(judgeThresholds);
  if (labels.run_id !== report.run.id) throw new Error("Labels and report must belong to the same run");
  if (new Set(labels.labels.map(row => row.chapter_index)).size !== labels.labels.length) {
    throw new Error("Only one human label per chapter is supported");
  }
  const snapshots = report.judge_snapshots ?? [];
  const byChapter = new Map<number, Snapshot[]>();
  const ids = new Set<string>();
  for (const snapshot of snapshots) {
    if (snapshot.run_id !== report.run.id) throw new Error("Snapshot belongs to a different run");
    if (ids.has(snapshot.id)) throw new Error("Duplicate snapshot ID");
    ids.add(snapshot.id);
    if (!byChapter.has(snapshot.chapter_index)) byChapter.set(snapshot.chapter_index, []);
    byChapter.get(snapshot.chapter_index)!.push(snapshot);
  }

  const chapters = labels.labels.map(label => {
    const attempts = byChapter.get(label.chapter_index) ?? [];
    const { snapshot, issue } = matchSnapshot(label, attempts);
    const judgeBlock = snapshot?.status === "ok" ? snapshot.would_block : null;
    let reason = issue;
    if (snapshot && judgeBlock === null) {
      reason = snapshot.status === "ok" ? "missing_decision" : snapshot.status;
    }
    return {
      chapter_index: label.chapter_index,
      label: label.label,
      snapshot_id: snapshot?.id ?? null,
      attempt_ids: attempts.map(row => row.id),
      issue: reason,
      prompt_version: snapshot?.prompt_version ?? null,
      judge_macro_out_of_10: snapshot?.status === "ok" ? snapshot.macro_score : null,
      judge_would_block: judgeBlock,
      heuristic_pct: snapshot?.heuristic_pct ?? null,
      recorded_quality_floor: snapshot?.quality_floor ?? null,
      recorded_gate_pass: snapshot?.gate_pass ?? null,
      window_size: snapshot?.window_chapters.length ?? null,
    };
  });
  const heuristic = [...new Set(thresholds)].map(floor => ({
    floor_pct: floor,
    ...matrix(chapters.map(row => ({
      fatiguing: row.label === "fatiguing",
      // Existing quality gate skips the percentage floor for windows smaller than three.
      block: row.heuristic_pct == null || row.window_size == null ? null : row.window_size >= MIN_WINDOW_FOR_GATE && row.heuristic_pct < floor,
    }))),
  }));
  const judgeSweeps = [...new Set(macroThresholds)].map(threshold => ({
    threshold_out_of_10: threshold,
    ...matrix(chapters.map(row => ({
      fatiguing: row.label === "fatiguing",
      block: row.judge_macro_out_of_10 === null ? null : row.judge_macro_out_of_10 < threshold,
    }))),
  }));
  return {
    run_id: report.run.id,
    snapshot_export_present: report.judge_snapshots !== undefined,
    label_count: labels.labels.length,
    attempt_count: snapshots.length,
    chapters_without_snapshot: report.novel?.chapters.filter(row => !byChapter.has(row.chapter_index))
      .map(row => row.chapter_index) ?? null,
    unscored_judge_attempts: snapshots.filter(row => row.status !== "ok" || row.would_block === null)
      .map(row => ({ chapter_index: row.chapter_index, snapshot_id: row.id, status: row.status })),
    simulated_judge_blocks: snapshots.filter(row => row.status === "ok" && row.would_block)
      .map(row => ({ chapter_index: row.chapter_index, snapshot_id: row.id })),
    judge: matrix(chapters.map(row => ({ fatiguing: row.label === "fatiguing", block: row.judge_would_block }))),
    judge_macro_thresholds: judgeSweeps,
    heuristic_floor_only: heuristic,
    chapters,
  };
}
