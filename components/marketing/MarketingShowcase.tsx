"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type PreviewTab = "workspace" | "audit";

export function WorkspacePreviewWell() {
  const [tab, setTab] = useState<PreviewTab>("workspace");

  return (
    <div className="mx-auto max-w-6xl">
      <div className="paper-well p-3 md:p-5">
        <div className="overflow-hidden rounded-[1rem] border border-border-strong/75 bg-paper-soft shadow-premium">
          {/* Mock Window Chrome */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle bg-paper-soft px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="paper-seal flex h-6 w-6 items-center justify-center rounded-[7px] font-serif text-[10px] font-bold">
                Iw
              </span>
              <span className="text-xs font-semibold text-heading">
                逆魂纪 · 长篇连载工作台
              </span>
              <span className="hidden rounded-full border border-[#e3c89d] bg-[#f6ead4] px-2.5 py-0.5 text-[10px] font-semibold text-[#7f4e16] sm:inline-flex">
                第 18 / 100 章
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#c5dbc2] bg-[#eaf2e9] px-2.5 py-0.5 text-[10px] font-semibold text-[#3d5f47]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#597a45]" />
                7 维门禁 88/100 · 通过
              </span>
              <span className="hidden rounded-full border border-[#e3c89d] bg-[#f7ecda] px-2.5 py-0.5 text-[10px] font-semibold text-[#8a5414] sm:inline-flex">
                宏观审稿 7.5/10
              </span>
            </div>
          </div>

          {tab === "workspace" ? (
            <div className="grid grid-cols-1 lg:grid-cols-12">
              {/* Left Chapter Drawer */}
              <div className="border-b border-border-subtle bg-[#f5ede0]/80 p-4 lg:col-span-3 lg:border-b-0 lg:border-r">
                <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-text-muted">
                  卷二 · 宗门暗涌
                </p>
                <div className="space-y-2">
                  {[
                    { idx: "第 16 章", title: "寒潭试剑", status: "已定稿", done: true },
                    { idx: "第 17 章", title: "石殿旧档", status: "已定稿", done: true },
                    { idx: "第 18 章", title: "祭剑阵前", status: "审校中", done: false },
                    { idx: "第 19 章", title: "断剑识主", status: "待起草", done: false },
                  ].map((ch, i) => (
                    <div
                      key={ch.idx}
                      className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                        i === 2
                          ? "border-accent-bright/45 bg-surface shadow-sm"
                          : "border-transparent bg-surface/45"
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] text-text-muted">
                        <span className="font-mono">{ch.idx}</span>
                        <span
                          className={
                            ch.done
                              ? "font-semibold text-[#3d5f47]"
                              : i === 2
                                ? "font-semibold text-[#8a5414]"
                                : "text-text-dim"
                          }
                        >
                          {ch.status}
                        </span>
                      </div>
                      <p className="mt-1 font-serif text-sm font-semibold text-heading">
                        {ch.title}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Center Manuscript Canvas */}
              <div className="border-b border-border-subtle bg-[#f3eadc]/50 p-4 md:p-6 lg:col-span-5 lg:border-b-0 lg:border-r">
                <div className="writing-canvas p-5 md:p-6">
                  <div className="mb-4 flex items-center justify-between border-b border-border-subtle/80 pb-3">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-widest text-text-muted">
                        CHAPTER 18 · MANUSCRIPT
                      </p>
                      <h3 className="mt-1 font-serif text-xl font-semibold text-heading">
                        第 18 章 祭剑阵前
                      </h3>
                    </div>
                    <span className="rounded-full border border-border-subtle bg-paper-soft px-2.5 py-0.5 text-[11px] font-medium text-text-secondary tabular-nums">
                      2,640 字
                    </span>
                  </div>
                  <div className="space-y-3 font-serif text-sm leading-7 text-text-primary">
                    <p>
                      石阶尽头的风比外门更冷。沈言把那半块玄铁令压进袖口暗袋，指腹刚好擦过边缘那道被刻意磨浅的刻痕——那是两卷前他在火房灰烬里摸到的印记。
                    </p>
                    <p>
                      殿前执事的目光从名录上抬起，却在触及他腕间旧疤时微微顿了一瞬。蒋阶显然还没把后山裂井里的变故上报宗门，这意味着今晚的问询，谁先露怯谁就失了先手。
                    </p>
                  </div>
                </div>
              </div>

              {/* Right Provenance & Gate Inspector */}
              <div className="bg-surface p-4 lg:col-span-4">
                <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-text-muted">
                  本章上下文来源与约束
                </p>
                <div className="space-y-3">
                  <div className="card-ledger rounded-xl border border-border-subtle p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full border border-[#e3c89d] bg-[#f7ecda] px-2 py-0.5 text-[10px] font-semibold text-[#8a5414]">
                        向量 + 词法双路召回
                      </span>
                      <span className="font-mono text-[10px] text-text-muted">第 2 章</span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-text-secondary">
                      火房灰烬中拾得的半块玄铁令背面有“柴”字断纹，沈言未向任何人示出。
                    </p>
                  </div>

                  <div className="card-ledger rounded-xl border border-border-subtle p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full border border-[#e3c3be] bg-[#f5e8e6] px-2 py-0.5 text-[10px] font-semibold text-[#8d3c30]">
                        活跃知识边界
                      </span>
                      <span className="font-mono text-[10px] text-text-muted">第 6 章确立</span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-text-secondary">
                      宗门执事尚不知沈言已进入过裂井底部的剑冢石室。
                    </p>
                  </div>

                  <div className="rounded-xl border border-border-subtle bg-paper-soft p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-heading">Prompt Prefix Cache</span>
                      <span className="font-mono font-semibold text-[#3d5f47]">命中 76%</span>
                    </div>
                    <p className="mt-1 text-[11px] text-text-muted">
                      writer / critic / judge 已按角色分流模型
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 bg-paper-soft p-5 lg:grid-cols-12">
              <div className="rounded-xl border border-border-subtle bg-surface p-5 lg:col-span-6">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-text-muted">
                      双门质量记录
                    </p>
                    <h3 className="mt-1 font-serif text-lg font-semibold text-heading">
                      启发式门禁 + 宏观 LLM Judge
                    </h3>
                  </div>
                  <span className="rounded-full border border-[#c5dbc2] bg-[#eaf2e9] px-3 py-1 text-xs font-semibold text-[#3d5f47]">
                    已通过 · 可落库
                  </span>
                </div>
                <div className="space-y-2.5 text-xs">
                  {[
                    { label: "连续性与前文承接", score: 91 },
                    { label: "因果逻辑与人物动机", score: 87 },
                    { label: "世界观与活跃约束一致性", score: 94 },
                    { label: "去 AI 腔与可读性", score: 85 },
                  ].map((metric) => (
                    <div key={metric.label} className="space-y-1">
                      <div className="flex justify-between text-text-secondary">
                        <span>{metric.label}</span>
                        <span className="font-mono font-semibold text-heading tabular-nums">
                          {metric.score} / 100
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#e6dccd]">
                        <div
                          className="h-full rounded-full bg-[#b87422]"
                          style={{ width: `${metric.score}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-border-subtle bg-surface p-5 lg:col-span-6">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-text-muted">
                      StoryMemoryRecord 状态溯源
                    </p>
                    <h3 className="mt-1 font-serif text-lg font-semibold text-heading">
                      实体变更与单章重试隔离
                    </h3>
                  </div>
                  <span className="font-mono text-[11px] text-text-muted">
                    来源：第 18 章 v2
                  </span>
                </div>
                <div className="space-y-2.5 text-xs">
                  <div className="rounded-lg border border-border-subtle bg-paper-soft p-3">
                    <span className="font-semibold text-heading">伏笔推进 · 玄铁令刻痕</span>
                    <p className="mt-1 text-text-secondary">
                      状态由 <code className="font-mono">planted</code> 更新为{" "}
                      <code className="font-mono">reinforced</code>，并写入 GIN 实体索引{" "}
                      <code className="font-mono">[&quot;沈言&quot;, &quot;玄铁令&quot;]</code>。
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#e3c89d] bg-[#fbf1df] p-3 text-[#7f4e16]">
                    <span className="font-semibold">安全机制：state_diff_review 隔离</span>
                    <p className="mt-1 leading-relaxed">
                      若正文已达标但状态变更超限，正文先行保留，仅触发单章状态同步重试——不浪费一次高质量成稿。
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => setTab("workspace")}
          aria-pressed={tab === "workspace"}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
            tab === "workspace"
              ? "bg-primary text-[#fffdf8] shadow-sm"
              : "border border-border-strong bg-surface text-text-secondary hover:text-heading"
          }`}
        >
          桌面写作台
        </button>
        <button
          type="button"
          onClick={() => setTab("audit")}
          aria-pressed={tab === "audit"}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
            tab === "audit"
              ? "bg-primary text-[#fffdf8] shadow-sm"
              : "border border-border-strong bg-surface text-text-secondary hover:text-heading"
          }`}
        >
          审稿与状态溯源
        </button>
      </div>
    </div>
  );
}

const evidenceCards = [
  { tag: "设定基线", title: "世界观与核心角色 Bible", meta: "角色动机 / 禁忌 / 阵营" },
  { tag: "混合召回", title: "pgvector + pg_trgm 双路检索", meta: "向量语义 + 实体关键词" },
  { tag: "时态记忆", title: "StoryMemoryRecord 版本快照", meta: "严格限定 chapter_index < N" },
  { tag: "未了预期", title: "老化伏笔与本卷 Thread Targets", meta: "逾期伏笔优先注入提醒" },
] as const;

export function WeftLoomDiagram() {
  return (
    <div className="paper-well p-4 md:p-8">
      <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-0">
        {/* Left Inputs */}
        <div className="space-y-3 lg:col-span-5">
          {evidenceCards.map((card) => (
            <div
              key={card.title}
              className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-surface px-4 py-3 shadow-sm"
            >
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-accent">
                  {card.tag}
                </span>
                <p className="mt-0.5 font-serif text-sm font-semibold text-heading">
                  {card.title}
                </p>
                <p className="text-xs text-text-muted">{card.meta}</p>
              </div>
              <span
                aria-hidden="true"
                className="h-3 w-3 shrink-0 rounded-full border-2 border-[#b87422] bg-[#fffdf8]"
              />
            </div>
          ))}
        </div>

        {/* Center Weaving Loom & Seal */}
        <div className="relative flex flex-col items-center justify-center py-2 lg:col-span-2 lg:py-0">
          <svg
            aria-hidden="true"
            viewBox="0 0 180 260"
            className="hidden h-64 w-full text-[#b87422] lg:block"
            fill="none"
          >
            <path d="M0 32 C 55 32, 60 130, 90 130" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.5" />
            <path d="M0 96 C 50 96, 60 130, 90 130" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.5" />
            <path d="M0 164 C 50 164, 60 130, 90 130" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.5" />
            <path d="M0 228 C 55 228, 60 130, 90 130" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.5" />
            <path d="M90 130 C 125 130, 145 130, 180 130" stroke="currentColor" strokeOpacity="0.75" strokeWidth="2" />
          </svg>
          <div className="paper-seal lg:absolute flex h-14 w-14 items-center justify-center rounded-full font-serif text-lg font-bold">
            Iw
          </div>
          <span className="mt-2 text-[11px] font-semibold tracking-wider text-text-muted lg:hidden">
            上下文编织收束
          </span>
        </div>

        {/* Right Woven Chapter Record */}
        <div className="lg:col-span-5">
          <div className="card-ledger rounded-2xl border border-border-strong/80 bg-surface p-6 shadow-premium">
            <div className="flex items-center justify-between gap-2 border-b border-border-subtle pb-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-widest text-text-muted">
                  WOVEN CHAPTER CONTEXT
                </p>
                <h3 className="mt-1 font-serif text-xl font-semibold text-heading">
                  第 18 章 · 祭剑阵前
                </h3>
              </div>
              <span className="rounded-full border border-[#c5dbc2] bg-[#eaf2e9] px-3 py-1 text-[11px] font-semibold text-[#3d5f47]">
                来源可核查
              </span>
            </div>

            <div className="mt-4 space-y-3 text-xs leading-relaxed text-text-secondary">
              <div className="flex items-start gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent-bright" />
                <p>
                  <strong className="text-heading">只读过去事实：</strong>
                  自动屏蔽后续章节，重写旧章也不会被未来事件污染。
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent-bright" />
                <p>
                  <strong className="text-heading">结构化审校与修订：</strong>
                  Critic 事实核查 + 7 维门禁 + 可选宏观 Judge 阻断循环推进。
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent-bright" />
                <p>
                  <strong className="text-heading">同事务版本落库：</strong>
                  章节正文、章节版本历史与 <code className="font-mono text-heading">StoryMemoryRecord</code> 原子提交并兼容瘦身。
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const signalQuadrants = [
  {
    badge: "伏笔逾期提醒",
    tone: "bg-[#f7ecda] text-[#8a5414] border-[#e3c89d]",
    title: "长期悬置线索自动显性化",
    body: "按引入章号计算年龄，超过设定跨度尚未推进的伏笔会优先推给卷规划器与 Judge，不再写到第 50 章彻底遗忘。",
  },
  {
    badge: "人物知识边界",
    tone: "bg-[#f5e8e6] text-[#8d3c30] border-[#e3c3be]",
    title: "GIN 实体索引精准拦截越界",
    body: "人物何时获知秘密、某物件是否损毁都会附带章号边界写入 StoryMemoryRecord，防“全知上帝视角透题”。",
  },
  {
    badge: "宏观结构防循环",
    tone: "bg-[#ebf1f6] text-[#35557a] border-[#c7d7e6]",
    title: "Judge 快照识别节奏雷同",
    body: "当宏观评估低于可配置阈值（如 5/10）且处于 enforce 模式，系统直接注入修订反馈重修，不放行注水章节。",
  },
  {
    badge: "保正文状态恢复",
    tone: "bg-[#eaf2e9] text-[#3d5f47] border-[#c5dbc2]",
    title: "正文与状态同步失败解耦",
    body: "即使因状态变更超限暂停，已达标的正文草稿也会完整保留，支持一键单章重跑 state-diff 恢复。",
  },
] as const;

export function StitchedSignalsDiagram() {
  return (
    <div className="relative mx-auto max-w-5xl">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
        {signalQuadrants.map((item) => (
          <div
            key={item.badge}
            className="card-ledger relative rounded-[1.25rem] border border-border-subtle bg-surface p-6 shadow-sm"
          >
            <span
              className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-semibold ${item.tone}`}
            >
              {item.badge}
            </span>
            <h3 className="mt-4 font-serif text-xl font-semibold text-heading">
              {item.title}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-text-secondary">
              {item.body}
            </p>
          </div>
        ))}
      </div>

      {/* Central Tactile Stitch Emblem on Desktop */}
      <div
        aria-hidden="true"
        className="pointer-events-none hidden md:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 items-center justify-center"
      >
        <span className="absolute h-[2px] w-16 bg-[#c89252]/65" />
        <span className="absolute h-16 w-[2px] bg-[#c89252]/65" />
        <div className="paper-seal relative flex h-12 w-12 items-center justify-center rounded-full font-serif text-sm font-bold">
          Iw
        </div>
      </div>
    </div>
  );
}

export interface DockSection {
  id: string;
  label: string;
}

export function FloatingSectionDock({
  sections,
  ctaHref,
  ctaLabel,
}: {
  sections: readonly DockSection[];
  ctaHref: string;
  ctaLabel: string;
}) {
  const [activeId, setActiveId] = useState(sections[0]?.id ?? "");
  const [footerVisible, setFooterVisible] = useState(false);

  useEffect(() => {
    if (sections.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible?.target.id) {
          setActiveId(visible.target.id);
        }
      },
      { rootMargin: "-25% 0px -55% 0px", threshold: 0.05 },
    );

    for (const section of sections) {
      const el = document.getElementById(section.id);
      if (el) observer.observe(el);
    }

    const footerEl = document.getElementById("marketing-footer");
    const footerObserver = footerEl
      ? new IntersectionObserver(
          (entries) => {
            setFooterVisible(entries[0]?.isIntersecting ?? false);
          },
          { threshold: 0.05 },
        )
      : null;
    if (footerEl && footerObserver) {
      footerObserver.observe(footerEl);
    }

    return () => {
      observer.disconnect();
      footerObserver?.disconnect();
    };
  }, [sections]);

  const currentLabel = sections.find((s) => s.id === activeId)?.label ?? sections[0]?.label;

  return (
    <div
      className={`fixed bottom-6 right-6 z-40 hidden items-center gap-3 rounded-full border border-border-strong bg-surface/95 py-1.5 pl-4 pr-1.5 shadow-premium backdrop-blur-md transition-all duration-200 lg:flex ${
        footerVisible ? "pointer-events-none translate-y-2 opacity-0" : "opacity-100"
      }`}
      aria-hidden={footerVisible}
    >
      <span className="flex items-center gap-2 text-xs text-text-secondary">
        <span className="h-1.5 w-1.5 rounded-full bg-accent-bright" />
        <span className="text-text-muted">当前：</span>
        <span className="font-semibold text-heading">{currentLabel}</span>
      </span>
      <Link href={ctaHref} tabIndex={footerVisible ? -1 : undefined} className="btn-primary !min-h-8 px-4 py-1.5 text-xs">
        {ctaLabel}
      </Link>
    </div>
  );
}
