"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

interface AcceptanceFlaggedChapter {
  chapter_index: number;
  reason: string;
  score_pct?: number;
  judge_macro?: number | null;
  self_healed: boolean;
}

interface AcceptanceChapter {
  id: string;
  chapter_index: number;
  title: string;
  status: string;
  word_count: number;
  summary: string | null;
  heuristic_pct: number | null;
  judge_macro: number | null;
  flagged: boolean;
  flag_reason: string | null;
  self_healed: boolean;
  updated_at: string;
}

interface AcceptanceData {
  novel: {
    id: string;
    title: string;
    created_at: string;
    has_bible: boolean;
    target_total_chapters: number;
    done_chapters: number;
    total_words: number;
    tier: string | null;
    idea: string | null;
  };
  run: {
    id: string;
    status: string;
    current_chapter: number;
    total_chapters: number;
    target_total_chapters: number;
    autonomous_loop: boolean;
    pause_reason: string | null;
    last_error: string | null;
    last_progress_at: string;
  } | null;
  stage: {
    key: string;
    label: string;
    active_job_type: string | null;
    active_job_status: string | null;
    rework_in_flight: boolean;
  };
  quality: {
    avg_heuristic_pct: number | null;
    avg_judge_macro: number | null;
    self_heal_count: number;
    flagged_count: number;
    flagged_chapters: AcceptanceFlaggedChapter[];
  };
  story_health: {
    plot_threads: {
      total: number;
      resolved: number;
      unresolved: Array<{ title: string; status: string; introduced_in?: number }>;
    };
    foreshadowing: {
      total: number;
      resolved: number;
      unresolved: Array<{ clue: string; status: string; introduced_in?: number }>;
    };
  };
  cost: {
    spent_cny: number;
    cap_cny: number | null;
    daily_spent_cny: number;
    daily_cap_cny: number | null;
  };
  chapters: AcceptanceChapter[];
}

interface ChapterDetail {
  id: string;
  title: string;
  content: string;
  chapter_index: number;
  status: string;
  updated_at: string;
}

const ACTIVE_STAGE_KEYS = new Set(["bootstrapping", "planning", "drafting", "reworking"]);
const POLL_INTERVAL_MS = 2500;
const REWORK_POLL_INTERVAL_MS = 1500;

const REWORK_PRESETS = [
  "加强本章核心冲突与反转张力，去掉多余铺垫。",
  "加快叙事节奏，压缩空泛心理描写，用具体动作推进。",
  "去除模板化表达，强化人物口吻与现场画面感。",
] as const;

function stageBadgeClasses(stageKey: string): string {
  if (stageKey === "completed") {
    return "border-[#597a45]/35 bg-[#eef4ea] text-[#3a552a]";
  }
  if (stageKey === "needs_review" || stageKey === "failed") {
    return "border-[#b45348]/40 bg-[#fdf3f2] text-[#8d332a]";
  }
  if (stageKey === "paused" || stageKey === "cancelled") {
    return "border-[#b87422]/40 bg-[#fbf3e6] text-[#8a5111]";
  }
  if (ACTIVE_STAGE_KEYS.has(stageKey)) {
    return "border-accent-bright/45 bg-paper-soft text-accent";
  }
  return "border-border-subtle bg-secondary text-text-secondary";
}

function tierLabel(tier: string | null): string {
  if (tier === "short") return "试读短篇";
  if (tier === "medium") return "中篇连载";
  if (tier === "long") return "长篇连载";
  return "全自动连载";
}

function buildFlagReworkInstruction(reason: string | null): string {
  const detail = reason?.trim() || "提升本章文笔流畅度、句式节奏与因果连贯性";
  const prefix = "请严格针对以下质检抽检问题精修重写本章，保留原有核心剧情推进、关键人物事件和末尾钩子，重点消除下列缺陷：";
  return `${prefix}${detail}`.slice(0, 980);
}

