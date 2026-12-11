"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { BibleDraft } from "@/lib/validation/schemas";
import { applyStateDiff, detectStateDiffConflicts } from "@/lib/validation/stateDiffMerge";
import {
  buildOfflineChapterDraftKey,
  getChapterContentLimitState,
  markChapterEditorDirty,
  normalizeEditorSelection,
  parseOfflineChapterDraft,
  type EditorSelection,
  type OfflineChapterDraft,
} from "@/lib/editor/chapterUtils";
import { EditorSidebar } from "./EditorSidebar";
import { EditorToolbar } from "./EditorToolbar";
import { useChapterEditor } from "./useChapterEditor";
import { StatusTag } from "@/components/ui/StatusTag";
import { StateDiffPanel } from "./StateDiffPanel";
import { CandidatePanel } from "./CandidatePanel";
import { AIPanel } from "./AIPanel";
import { VersionsModal } from "./VersionsModal";
import { ExportMenu } from "./ExportMenu";
import { JobsBadge } from "./JobsBadge";
import { useOnlineStatus } from "@/lib/hooks/useOnlineStatus";

export interface ChapterDraftView {
  id: string;
  chapter_index: number;
  title: string;
  content: string;
  status: string;
  target_words?: number | null;
  /** Optimistic-lock counter, sent back as expected_version on PATCH. */
  version?: number;
  updated_at?: string;
}

interface EditorClientProps {
  novelId: string;
  title: string;
  bible: BibleDraft;
  initialChapters: ChapterDraftView[];
  initialChapterIndex?: number;
}

// M3.4.4 reading font scale. Tailwind classes pre-bundled so the build
// can still tree-shake; storing strings here means the textarea swap is
// just a className flip with no runtime style injection.
type FontScale = "sm" | "md" | "lg";

const FONT_SCALES: Record<FontScale, { textareaClass: string; label: string }> = {
  sm: { textareaClass: "text-lg leading-[2.0]", label: "小" },
  md: { textareaClass: "text-2xl leading-[2.2]", label: "中" },
  lg: { textareaClass: "text-3xl leading-[2.4]", label: "大" },
};

const FONT_STORAGE_KEY = "ai-novel:editor-font-scale";

function readStoredFontScale(): FontScale {
  if (typeof window === "undefined") return "md";
  const v = window.localStorage.getItem(FONT_STORAGE_KEY);
  return v === "sm" || v === "md" || v === "lg" ? v : "md";
}

