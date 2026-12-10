"use client";

import Link from "next/link";
import { useState, useCallback } from "react";

import type { BibleDraft, Volume } from "@/lib/validation/schemas";
import { getVolumes } from "@/lib/validation/schemas";

import { NovelSectionHeader } from "./NovelSectionHeader";
import { useBibleEdit } from "./useBibleEdit";
import { SaveBar } from "./SaveBar";

interface OutlineEditorProps {
  novelId: string;
  bible: BibleDraft;
  draftedIndexes: number[];
}

export function OutlineEditor({ novelId, bible: initialBible, draftedIndexes }: OutlineEditorProps) {
  const { bible, setBible, dirty, status, error, save } = useBibleEdit(novelId, initialBible);
  const volumes = getVolumes(bible);
  const draftedSet = new Set(draftedIndexes);

  const [dragVolumeIdx, setDragVolumeIdx] = useState<number | null>(null);
  const [dragFromIdx, setDragFromIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const updateChapter = (
    volumeIdx: number,
    chapterIdx: number,
    patch: Partial<{ title: string; summary: string }>,
  ) => {
    const updatedVolume: Volume = {
      ...volumes[volumeIdx],
      chapters: volumes[volumeIdx].chapters.map((ch, ci) =>
        ci === chapterIdx ? { ...ch, ...patch } : ch,
      ),
    };
    if (volumeIdx === 0) {
      setBible({
        ...bible,
        outline: { ...bible.outline, volume_1: { ...bible.outline.volume_1, ...updatedVolume } },
      });
    } else {
      const extra = [...(bible.outline.volumes ?? [])];
      extra[volumeIdx - 1] = updatedVolume;
      setBible({ ...bible, outline: { ...bible.outline, volumes: extra } });
    }
  };

  const applyReorder = useCallback(
    (volumeIdx: number, fromIdx: number, toIdx: number) => {
      const volume = volumes[volumeIdx];
      const chapters = [...volume.chapters];
      const [moved] = chapters.splice(fromIdx, 1);
      chapters.splice(toIdx, 0, moved);
      const reindexed = chapters.map((ch, i) => ({ ...ch, index: i + 1 }));

      const updatedVolume: Volume = { ...volume, chapters: reindexed };
      if (volumeIdx === 0) {
        setBible({
          ...bible,
          outline: { ...bible.outline, volume_1: { ...bible.outline.volume_1, ...updatedVolume } },
        });
      } else {
        const extra = [...(bible.outline.volumes ?? [])];
        extra[volumeIdx - 1] = updatedVolume;
        setBible({ ...bible, outline: { ...bible.outline, volumes: extra } });
      }
    },
    [volumes, bible, setBible],
  );

  const handleDragStart = (volumeIdx: number, chapterIdx: number) => {
    setDragVolumeIdx(volumeIdx);
    setDragFromIdx(chapterIdx);
  };

  const handleDragOver = (e: React.DragEvent, chapterIdx: number) => {
    e.preventDefault();
    setDragOverIdx(chapterIdx);
  };

  const handleDrop = (volumeIdx: number, toIdx: number) => {
    if (dragVolumeIdx !== null && dragFromIdx !== null && dragVolumeIdx === volumeIdx && dragFromIdx !== toIdx) {
      applyReorder(volumeIdx, dragFromIdx, toIdx);
    }
    setDragVolumeIdx(null);
    setDragFromIdx(null);
    setDragOverIdx(null);
  };

  const handleDragEnd = () => {
    setDragVolumeIdx(null);
    setDragFromIdx(null);
    setDragOverIdx(null);
  };

  return (
    <div>
      <NovelSectionHeader
        title="叙事大纲"
        description="拖拽章卡可调整章节顺序，编辑标题与剧情摘要后保存即可生效。"
      />

      <div className="space-y-10">
        {volumes.map((volume, vi) => (
          <section key={vi}>
              <header className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-3.5 border-b border-border-subtle">
                <div className="flex items-baseline gap-3">
                  <h2 className="text-xl font-serif font-semibold text-heading">
                    {volumes.length > 1 ? `第 ${vi + 1} 卷 · ${volume.name}` : `全书大纲 · ${volume.name}`}
                  </h2>
                  <span className="text-xs font-semibold text-text-dim tabular-nums">
                    共 {volume.chapters.length} 章
                  </span>
                </div>
                {volume.theme && (
                  <span className="text-xs px-3 py-1 bg-[#f8ecda] text-[#8e5614] rounded-full border border-[#d9b88c] font-semibold">
                    主题：{volume.theme}
                  </span>
                )}
              </header>

              <div className="grid gap-4">
                {volume.chapters.map((chapter, ci) => {
                  const isDrafted = draftedSet.has(chapter.index);
                  const isDragging = dragVolumeIdx === vi && dragFromIdx === ci;
                  const isOver = dragVolumeIdx === vi && dragOverIdx === ci && dragFromIdx !== ci;
                  const len = chapter.summary.length;
                  const summaryOutOfBounds = len < 20 || len > 120;

                  return (
                    <div
                      key={chapter.index}
                      draggable
                      onDragStart={() => handleDragStart(vi, ci)}
                      onDragOver={(e) => handleDragOver(e, ci)}
                      onDrop={() => handleDrop(vi, ci)}
                      onDragEnd={handleDragEnd}
                      className={`bg-surface border rounded-2xl grid gap-5 md:grid-cols-[24px_92px_1fr_132px] md:items-start p-5 md:p-6 shadow-sm hover:shadow-md transition-all group cursor-grab active:cursor-grabbing ${
                        isDragging
                          ? "opacity-40 scale-[0.98] border-border-subtle"
                          : isOver
                            ? "border-accent-bright ring-2 ring-accent-bright/25 shadow-lg"
                            : "border-border-subtle hover:border-border-strong"
                      }`}
                    >
                      <div className="hidden md:flex items-center pt-1.5 text-text-dim/55 group-hover:text-accent transition-colors" title="拖拽调整顺序">
                        <svg aria-hidden="true" className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                          <path d="M7 2a2 2 0 10.001 4.001A2 2 0 007 2zm0 6a2 2 0 10.001 4.001A2 2 0 007 8zm0 6a2 2 0 10.001 4.001A2 2 0 007 14zm6-8a2 2 0 10.001-4.001A2 2 0 0013 6zm0 2a2 2 0 10.001 4.001A2 2 0 0013 8zm0 6a2 2 0 10.001 4.001A2 2 0 0013 14z" />
                        </svg>
                      </div>

                      <div className="pt-0.5">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-paper-soft border border-border-subtle text-xs font-semibold text-heading tabular-nums">
                          第 {String(chapter.index).padStart(2, "0")} 章
                        </span>
                      </div>

                      <div className="space-y-3 min-w-0">
                        <input
                          value={chapter.title}
                          onChange={(e) => updateChapter(vi, ci, { title: e.target.value })}
                          placeholder="未命名章节"
                          className="w-full text-lg font-serif font-semibold text-heading bg-transparent border-b border-transparent hover:border-border-subtle focus:border-accent-bright focus:outline-none pb-0.5 transition-colors placeholder:text-text-dim/45"
                        />
                        <div className="relative">
                          <textarea
                            value={chapter.summary}
                            onChange={(e) => updateChapter(vi, ci, { summary: e.target.value })}
                            rows={3}
                            placeholder="描述本章核心冲突、事件推进与末尾钩子（20–120 字）…"
                            className={`w-full rounded-xl border px-4 py-3 pb-7 text-sm text-text-secondary bg-paper-soft leading-relaxed focus:bg-surface focus:outline-none focus:ring-2 transition resize-none ${
                              summaryOutOfBounds
                                ? "border-[#d9b88c] focus:border-accent-bright focus:ring-accent-bright/15"
                                : "border-border-subtle focus:border-accent-bright/65 focus:ring-accent-bright/15"
                            }`}
                          />
                          <span
                            className={`absolute bottom-2 right-3 text-[11px] font-semibold tabular-nums ${
                              summaryOutOfBounds ? "text-accent" : "text-text-dim"
                            }`}
                          >
                            {len} / 120 字
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-row md:flex-col items-center md:items-end justify-between md:justify-start gap-3">
                        {isDrafted ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#ebf2e6] text-[#3d5f47] border border-[#bdd1b2] rounded-full text-[11px] font-semibold">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#597a45]" />
                            已同步正文
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-secondary text-text-muted border border-border-subtle rounded-full text-[11px] font-semibold">
                            <span className="h-1.5 w-1.5 rounded-full bg-text-dim/50" />
                            待起草
                          </span>
                        )}
                        <Link
                          href={`/editor/${novelId}?chapter=${chapter.index}`}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline group/link"
                        >
                          {isDrafted ? "进入编辑" : "开始起草"}
                          <svg aria-hidden="true" className="w-3.5 h-3.5 group-hover/link:translate-x-0.5 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                          </svg>
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
      </div>

      <SaveBar dirty={dirty} status={status} error={error} onSave={save} />
    </div>
  );
}