export function CreationLedgerClient({
  novelId,
  initialTitle,
}: {
  novelId: string;
  initialTitle: string;
}) {
  const [data, setData] = useState<AcceptanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [actionPending, setActionPending] = useState<"pause" | "resume" | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [chapterFilter, setChapterFilter] = useState<"all" | "flagged">("all");
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null);

  const [chapterDetail, setChapterDetail] = useState<ChapterDetail | null>(null);
  const [chapterLoading, setChapterLoading] = useState(false);
  const [chapterError, setChapterError] = useState<string | null>(null);
  const chapterCacheRef = useRef<Map<string, ChapterDetail>>(new Map());

  const [reworkInstruction, setReworkInstruction] = useState("");
  const [reworkSubmitting, setReworkSubmitting] = useState(false);
  const [dismissingChapter, setDismissingChapter] = useState<number | null>(null);
  const [activeReworkJob, setActiveReworkJob] = useState<{
    chapterIndex: number;
    chapterId: string;
    jobId: string;
  } | null>(null);
  const [reworkBanner, setReworkBanner] = useState<{
    tone: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const loadAcceptance = useCallback(
    async (opts: { silent?: boolean } = {}) => {
      if (!opts.silent) setLoading(true);
      try {
        const res = await fetch(`/api/novels/${novelId}/acceptance`, { cache: "no-store" });
        const json = (await res.json().catch(() => null)) as
          | { ok: true; data: AcceptanceData }
          | { ok: false; error?: { message?: string } }
          | null;

        if (!res.ok || !json || !json.ok) {
          setFetchError(
            json && !json.ok && json.error?.message
              ? json.error.message
              : "读取创作手账失败，请稍后重试。",
          );
          return;
        }

        setFetchError(null);
        setData(json.data);
      } catch {
        setFetchError("网络异常，无法刷新创作进度。");
      } finally {
        setLoading(false);
      }
    },
    [novelId],
  );

  // Initial load + visibility refresh
  useEffect(() => {
    void loadAcceptance();
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void loadAcceptance({ silent: true });
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [loadAcceptance]);

  const stageKey = data?.stage.key ?? "idle";
  const isStageActive = ACTIVE_STAGE_KEYS.has(stageKey);

  // Poll every 2.5s only while the autonomous loop is active
  useEffect(() => {
    if (!isStageActive) return;
    const timer = setInterval(() => {
      void loadAcceptance({ silent: true });
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [isStageActive, loadAcceptance]);

  // Dynamic browser tab title so users can monitor progress from other tabs
  useEffect(() => {
    if (!data) return;
    const title = data.novel.title || initialTitle;
    if (isStageActive) {
      document.title = `[${data.novel.done_chapters}/${data.novel.target_total_chapters}] ${title} · 创作手账`;
    } else if (data.stage.key === "completed") {
      document.title = `✓ 已完成 · ${title} · Inkweft`;
    } else {
      document.title = `${title} · 创作手账 · Inkweft`;
    }
  }, [data, initialTitle, isStageActive]);

  const chapters = useMemo(() => data?.chapters ?? [], [data]);
  const filteredChapters = useMemo(() => {
    if (chapterFilter === "flagged") {
      return chapters.filter((ch) => ch.flagged);
    }
    return chapters;
  }, [chapterFilter, chapters]);

  // Keep a valid chapter selected automatically as new chapters stream in
  useEffect(() => {
    if (chapters.length === 0) {
      setSelectedChapterId(null);
      return;
    }
    const visiblePool = filteredChapters.length > 0 ? filteredChapters : chapters;
    const stillVisible = visiblePool.some((ch) => ch.id === selectedChapterId);
    if (!stillVisible) {
      const preferred =
        visiblePool.find((ch) => ch.status === "done") ?? visiblePool[0] ?? null;
      setSelectedChapterId(preferred?.id ?? null);
    }
  }, [chapters, filteredChapters, selectedChapterId]);

  const selectedChapterMeta = useMemo(
    () => chapters.find((ch) => ch.id === selectedChapterId) ?? null,
    [chapters, selectedChapterId],
  );

  // Fetch prose for selected chapter with versioned client cache
  useEffect(() => {
    if (!selectedChapterMeta) {
      setChapterDetail(null);
      return;
    }
    const cacheKey = `${selectedChapterMeta.id}:${selectedChapterMeta.updated_at}`;
    const cached = chapterCacheRef.current.get(cacheKey);
    if (cached) {
      setChapterDetail(cached);
      setChapterError(null);
      return;
    }

    let cancelled = false;
    setChapterLoading(true);
    setChapterError(null);
    fetch(`/api/chapters/${selectedChapterMeta.id}`, { cache: "no-store" })
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as
          | { ok: true; data: ChapterDetail }
          | { ok: false; error?: { message?: string } }
          | null;
        if (cancelled) return;
        if (!res.ok || !json || !json.ok) {
          setChapterError(
            json && !json.ok && json.error?.message
              ? json.error.message
              : "章节正文加载失败。",
          );
          return;
        }
        chapterCacheRef.current.set(cacheKey, json.data);
        setChapterDetail(json.data);
      })
      .catch(() => {
        if (!cancelled) setChapterError("网络异常，无法加载章节正文。");
      })
      .finally(() => {
        if (!cancelled) setChapterLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedChapterMeta]);

  // Poll single-chapter rework job until completion, then evict cache and refresh
  useEffect(() => {
    if (!activeReworkJob) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetch(
          `/api/novels/${novelId}/chapters/${activeReworkJob.chapterIndex}/rework?jobId=${encodeURIComponent(activeReworkJob.jobId)}`,
          { cache: "no-store" },
        );
        const json = (await res.json().catch(() => null)) as
          | { ok: true; data: { found: boolean; status?: string; last_error?: string | null } }
          | null;
        if (cancelled || !res.ok || !json?.ok || !json.data.found) return;
        const jobStatus = json.data.status;
        if (jobStatus === "done") {
          for (const key of Array.from(chapterCacheRef.current.keys())) {
            if (key.startsWith(`${activeReworkJob.chapterId}:`)) {
              chapterCacheRef.current.delete(key);
            }
          }
          const doneIndex = activeReworkJob.chapterIndex;
          setActiveReworkJob(null);
          setReworkInstruction("");
          setReworkBanner({
            tone: "success",
            text: `第 ${doneIndex} 章已按指令重修完成，记忆与摘要已同步，旧版已存档。`,
          });
          await loadAcceptance({ silent: true });
        } else if (jobStatus === "failed") {
          const errText = json.data.last_error || "单章返工执行失败，请稍后重试。";
          setActiveReworkJob(null);
          setReworkBanner({ tone: "error", text: errText });
        }
      } catch {
        // Transient network poll errors stay silent until next tick.
      }
    };

    const timer = setInterval(() => {
      void poll();
    }, REWORK_POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeReworkJob, loadAcceptance, novelId]);

  const handleReworkSubmit = async (overrideInstruction?: string) => {
    if (!selectedChapterMeta) return;
    const raw = overrideInstruction !== undefined ? overrideInstruction : reworkInstruction;
    const trimmed = raw.trim();
    if (trimmed.length < 2) {
      setReworkBanner({ tone: "error", text: "请输入至少 2 个字的返工修改意见。" });
      return;
    }

    if (overrideInstruction !== undefined) {
      setReworkInstruction(trimmed);
    }
    setReworkSubmitting(true);
    setReworkBanner(null);
    try {
      const res = await fetch(
        `/api/novels/${novelId}/chapters/${selectedChapterMeta.chapter_index}/rework`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ instruction: trimmed }),
        },
      );
      const json = (await res.json().catch(() => null)) as
        | { ok: true; data: { job_id: string; chapter_index: number } }
        | { ok: false; error?: { message?: string } }
        | null;

      if (!res.ok || !json || !json.ok) {
        setReworkBanner({
          tone: "error",
          text:
            json && !json.ok && json.error?.message
              ? json.error.message
              : "提交返工请求失败，请稍后重试。",
        });
        return;
      }

      setActiveReworkJob({
        chapterIndex: selectedChapterMeta.chapter_index,
        chapterId: selectedChapterMeta.id,
        jobId: json.data.job_id,
      });
      setReworkBanner({
        tone: "info",
        text: `已收到第 ${selectedChapterMeta.chapter_index} 章返工指令，后台正在重写并同步记忆…`,
      });
    } catch {
      setReworkBanner({ tone: "error", text: "网络异常，无法提交返工指令。" });
    } finally {
      setReworkSubmitting(false);
    }
  };

  const handleDismissFlag = async (chapterIndex: number) => {
    if (dismissingChapter !== null) return;
    setDismissingChapter(chapterIndex);
    setReworkBanner(null);
    try {
      const res = await fetch(`/api/novels/${novelId}/acceptance`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "dismiss_flag", chapter_index: chapterIndex }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; data: { remaining_flagged_count: number } }
        | { ok: false; error?: { message?: string } }
        | null;
      if (!res.ok || !json || !json.ok) {
        setReworkBanner({
          tone: "error",
          text:
            json && !json.ok && json.error?.message
              ? json.error.message
              : "清除抽检提示失败，请稍后重试。",
        });
        return;
      }
      await loadAcceptance({ silent: true });
      setReworkBanner({
        tone: "success",
        text: `第 ${chapterIndex} 章已标为已验收，抽检提示已清除。`,
      });
    } catch {
      setReworkBanner({ tone: "error", text: "网络异常，无法更新验收状态。" });
    } finally {
      setDismissingChapter(null);
    }
  };

  const handleControlAction = async (action: "pause" | "resume") => {
    setActionPending(action);
    setActionMessage(null);
    try {
      const res = await fetch(`/api/novels/${novelId}/auto-generate/${action}`, {
        method: "POST",
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true }
        | { ok: false; error?: { message?: string } }
        | null;
      if (!res.ok || !json?.ok) {
        setActionMessage(
          json && !json.ok && json.error?.message
            ? json.error.message
            : action === "pause"
              ? "暂停失败，请重试。"
              : "恢复继续失败，请重试。",
        );
      } else {
        setActionMessage(action === "pause" ? "已请求暂停，当前章节收尾后停稳。" : "已重新唤醒后台创作引擎。");
        await loadAcceptance({ silent: true });
      }
    } catch {
      setActionMessage("操作请求失败，请检查网络。");
    } finally {
      setActionPending(null);
    }
  };

  const novelTitle = data?.novel.title ?? initialTitle;
  const doneCount = data?.novel.done_chapters ?? 0;
  const targetTotal = Math.max(1, data?.novel.target_total_chapters ?? 10);
  const progressPct = Math.min(100, Math.round((doneCount / targetTotal) * 100));
  const remainingChapters = Math.max(0, targetTotal - doneCount);

  const stageSteps = useMemo(() => {
    const hasBible = data?.novel.has_bible ?? false;
    const isCompleted = stageKey === "completed";
    const isBoot = stageKey === "bootstrapping" || (!hasBible && isStageActive);
    const isPlan = stageKey === "planning";
    const isDraft =
      stageKey === "drafting"
      || stageKey === "reworking"
      || ((stageKey === "paused" || stageKey === "needs_review" || stageKey === "failed") && hasBible && !isCompleted);

    return [
      {
        code: "01",
        label: "构建设定",
        desc: hasBible ? "书名、人物与世界规则已就绪" : "正在合成书名、角色卡与世界观",
        state: hasBible ? "done" : isBoot ? "active" : "pending",
      },
      {
        code: "02",
        label: "规划分卷",
        desc: isPlan ? "正在铺设章节细纲与伏笔" : hasBible && !isBoot ? "分卷大纲与转折节点已排期" : "等待设定合成",
        state: hasBible && !isPlan && !isBoot ? "done" : isPlan ? "active" : "pending",
      },
      {
        code: "03",
        label: "撰稿自愈",
        desc: isCompleted
          ? "全部章节撰稿与记忆归档已完成"
          : `已成稿 ${doneCount} / ${targetTotal} 章`,
        state: isCompleted ? "done" : isDraft ? "active" : "pending",
      },
      {
        code: "04",
        label: "成书验收",
        desc: isCompleted ? "可阅读抽检、单章返工或导出" : "完成后自动高亮抽检章并通知",
        state: isCompleted ? "done" : "pending",
      },
    ] as const;
  }, [data, doneCount, isStageActive, stageKey, targetTotal]);

  const selectedIndexInList = filteredChapters.findIndex((c) => c.id === selectedChapterId);
  const prevChapter = selectedIndexInList > 0 ? filteredChapters[selectedIndexInList - 1] : null;
  const nextChapter =
    selectedIndexInList >= 0 && selectedIndexInList < filteredChapters.length - 1
      ? filteredChapters[selectedIndexInList + 1]
      : null;

  const canPause = data?.run && (data.run.status === "planning" || data.run.status === "running");
  const canResume =
    data?.run
    && (data.run.status === "paused" || data.run.status === "needs_review" || data.run.status === "failed");

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-border-subtle pb-5">
        <div className="min-w-0 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl md:text-3xl font-serif font-semibold text-heading leading-tight">
              创作手账
            </h1>
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold ${stageBadgeClasses(stageKey)}`}
            >
              {isStageActive && (
                <span className="h-2 w-2 rounded-full bg-accent-bright animate-pulse" />
              )}
              {data?.stage.label ?? "读取创作状态…"}
            </span>
            {data?.novel.tier && (
              <span className="rounded-full border border-border-subtle bg-paper-soft px-2.5 py-0.5 text-[11px] font-medium text-text-secondary">
                {tierLabel(data.novel.tier)}
              </span>
            )}
          </div>

          <p className="mt-1.5 text-sm text-text-secondary max-w-3xl line-clamp-2">
            {data?.novel.idea
              ? `初始想法：${data.novel.idea}`
              : `《${novelTitle}》实时流式审阅、抽检精修与成书交付台。`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadAcceptance({ silent: true })}
            className="rounded-full border border-border-strong/75 bg-surface px-4 py-2 text-xs font-semibold text-text-secondary hover:text-heading hover:border-border-strong transition cursor-pointer"
          >
            刷新进度
          </button>

          {canPause && (
            <button
              type="button"
              disabled={actionPending !== null}
              onClick={() => void handleControlAction("pause")}
              className="rounded-full border border-[#b87422]/45 bg-[#fbf3e6] px-4 py-2 text-xs font-bold text-[#8a5111] hover:bg-[#f6e8d2] transition cursor-pointer disabled:opacity-50"
            >
              {actionPending === "pause" ? "正在暂停…" : "暂停创作"}
            </button>
          )}

          {canResume && (
            <button
              type="button"
              disabled={actionPending !== null}
              onClick={() => void handleControlAction("resume")}
              className="btn-primary px-5 py-2 text-xs cursor-pointer disabled:opacity-50"
            >
              {actionPending === "resume" ? "正在恢复…" : "继续创作"}
            </button>
          )}

          <Link
            href={`/novels/${novelId}/export`}
            className={`rounded-full border px-4 py-2 text-xs font-bold transition ${
              doneCount > 0
                ? "border-border-strong/80 bg-paper-soft text-heading hover:border-accent-bright"
                : "border-border-subtle bg-surface/60 text-text-dim pointer-events-none"
            }`}
            aria-disabled={doneCount === 0}
          >
            导出成书
          </Link>
        </div>
      </div>

        {fetchError && (
          <div role="alert" className="rounded-xl border border-[#b45348]/40 bg-[#fdf3f2] px-4 py-3 text-sm text-[#8d332a]">
            {fetchError}
          </div>
        )}

        {actionMessage && (
          <div role="status" className="rounded-xl border border-accent-bright/40 bg-paper-soft px-4 py-2.5 text-xs font-medium text-accent">
            {actionMessage}
          </div>
        )}

        {/* 4-Stage Pipeline + Live Metrics */}
        <section
          aria-label="全自动创作阶段与进度总览"
          className="card-ledger bg-surface border border-border-subtle rounded-2xl shadow-sm p-5 md:p-6 space-y-5"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {stageSteps.map((step) => (
              <div
                key={step.code}
                className={`rounded-xl border p-3.5 transition ${
                  step.state === "active"
                    ? "border-accent-bright bg-paper-soft shadow-xs"
                    : step.state === "done"
                      ? "border-[#597a45]/30 bg-[#f6faf3]"
                      : "border-border-subtle bg-surface/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-accent">{step.code}</span>
                    <span className="text-sm font-serif font-semibold text-heading">{step.label}</span>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      step.state === "done"
                        ? "bg-[#597a45]/15 text-[#3a552a]"
                        : step.state === "active"
                          ? "bg-accent text-surface"
                          : "bg-secondary text-text-dim"
                    }`}
                  >
                    {step.state === "done" ? "完成" : step.state === "active" ? "进行中" : "待开始"}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-text-secondary leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-heading">
                整体成稿进度：{doneCount} / {targetTotal} 章（{progressPct}%）
              </span>
              <span className="text-text-muted font-mono">
                累计 {(data?.novel.total_words ?? 0).toLocaleString()} 字 · 已用 ¥
                {(data?.cost.spent_cny ?? 0).toFixed(2)}
                {data?.cost.cap_cny != null ? ` / 上限 ¥${data.cost.cap_cny.toFixed(0)}` : ""}
                {data && data.quality.self_heal_count > 0
                  ? ` · 自动自愈 ${data.quality.self_heal_count} 次`
                  : ""}
                {data && data.quality.flagged_count > 0
                  ? ` · 重点抽检 ${data.quality.flagged_count} 章`
                  : ""}
              </span>
            </div>

            <progress
              value={progressPct}
              max={100}
              aria-label="整体成稿进度"
              className={`ledger-progress ${stageKey === "completed" ? "ledger-progress--done" : ""}`}
            />
          </div>

          {/* Context Callout Banner */}
          {isStageActive && (
            <div className="paper-well rounded-xl border border-border-subtle bg-well/75 px-4 py-3 text-xs text-text-secondary flex flex-wrap items-center justify-between gap-2">
              <span>
                后台多 Agent 正在独立运行并实时落库；<strong>你可以随时关闭本页或离开</strong>，完成后将在站内提醒你回来验收。
              </span>
              <span className="font-mono text-[11px] text-accent">每 2.5 秒自动同步</span>
            </div>
          )}

          {stageKey === "completed" && (
            <div className="rounded-xl border border-[#597a45]/35 bg-[#f2f7ee] px-4 py-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-[#2f4922]">
                    成书验收台 · 全书 {doneCount} 章已交付（共 {(data?.novel.total_words ?? 0).toLocaleString()} 字）
                  </p>
                  <p className="text-xs text-[#436133]">
                    {data && data.quality.flagged_count > 0
                      ? `其中 ${data.quality.flagged_count} 章已标出「建议重点抽检」，可在右侧直接用一句话让 AI 返工重修或一键导出。`
                      : "全部章节均已通过质检并归档记忆，可直接抽检、一句返工或一键导出。"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/novels/${novelId}/export`}
                    className="rounded-full border border-[#597a45]/40 bg-surface px-4 py-1.5 text-xs font-semibold text-[#2f4922] hover:bg-paper-soft transition"
                  >
                    自定义导出设定
                  </Link>
                  <Link
                    href={`/editor/${novelId}`}
                    className="rounded-full border border-[#597a45]/40 bg-surface px-4 py-1.5 text-xs font-semibold text-[#2f4922] hover:bg-paper-soft transition"
                  >
                    打开专业编辑器
                  </Link>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#597a45]/20">
                <span className="text-[11px] font-bold text-[#2f4922] mr-1">一键导出成书：</span>
                {(
                  [
                    { format: "epub", label: "EPUB 电子书" },
                    { format: "docx", label: "Word (.docx)" },
                    { format: "markdown", label: "Markdown" },
                    { format: "txt", label: "纯文本 (.txt)" },
                  ] as const
                ).map((item) => (
                  <a
                    key={item.format}
                    href={`/api/novels/${novelId}/export?format=${item.format}`}
                    download
                    className="rounded-full border border-[#597a45]/40 bg-surface px-3.5 py-1.5 text-xs font-semibold text-[#2f4922] hover:bg-[#e5efe0] transition"
                  >
                    {item.label}
                  </a>
                ))}
              </div>
            </div>
          )}

          {(stageKey === "paused" || stageKey === "needs_review" || stageKey === "failed") && (
            <div className="rounded-xl border border-[#b45348]/40 bg-[#fdf3f2] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-[#8d332a]">
                  创作已暂停：{data?.stage.label}
                </p>
                <p className="text-xs text-[#7c3b34]">
                  {data?.run?.last_error ?? "遇到内容审核、预算上限或后台中断，调整后可点击继续创作。"}
                </p>
              </div>
              {canResume && (
                <button
                  type="button"
                  disabled={actionPending !== null}
                  onClick={() => void handleControlAction("resume")}
                  className="btn-primary px-5 py-2 text-xs cursor-pointer"
                >
                  立即恢复继续
                </button>
              )}
            </div>
          )}
        </section>

        {/* Main Workspace: Live Chapter Stream (Left) + Warm Paper Reader (Right) */}
        {data && chapters.length > 0 && (
          <section aria-label="成书交付体检指标" className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="bg-surface border border-border-subtle rounded-2xl p-4">
              <p className="text-[11px] font-bold text-text-dim uppercase tracking-wider">交付篇幅</p>
              <p className="mt-1.5 text-xl font-serif font-semibold text-heading">
                {doneCount} / {targetTotal} 章
              </p>
              <p className="mt-1 text-xs text-text-muted">
                累计 {(data.novel.total_words ?? 0).toLocaleString()} 字
              </p>
            </div>

            <div className="bg-surface border border-border-subtle rounded-2xl p-4">
              <p className="text-[11px] font-bold text-text-dim uppercase tracking-wider">质检均分</p>
              <p className="mt-1.5 text-xl font-serif font-semibold text-heading">
                {data.quality.avg_heuristic_pct != null ? `${data.quality.avg_heuristic_pct} 分` : "待评估"}
              </p>
              <p className="mt-1 text-xs text-text-muted">
                {data.quality.avg_judge_macro != null
                  ? `Judge 宏观均分 ${data.quality.avg_judge_macro}/10`
                  : "7 维质检门控均分"}
              </p>
            </div>

            <div className="bg-surface border border-border-subtle rounded-2xl p-4">
              <p className="text-[11px] font-bold text-text-dim uppercase tracking-wider">自愈与抽检</p>
              <p className="mt-1.5 text-xl font-serif font-semibold text-heading">
                {data.quality.flagged_count} 章待抽检
              </p>
              <p className="mt-1 text-xs text-text-muted">
                Loop 自动自愈 {data.quality.self_heal_count} 次
              </p>
            </div>

            <div className="bg-surface border border-border-subtle rounded-2xl p-4">
              <p className="text-[11px] font-bold text-text-dim uppercase tracking-wider">主线与伏笔</p>
              <p className="mt-1.5 text-xl font-serif font-semibold text-heading">
                {data.story_health.plot_threads.resolved}/{data.story_health.plot_threads.total} 条主线
              </p>
              <p className="mt-1 text-xs text-text-muted">
                伏笔已回收 {data.story_health.foreshadowing.resolved}/{data.story_health.foreshadowing.total}
              </p>
            </div>
          </section>
        )}

        <section aria-label="章节手账与实时阅读" className="grid gap-6 lg:grid-cols-12 items-start">
          {/* Left: Streaming Chapter List */}
          <div className="lg:col-span-5 bg-surface border border-border-subtle rounded-2xl shadow-sm overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-border-subtle bg-paper-soft/75 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-serif font-semibold text-heading">章节流水</h2>
                <p className="text-[11px] text-text-muted mt-0.5">
                  已入库 {chapters.length} 章 · 点击任意章节即时阅读
                </p>
              </div>

              <div className="inline-flex rounded-full border border-border-subtle bg-surface p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setChapterFilter("all")}
                  className={`rounded-full px-3 py-1 transition cursor-pointer ${
                    chapterFilter === "all"
                      ? "bg-primary text-surface"
                      : "text-text-secondary hover:text-heading"
                  }`}
                >
                  全部 ({chapters.length})
                </button>
                <button
                  type="button"
                  onClick={() => setChapterFilter("flagged")}
                  className={`rounded-full px-3 py-1 transition cursor-pointer ${
                    chapterFilter === "flagged"
                      ? "bg-accent text-surface"
                      : "text-text-secondary hover:text-heading"
                  }`}
                >
                  重点抽检 ({data?.quality.flagged_count ?? 0})
                </button>
              </div>
            </div>

            <div className="divide-y divide-border-subtle max-h-[680px] overflow-y-auto custom-scrollbar">
              {loading && !data ? (
                <div className="p-8 text-center text-xs text-text-muted">正在加载章节手账…</div>
              ) : filteredChapters.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <p className="text-sm font-medium text-heading">
                    {chapterFilter === "flagged"
                      ? "当前没有需要重点抽检的章节"
                      : isStageActive
                        ? "第 1 章正在路上…"
                        : "暂无已写出的章节"}
                  </p>
                  <p className="text-xs text-text-muted">
                    {chapterFilter === "flagged"
                      ? "所有已生成章节质检表现良好。"
                      : "引擎完成设定与细纲后，将按章流式出现在这里。"}
                  </p>
                </div>
              ) : (
                filteredChapters.map((ch) => {
                  const selected = ch.id === selectedChapterMeta?.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setSelectedChapterId(ch.id)}
                      className={`w-full text-left px-5 py-4 transition cursor-pointer flex flex-col gap-1.5 ${
                        selected
                          ? "bg-paper-soft border-l-4 border-l-accent-bright"
                          : "hover:bg-paper-soft/55"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[11px] font-bold text-accent shrink-0">
                            第 {String(ch.chapter_index).padStart(2, "0")} 章
                          </span>
                          <span className="text-sm font-semibold text-heading truncate">
                            {ch.title || `第 ${ch.chapter_index} 章`}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {ch.heuristic_pct != null && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-bold ${
                                ch.heuristic_pct >= 80
                                  ? "bg-[#eef4ea] text-[#3a552a]"
                                  : "bg-[#fbf3e6] text-[#8a5111]"
                              }`}
                            >
                              {ch.heuristic_pct.toFixed(0)}分
                            </span>
                          )}
                          <span className="text-[11px] text-text-dim font-mono">
                            {ch.word_count.toLocaleString()}字
                          </span>
                        </div>
                      </div>

                      <p className="text-xs text-text-secondary line-clamp-2 leading-relaxed">
                        {ch.summary ?? "摘要与记忆索引整理中…"}
                      </p>

                      {ch.flagged && (
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-[#fbf3e6] border border-[#b87422]/35 px-2 py-0.5 text-[10px] font-bold text-[#8a5111]">
                            建议重点抽检
                          </span>
                          {ch.flag_reason && (
                            <span className="text-[11px] text-text-muted truncate max-w-[260px]">
                              {ch.flag_reason}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })
              )}

              {stageKey === "drafting" && remainingChapters > 0 && (
                <div className="px-5 py-4 bg-paper-soft/60 flex items-center gap-3">
                  <span className="h-2.5 w-2.5 rounded-full bg-accent-bright animate-pulse shrink-0" />
                  <div>
                    <p className="text-xs font-semibold text-heading">
                      正在撰写第 {doneCount + 1} 章…
                    </p>
                    <p className="text-[11px] text-text-muted mt-0.5">
                      写手起草 → 一致性审校 → 7 维质检 → 自动归档记忆
                    </p>
                  </div>
                </div>
              )}
            </div>

            {remainingChapters > 1 && (
              <div className="px-5 py-3 border-t border-border-subtle bg-well/55 text-[11px] text-text-muted flex items-center justify-between">
                <span>后续还有 {remainingChapters - (stageKey === "drafting" ? 1 : 0)} 章排队创作</span>
                <span className="font-mono">目标 {targetTotal} 章</span>
              </div>
            )}
          </div>

          {/* Right: Live Warm-Paper Reading Pane */}
          <div className="lg:col-span-7 bg-surface border border-border-subtle rounded-2xl shadow-sm p-6 md:p-8 min-h-[420px]">
            {!selectedChapterMeta ? (
              <div className="h-[360px] flex flex-col items-center justify-center text-center px-6">
                <div className="h-12 w-12 rounded-2xl paper-well border border-border-subtle flex items-center justify-center text-accent font-serif font-bold text-lg mb-3">
                  卷
                </div>
                <h2 className="text-lg font-serif font-semibold text-heading">
                  {isStageActive ? "首批章节正在生成中" : "暂未选择章节"}
                </h2>
                <p className="mt-1.5 text-xs text-text-muted max-w-sm leading-relaxed">
                  无需干等全本写完：只要第 1 章落地，就能在这里边写边读，实时验收文风与剧情推进。
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-subtle pb-4">
                  <div>
                    <div className="text-[11px] font-mono font-bold text-accent uppercase tracking-wider">
                      CHAPTER {String(selectedChapterMeta.chapter_index).padStart(2, "0")}
                    </div>
                    <h2 className="mt-1 text-xl md:text-2xl font-serif font-semibold text-heading">
                      第 {selectedChapterMeta.chapter_index} 章 · {selectedChapterMeta.title}
                    </h2>
                    <p className="mt-1 text-xs text-text-muted">
                      {selectedChapterMeta.word_count.toLocaleString()} 字
                      {selectedChapterMeta.heuristic_pct != null
                        ? ` · 质检 ${selectedChapterMeta.heuristic_pct.toFixed(1)} 分`
                        : ""}
                      {selectedChapterMeta.judge_macro != null
                        ? ` · 宏观 ${selectedChapterMeta.judge_macro.toFixed(1)}/10`
                        : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!prevChapter}
                      onClick={() => prevChapter && setSelectedChapterId(prevChapter.id)}
                      className="rounded-full border border-border-subtle bg-paper-soft px-3 py-1.5 text-xs font-semibold text-text-secondary hover:text-heading disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                    >
                      上一章
                    </button>
                    <button
                      type="button"
                      disabled={!nextChapter}
                      onClick={() => nextChapter && setSelectedChapterId(nextChapter.id)}
                      className="rounded-full border border-border-subtle bg-paper-soft px-3 py-1.5 text-xs font-semibold text-text-secondary hover:text-heading disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                    >
                      下一章
                    </button>
                    <Link
                      href={`/editor/${novelId}?chapter=${selectedChapterMeta.chapter_index}`}
                      className="rounded-full border border-border-strong/75 bg-surface px-3.5 py-1.5 text-xs font-semibold text-heading hover:border-accent-bright transition"
                    >
                      在编辑器中精修
                    </Link>
                  </div>
                </div>

                {selectedChapterMeta.flagged && (
                  <div className="rounded-xl border border-[#b87422]/40 bg-[#fbf3e6] px-4 py-3.5 text-xs text-[#7c490f] space-y-3">
                    <p className="leading-relaxed">
                      <span className="font-bold">抽检提示：</span>
                      {selectedChapterMeta.flag_reason ?? "本章部分指标偏低，Loop 已保留最佳草稿并继续写下一章。"}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={
                          isStageActive
                          || reworkSubmitting
                          || Boolean(activeReworkJob)
                          || dismissingChapter !== null
                        }
                        onClick={() =>
                          void handleReworkSubmit(
                            buildFlagReworkInstruction(selectedChapterMeta.flag_reason),
                          )
                        }
                        className="rounded-full bg-accent px-3.5 py-1.5 text-[11px] font-semibold text-surface hover:opacity-90 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        {activeReworkJob?.chapterIndex === selectedChapterMeta.chapter_index
                          ? `正在按意见精修第 ${selectedChapterMeta.chapter_index} 章…`
                          : "一键按抽检意见精修本章"}
                      </button>
                      <button
                        type="button"
                        disabled={
                          isStageActive
                          || Boolean(activeReworkJob)
                          || dismissingChapter === selectedChapterMeta.chapter_index
                        }
                        onClick={() => void handleDismissFlag(selectedChapterMeta.chapter_index)}
                        className="rounded-full border border-[#b87422]/45 bg-surface px-3.5 py-1.5 text-[11px] font-semibold text-[#7c490f] hover:bg-paper-soft transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        {dismissingChapter === selectedChapterMeta.chapter_index
                          ? "处理中…"
                          : "忽略提示 / 标为已验收"}
                      </button>
                    </div>
                  </div>
                )}

                {chapterLoading ? (
                  <div className="py-16 text-center text-xs text-text-muted">正在展开章节正文…</div>
                ) : chapterError ? (
                  <div className="rounded-xl border border-[#b45348]/40 bg-[#fdf3f2] px-4 py-3 text-xs text-[#8d332a]">
                    {chapterError}
                  </div>
                ) : chapterDetail && chapterDetail.content.trim() ? (
                  <article className="space-y-4 font-serif text-[15.5px] leading-[1.95] text-text-primary max-h-[540px] overflow-y-auto custom-scrollbar pr-2">
                    {chapterDetail.content
                      .split(/\n+/)
                      .map((p) => p.trim())
                      .filter(Boolean)
                      .map((paragraph, idx) => (
                        <p key={`${selectedChapterMeta.id}-${idx}`} className="indent-[2em]">
                          {paragraph}
                        </p>
                      ))}
                  </article>
                ) : (
                  <div className="py-12 text-center text-xs text-text-muted">本章暂无正文内容。</div>
                )}

                {/* One-Sentence Chapter Rework Panel */}
                <div className="pt-5 border-t border-border-subtle space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="ledger-rework-instruction" className="text-sm font-serif font-semibold text-heading">
                      一句话返工本章
                    </label>
                    <span className="text-[11px] text-text-muted">
                      AI 自动重写整章 · 同步更新长期记忆与摘要 · 保留旧版本快照
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {REWORK_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={isStageActive || Boolean(activeReworkJob)}
                        onClick={() => {
                          setReworkInstruction(preset);
                          setReworkBanner(null);
                        }}
                        className="rounded-full border border-border-subtle bg-paper-soft px-3 py-1 text-[11px] text-text-secondary hover:border-accent-bright hover:text-accent transition cursor-pointer disabled:opacity-45"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end">
                    <textarea
                      id="ledger-rework-instruction"
                      rows={2}
                      maxLength={1000}
                      disabled={isStageActive || Boolean(activeReworkJob)}
                      value={reworkInstruction}
                      onChange={(event) => {
                        setReworkInstruction(event.target.value);
                        if (reworkBanner?.tone === "error") setReworkBanner(null);
                      }}
                      onKeyDown={(event) => {
                        if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && !reworkSubmitting && !isStageActive && !activeReworkJob) {
                          event.preventDefault();
                          void handleReworkSubmit();
                        }
                      }}
                      placeholder={
                        isStageActive
                          ? "全自动创作进行中，待当前阶段完成或暂停后可提交单章返工…"
                          : `告诉 AI 第 ${selectedChapterMeta.chapter_index} 章哪里要改（例如：让沈言当场震碎木牌反制执事，把节奏改紧凑）`
                      }
                      className="flex-1 rounded-xl border border-border-strong/75 bg-paper-soft px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-dim/75 focus:outline-none focus:ring-2 focus:ring-accent-bright/40 disabled:opacity-55"
                    />

                    <button
                      type="button"
                      disabled={isStageActive || reworkSubmitting || Boolean(activeReworkJob)}
                      onClick={() => void handleReworkSubmit()}
                      className="btn-primary px-5 py-2.5 text-xs shrink-0 cursor-pointer disabled:cursor-not-allowed"
                    >
                      {activeReworkJob
                        ? `正在重修第 ${activeReworkJob.chapterIndex} 章…`
                        : reworkSubmitting
                          ? "提交中…"
                          : "让 AI 重修本章"}
                    </button>
                  </div>

                  {reworkBanner && (
                    <div
                      role={reworkBanner.tone === "error" ? "alert" : "status"}
                      className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                        reworkBanner.tone === "success"
                          ? "border-[#597a45]/35 bg-[#f2f7ee] text-[#2f4922]"
                          : reworkBanner.tone === "error"
                            ? "border-[#b45348]/40 bg-[#fdf3f2] text-[#8d332a]"
                            : "border-accent-bright/40 bg-paper-soft text-accent"
                      }`}
                    >
                      {reworkBanner.text}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Story Memory & Coherence Summary Strip */}
        {data && (data.story_health.plot_threads.total > 0 || data.story_health.foreshadowing.total > 0) && (
          <section
            aria-label="剧情与伏笔连续性摘要"
            className="grid gap-4 md:grid-cols-2"
          >
            <div className="bg-surface border border-border-subtle rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-serif font-semibold text-heading">主支线推进</h2>
                <span className="text-xs font-mono text-text-muted">
                  已闭环 {data.story_health.plot_threads.resolved} / {data.story_health.plot_threads.total}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {data.story_health.plot_threads.unresolved.slice(0, 6).map((thread, index) => (
                  <span
                    key={`${thread.title}-${index}`}
                    className="rounded-full border border-border-subtle bg-paper-soft px-3 py-1 text-xs text-text-secondary"
                  >
                    {thread.title}
                  </span>
                ))}
                {data.story_health.plot_threads.unresolved.length === 0 && (
                  <span className="text-xs text-text-muted">当前剧情线均已收束。</span>
                )}
              </div>
            </div>

            <div className="bg-surface border border-border-subtle rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-serif font-semibold text-heading">伏笔账本</h2>
                <span className="text-xs font-mono text-text-muted">
                  已回收 {data.story_health.foreshadowing.resolved} / {data.story_health.foreshadowing.total}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {data.story_health.foreshadowing.unresolved.slice(0, 6).map((clue, index) => (
                  <span
                    key={`${clue.clue}-${index}`}
                    className="rounded-full border border-border-subtle bg-paper-soft px-3 py-1 text-xs text-text-secondary"
                  >
                    {clue.clue}
                  </span>
                ))}
                {data.story_health.foreshadowing.unresolved.length === 0 && (
                  <span className="text-xs text-text-muted">暂无悬置伏笔。</span>
                )}
              </div>
            </div>
          </section>
        )}
        {/* Secondary Pro-Studio Entry Strip */}
        <section aria-label="深入编辑与故事档案入口" className="bg-paper-soft border border-border-subtle rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-serif font-semibold text-heading">深入编辑与故事档案</h2>
            <p className="text-xs text-text-muted mt-0.5">
              需要精调底层设定、角色关系网、记忆块或分段润色时，可随时进入专业工具箱。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {[
              { label: "专业编辑器", href: `/editor/${novelId}` },
              { label: "角色图谱", href: `/novels/${novelId}/characters` },
              { label: "角色关系", href: `/novels/${novelId}/relationships` },
              { label: "世界规则", href: `/novels/${novelId}/world` },
              { label: "叙事大纲", href: `/novels/${novelId}/outline` },
              { label: "记忆库", href: `/novels/${novelId}/memories` },
              { label: "故事总览", href: `/novels/${novelId}` },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-xs font-medium text-text-secondary hover:text-heading hover:border-border-strong transition"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </section>
    </div>
  );
}