export function EditorClient({ novelId, title, bible: initialBible, initialChapters, initialChapterIndex }: EditorClientProps) {
  const [bible, setBible] = useState(initialBible);
  const online = useOnlineStatus();
  const editor = useChapterEditor({ novelId, bible, initialChapters, initialChapterIndex, online });
  const [showBible, setShowBible] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [isAICompact, setIsAICompact] = useState(true);
  const [editorSelection, setEditorSelectionState] = useState<EditorSelection | null>(null);
  const [offlineDraft, setOfflineDraft] = useState<OfflineChapterDraft | null>(null);
  // Default to "md" on the server render to avoid hydration mismatch; the
  // effect below pulls the persisted preference on the client.
  const [fontScale, setFontScale] = useState<FontScale>("md");
  const contentLimit = getChapterContentLimitState(editor.content);
  const stateDiffWarnings = useMemo(
    () => (editor.stateDiff ? detectStateDiffConflicts(bible, editor.stateDiff) : []),
    [bible, editor.stateDiff],
  );

  useEffect(() => {
    setFontScale(readStoredFontScale());
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (typeof window.matchMedia !== "function") return;
    setShowBible(window.matchMedia("(min-width: 768px)").matches);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(FONT_STORAGE_KEY, fontScale);
  }, [fontScale]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const key = buildOfflineChapterDraftKey(novelId, editor.selectedIndex);
    const draft = parseOfflineChapterDraft(window.localStorage.getItem(key));
    setOfflineDraft(draft);
  }, [editor.selectedIndex, novelId]);

  const clearOfflineDraft = () => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(buildOfflineChapterDraftKey(novelId, editor.selectedIndex));
    }
    setOfflineDraft(null);
    if (editor.status === "offline") {
      editor.setStatus(editor.hasUnsavedChanges ? "dirty" : "clean");
    }
  };

  const applyOfflineDraft = () => {
    if (!offlineDraft) return;
    editor.setChapterTitle(offlineDraft.title);
    editor.setContent(offlineDraft.content);
    editor.setChapterStatus(offlineDraft.status);
    editor.setStatus("dirty");
    clearOfflineDraft();
  };

  const syncOfflineDraft = async () => {
    if (!offlineDraft) return;
    try {
      await editor.saveOfflineDraft(offlineDraft);
      clearOfflineDraft();
    } catch {
      // The editor status/message already explains the failure.
    }
  };

  const updateEditorSelection = (input: HTMLTextAreaElement | null) => {
    const nextSelection = input
      ? normalizeEditorSelection(input.value, input.selectionStart, input.selectionEnd)
      : null;
    setEditorSelectionState(nextSelection);
    editor.setEditorSelection(nextSelection);
  };

  return (
    <div
      className="editor-workspace relative flex h-screen overflow-hidden"
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
          event.preventDefault();
          if (editor.status !== "saving" && editor.status !== "drafting" && editor.chapterTitle.trim()) {
            void editor.saveChapter();
          }
        }
      }}
    >
      {!online && (
        <div className="fixed top-0 left-0 right-0 z-50 bg-[#8d3c30] text-[#fffdf8] text-center text-[12px] font-bold py-1.5 tracking-wide">
          网络已断开 · 编辑内容仅在本地暂存，恢复连接后将自动同步
        </div>
      )}
      {/* Left: Chapter Tree & Bible Context */}
      <aside 
        data-editor-chapter-aside
        className={`editor-chapter-drawer absolute inset-y-0 left-0 z-30 h-full overflow-hidden border-r border-border-subtle bg-paper-soft shadow-[18px_0_40px_rgba(55,43,30,0.08)] transition-all duration-300 ease-in-out md:relative md:z-auto md:shadow-none ${
          showBible ? "w-[236px] opacity-100 xl:w-[252px]" : "w-0 opacity-0"
        }`}
      >
        <div className="h-full w-[236px] xl:w-[252px]">
          <EditorSidebar
            novelId={novelId}
            title={title}
            bible={bible}
            chapters={editor.chapters}
            selectedIndex={editor.selectedIndex}
            isBusy={editor.status === "drafting" || editor.status === "saving"}
            onSelectChapter={(index) => {
              editor.selectChapter(index);
              updateEditorSelection(null);
            }}
            onBibleUpdate={(updated) => setBible(updated)}
            onCollapse={() => setShowBible(false)}
          />
        </div>
      </aside>

      {/* Middle: Writing Canvas */}
      <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Control Bar */}
        <header className="editor-topbar sticky top-0 z-20 grid min-h-[68px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 backdrop-blur-xl xl:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setShowBible(!showBible)}
              aria-label={showBible ? "收起目录" : "展开目录"}
              aria-expanded={showBible}
              className={`editor-panel-toggle transition duration-200 ${
                showBible ? "is-active" : ""
              }`}
              title={showBible ? "收起目录" : "展开目录"}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
              </svg>
              <span className="hidden text-[12px] font-bold sm:inline">{showBible ? "收起" : "目录"}</span>
            </button>
            <div className="hidden h-5 w-px bg-border-strong/50 sm:block" />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="hidden text-[10px] font-bold tracking-[0.14em] text-text-dim sm:block">写作室</span>
              <h2 className="truncate text-[13px] font-bold leading-tight text-text-primary">{title}</h2>
            </div>
          </div>

          <div className="editor-topbar-actions flex shrink-0 items-center gap-1.5">
            {editor.pendingStateDiff && (
              <button
                onClick={editor.openPendingStateDiff}
                aria-label={`第 ${editor.pendingStateDiffChapterIndex} 章设定冲突，点击查看`}
                className="relative p-2 rounded-xl text-accent bg-accent/10 border border-accent/25 hover:bg-accent/15 transition-colors shadow-sm"
                title={`第 ${editor.pendingStateDiffChapterIndex} 章设定冲突 · 点击查看`}
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-accent-bright border-2 border-surface animate-bounce" />
              </button>
            )}

            {editor.autoStateDiffError && (
              <button
                onClick={() => {
                  editor.dismissAutoStateDiffError();
                  editor.generateStateDiff();
                }}
                aria-label={`第 ${editor.autoStateDiffError.chapterIndex} 章状态分析自动生成失败，点击重试`}
                className="relative p-2 rounded-xl text-[#8d3c30] bg-[#f9efec] border border-[#b65d4c]/30 hover:bg-[#f4e4df] transition-colors shadow-sm"
                title={`第 ${editor.autoStateDiffError.chapterIndex} 章状态分析自动生成失败 · ${editor.autoStateDiffError.message} · 点击重试`}
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M5 19h14a2 2 0 001.84-2.75L13.74 4a2 2 0 00-3.48 0L3.16 16.25A2 2 0 005 19z" />
                </svg>
                <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-[#b65d4c] border-2 border-surface" />
              </button>
            )}

            {editor.criticFailure && (
              <button
                onClick={() => void editor.retryLastCritic()}
                disabled={editor.criticRetrying}
                className="relative p-2 rounded-xl text-accent bg-accent/10 border border-accent/25 hover:bg-accent/15 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-wait"
                title={`第 ${editor.criticFailure.chapterIndex} 章 AI 审校未完成 · ${editor.criticFailure.message}${editor.criticRetrying ? " · 重试中…" : " · 点击重试"}`}
                aria-label="AI 审校未完成 · 点击重试"
              >
                <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-accent-bright border-2 border-surface" />
              </button>
            )}

            {(editor.status !== "clean" || editor.chapterStatus === "done") && (
              <StatusTag
                type={
                  editor.status === "clean" && editor.chapterStatus === "done"
                    ? "done"
                    : editor.status
                }
              />
            )}
            
            <div className="mx-1 hidden h-4 w-px bg-border-strong/50 lg:block" />
            
            <JobsBadge novelId={novelId} />

            <Link
              href={`/novels/${novelId}/memories`}
              className="editor-icon-button"
              title="打开记忆库"
              aria-label="打开记忆库"
            >
              <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6c0-1.657 3.582-3 8-3s8 1.343 8 3-3.582 3-8 3-8-1.343-8-3zm0 0v6c0 1.657 3.582 3 8 3s8-1.343 8-3V6m-16 6v6c0 1.657 3.582 3 8 3s8-1.343 8-3v-6" />
              </svg>
            </Link>

            {/* M3.4.4 reading font scale — small / medium / large. Persisted to
                localStorage so long sessions keep the user's preference across
                refreshes; defaults to medium. */}
            <div
              className="hidden items-center rounded-full border border-border-subtle bg-paper-soft p-0.5 shadow-sm sm:flex"
              role="group"
              aria-label="正文字号"
            >
              {(Object.keys(FONT_SCALES) as FontScale[]).map((key) => (
                <button
                  key={key}
                  onClick={() => setFontScale(key)}
                  aria-pressed={fontScale === key}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    fontScale === key
                      ? "bg-surface text-heading border border-border-subtle/80 shadow-sm"
                      : "text-text-dim hover:text-text-primary"
                  }`}
                  title={`正文字号：${FONT_SCALES[key].label}`}
                >
                  {FONT_SCALES[key].label}
                </button>
              ))}
            </div>

            <ExportMenu novelId={novelId} />
            
            <button
              onClick={() => setShowAI(!showAI)}
              aria-label={showAI ? "收起写作助手" : "展开写作助手"}
              aria-expanded={showAI}
              className={`editor-icon-button transition duration-200 ${
                showAI ? "is-ink" : ""
              }`}
              title="写作助手"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </button>

            {showAI && (
              <button
                onClick={() => setIsAICompact(!isAICompact)}
                className={`editor-icon-button transition-all ${isAICompact ? "rotate-180 is-active" : ""}`}
                title={isAICompact ? "展开面板" : "收起面板"}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
                </svg>
              </button>
            )}
          </div>
        </header>

        {/* Editor Area with Paper Look */}
        <div className="custom-scrollbar editor-scroll-stage flex flex-1 flex-col items-center overflow-y-auto px-4 py-6 md:px-7 md:py-8 xl:px-9">
          <div className="writing-canvas w-full max-w-[1080px] p-6 md:p-8 xl:p-10">
            <EditorToolbar
              novelId={novelId}
              chapterIndex={editor.selectedIndex}
              summary={editor.selectedOutline?.summary}
              chapterTitle={editor.chapterTitle}
              chapterStatus={editor.chapterStatus}
              isSaved={Boolean(editor.selectedDraft)}
              characterCount={editor.characterCount}
              status={editor.status}
              message={editor.message}
              hasUnsavedChanges={editor.hasUnsavedChanges}
              targetWords={editor.targetWords}
              lastSavedAt={editor.lastSavedAt}
              onTitleChange={(nextTitle) => {
                editor.setChapterTitle(nextTitle);
                editor.setStatus(markChapterEditorDirty(editor.status));
              }}
              onDraftChapter={editor.draftChapter}
              onToggleStatus={() => {
                editor.setChapterStatus((current) => current === "done" ? "draft" : "done");
                editor.setStatus(markChapterEditorDirty(editor.status));
              }}
              onSave={editor.saveChapter}
              onDeleteChapter={editor.deleteChapter}
              onOpenVersions={editor.openVersions}
              onSetTargetWords={editor.setTargetWords}
            />

            {editor.conflictChapter && (
              <div className="mt-8 rounded-2xl border border-accent/30 bg-[#fbf4e6] p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                   <div className="h-10 w-10 rounded-xl bg-accent/15 flex items-center justify-center shrink-0">
                      <svg aria-hidden="true" className="w-5 h-5 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                      </svg>
                   </div>
                   <div className="min-w-0">
                      <p className="text-[13px] font-bold text-heading">检测到内容版本冲突</p>
                      <p className="text-[12px] text-text-secondary truncate">云端版本较新，继续保存可能会覆盖他人修改。</p>
                   </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={editor.loadLatestChapter}
                    className="px-4 py-1.5 text-[11px] font-bold rounded-lg bg-accent text-[#fffdf8] hover:bg-accent-bright transition-colors shadow-sm"
                  >
                    同步最新
                  </button>
                  <button
                    onClick={editor.dismissConflict}
                    className="px-4 py-1.5 text-[11px] font-bold rounded-lg border border-accent/30 text-accent hover:bg-accent/10 transition-colors"
                  >
                    忽略
                  </button>
                </div>
              </div>
            )}

            {offlineDraft && !editor.conflictChapter && (
              <div className="mt-8 rounded-xl border border-border-strong bg-paper-soft p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[13px] font-bold text-heading">发现本地未同步草稿</p>
                  <p className="text-[12px] text-text-secondary truncate">
                    第 {offlineDraft.chapterIndex} 章 · {offlineDraft.content.length.toLocaleString()} 字 · {new Date(offlineDraft.savedAt).toLocaleString("zh-CN")}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => void syncOfflineDraft()}
                    disabled={!online || editor.status === "saving" || editor.status === "drafting"}
                    className="px-4 py-1.5 text-[11px] font-bold rounded-lg bg-primary text-[#fffdf8] hover:bg-primary-hover transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    同步本地草稿
                  </button>
                  <button
                    onClick={applyOfflineDraft}
                    className="px-4 py-1.5 text-[11px] font-bold rounded-lg border border-border-strong bg-surface text-text-secondary hover:bg-secondary transition-colors"
                  >
                    载入编辑器
                  </button>
                  <button
                    onClick={clearOfflineDraft}
                    className="px-4 py-1.5 text-[11px] font-bold rounded-lg border border-border-strong bg-surface text-text-secondary hover:bg-secondary transition-colors"
                  >
                    丢弃
                  </button>
                </div>
              </div>
            )}

            {editor.resumableDraft && !editor.candidateOpen && (
              <div className="mt-8 rounded-2xl border border-accent/35 bg-paper-soft p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="h-10 w-10 rounded-xl bg-accent/12 flex items-center justify-center shrink-0">
                    <svg aria-hidden="true" className="w-5 h-5 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold text-heading">
                      {editor.resumableDraft.status === "completed"
                        ? "上次起草已完成但未应用"
                        : editor.resumableDraft.status === "failed"
                        ? "上次起草中途失败"
                        : "上次起草中途中断"}
                    </p>
                    <p className="text-[12px] text-text-secondary truncate">
                      已保留 {editor.resumableDraft.buffer.length} 字
                      {editor.resumableDraft.errorMessage
                        ? ` · 原因：${editor.resumableDraft.errorMessage}`
                        : ""}
                      ，可恢复为候选稿继续处理。
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={editor.applyResumableDraft}
                    className="px-4 py-1.5 text-[11px] font-bold rounded-lg bg-accent text-[#fffdf8] hover:bg-accent-bright transition-colors shadow-sm"
                  >
                    恢复候选稿
                  </button>
                  <button
                    onClick={editor.dismissResumableDraft}
                    className="px-4 py-1.5 text-[11px] font-bold rounded-lg border border-border-strong bg-surface text-text-secondary hover:bg-secondary transition-colors"
                  >
                    丢弃
                  </button>
                </div>
              </div>
            )}

            <div className="relative mt-8">
              {/* P1-11: chapter body has an 80K-char schema cap; warn when
                  the user approaches it so the failure isn't a save-time
                  surprise. */}
              {contentLimit.level !== "ok" && contentLimit.message && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`mb-3 rounded-lg border px-3 py-2 text-xs ${
                    contentLimit.level === "at" || contentLimit.level === "over"
                      ? "border-[#b65d4c]/30 bg-[#f9efec] text-[#8d3c30]"
                      : "border-accent/30 bg-[#fbf4e6] text-accent"
                  }`}
                >
                  {contentLimit.message}
                </div>
              )}
              <textarea
                className={`editor-manuscript-textarea w-full min-h-[1000px] resize-none border-none bg-transparent p-0 font-serif ${FONT_SCALES[fontScale].textareaClass} text-text-primary placeholder:text-text-dim/20 focus:outline-none selection:bg-primary/10`}
                placeholder="开始书写故事…"
                spellCheck={false}
                value={editor.content}
                onChange={(event) => {
                  editor.setContent(event.target.value);
                  updateEditorSelection(event.target);
                  editor.setStatus(markChapterEditorDirty(editor.status));
                }}
                onSelect={(event) => {
                  updateEditorSelection(event.target as HTMLTextAreaElement);
                }}
                onClick={(event) => {
                  updateEditorSelection(event.target as HTMLTextAreaElement);
                }}
                onKeyUp={(event) => {
                  updateEditorSelection(event.target as HTMLTextAreaElement);
                }}
              />
            </div>
          </div>
          <div className="h-32 shrink-0" />
        </div>
      </main>

      {/* Right: AI Assistant */}
      <aside
        className={`absolute right-0 top-0 z-40 h-full overflow-hidden border-l border-border-subtle bg-paper-soft shadow-[-18px_0_40px_rgba(55,43,30,0.08)] transition-all duration-300 ease-in-out ${
          showAI ? (isAICompact ? "w-[300px]" : "w-80 lg:w-96") : "w-0 opacity-0"
        }`}
      >
        <div className={`${isAICompact ? "w-[300px]" : "w-80 lg:w-96"} h-full`}>
          <AIPanel
            show={showAI}
            isCompact={isAICompact}
            onClose={() => setShowAI(false)}
            bible={bible}
            novelId={novelId}
            status={editor.status}
            message={editor.message}
            selectedOutline={editor.selectedOutline}
            selectedChapterIndex={editor.selectedIndex}
            chapterTitle={editor.chapterTitle}
            content={editor.content}
            editorSelection={editorSelection}
            onReviseSelection={editor.reviseSelection}
            localRevisionLoading={editor.localRevisionLoading}
            localRevisionError={editor.localRevisionError}
            onReviseWithInstruction={editor.reviseSelectionWithInstruction}
            onDraftWithMemories={editor.draftChapterWithMemories}
            onDraftChapter={editor.draftChapter}
            onRunConsistency={editor.runConsistency}
            consistencyRunning={editor.consistencyRunning}
            consistencyResult={editor.consistencyResult}
            consistencyError={editor.consistencyError}
            onGenerateStateDiff={editor.generateStateDiff}
            stateDiffLoading={editor.stateDiffLoading}
            beats={editor.beats}
            beatsLoading={editor.beatsLoading}
            beatsError={editor.beatsError}
            onGenerateBeats={editor.generateBeatSheet}
            onUpdateBeats={editor.setBeats}
            onClearBeats={editor.clearBeats}
            onDraftWithBeats={editor.draftWithBeats}
          />
        </div>
      </aside>

      {/* Overlays / Modals */}
      <VersionsModal
        open={editor.versionsOpen}
        selectedIndex={editor.selectedIndex}
        versions={editor.versions}
        loading={editor.versionsLoading}
        error={editor.versionsError}
        currentContent={editor.content}
        currentTitle={editor.chapterTitle}
        chapterVersion={editor.chapterVersion}
        chapterId={editor.chapterId}
        onClose={editor.closeVersions}
        onRestored={editor.applyRestoredChapter}
      />

      {editor.stateDiffOpen && (
        <StateDiffPanel
          loading={editor.stateDiffLoading}
          error={editor.stateDiffError}
          diff={editor.stateDiff}
          warnings={stateDiffWarnings}
          onClose={editor.closeStateDiff}
          onAccept={(diff) => {
            const updated = applyStateDiff(bible, diff, editor.selectedIndex);
            fetch(`/api/novels/${novelId}/bible`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ content: updated }),
            })
              .then((res) => res.json())
              .then((json) => {
                if (json.ok) {
                  setBible(updated);
                  editor.closeStateDiff();
                } else {
                  throw new Error(json.error?.message ?? "更新失败");
                }
              })
              .catch((err) => {
                alert(err instanceof Error ? err.message : "更新失败");
              });
          }}
        />
      )}

      {editor.candidateOpen && (
        <CandidatePanel
          content={editor.candidateContent}
          streaming={editor.candidateStreaming}
          criticLoading={editor.candidateCriticLoading}
          revisionLoading={editor.candidateRevisionLoading}
          criticResult={editor.candidateCriticResult}
          criticError={editor.candidateCriticError}
          hasExistingContent={editor.content.trim().length > 0}
          currentContent={editor.content}
          editorSelection={editorSelection}
          retrievalStatus={editor.lastRetrievalStatus}
          retrievalExplanation={editor.lastRetrievalExplanation}
          retrievedMemories={editor.lastRetrievedMemories}
          retrievalError={editor.lastRetrievalError}
          streamError={editor.candidateStreamError}
          streamErrorRetryable={editor.candidateStreamErrorRetryable}
          candidates={editor.candidates}
          onAccept={(mode) => editor.acceptCandidate(mode)}
          onRevise={() => editor.reviseCandidate()}
            onFeedbackRevise={(instruction) => editor.feedbackRevise(instruction)}
          onMemoryFeedback={async (memoryChunkId, rating) => {
            const response = await fetch(`/api/novels/${novelId}/memories/feedback`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                memory_chunk_id: memoryChunkId,
                rating,
              }),
            });
            const json = await response.json();
            if (!json.ok) throw new Error(json.error?.message ?? "记忆反馈保存失败");
          }}
          onRetryDraft={() => editor.draftChapter()}
          onClose={() => editor.acceptCandidate("discard")}
        />
      )}
    </div>
  );
}
