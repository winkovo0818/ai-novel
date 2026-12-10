import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/auth";
import { MarketingFooter, MarketingHeader } from "@/components/marketing/MarketingChrome";
import {
  FloatingSectionDock,
  StitchedSignalsDiagram,
  WeftLoomDiagram,
  WorkspacePreviewWell,
  type DockSection,
} from "@/components/marketing/MarketingShowcase";

export const metadata: Metadata = {
  title: "产品架构 — Inkweft",
  description: "了解 Inkweft 如何用版本化故事记忆、动态混合检索与双门审稿支撑长篇小说创作。",
};

const overviewPillars = [
  { index: "1", title: "时态记忆引擎", body: "StoryMemoryRecord 记录每次变更的有效章号范围，只读取已发生事实。" },
  { index: "2", title: "动态混合检索", body: "基于伏笔逾期与前章结尾自动构造查询，pgvector + pg_trgm 双路融合。" },
  { index: "3", title: "可审计质量门禁", body: "7 维规则与宏观 LLM Judge 快照共存，revision 闭环可配置、可追责。" },
] as const;

const loomSteps = [
  { step: "1 · 采集设定", detail: "抽取当前卷规划目标、人物关系与活跃知识边界，写入 GIN 实体索引。" },
  { step: "2 · 混合召回", detail: "向量相似度与词法 trgm 精准命中通过 RRF 融合，避免泛泛场景挤占名额。" },
  { step: "3 · 注入写作", detail: "稳定系统提示词前缀提升 Prompt Cache 命中，分角色路由 writer 与 critic 模型。" },
  { step: "4 · 归档版本", detail: "章节正文、版本记录与瘦身后的兼容快照同事务落库，历史事实永不丢失。" },
] as const;

const capabilities = [
  {
    status: "已交付",
    tone: "bg-[#eaf2e9] text-[#3d5f47] border-[#c5dbc2]",
    title: "五步开书与 Bible 设定",
    body: "从一句话灵感展开提问、故事线方案、角色关系与世界观规则，形成结构化可编辑的 World Bible。",
  },
  {
    status: "已交付",
    tone: "bg-[#eaf2e9] text-[#3d5f47] border-[#c5dbc2]",
    title: "三栏流式编辑器与版本回溯",
    body: "左侧章节抽屉、稿纸手稿区与右侧 AI 助手协同工作；支持选区局部改写、实时审核与历史版本 Diff 还原。",
  },
  {
    status: "可配置",
    tone: "bg-[#f7ecda] text-[#8a5414] border-[#e3c89d]",
    title: "多书并发与分角色模型路由",
    body: "同一作品严格串行锁防竞态，不同作品共享工作池并发推进；可为 writer / critic / judge / state_updater 独立指定模型。",
  },
  {
    status: "已交付",
    tone: "bg-[#eaf2e9] text-[#3d5f47] border-[#c5dbc2]",
    title: "动态混合 RAG 与时态记忆库",
    body: "按当前章号截断未来内容，单条 SQL 窗口查询按类取回记忆并单独保护强制伏笔目标。",
  },
  {
    status: "已交付",
    tone: "bg-[#eaf2e9] text-[#3d5f47] border-[#c5dbc2]",
    title: "保正文单章状态恢复",
    body: "当正文已通过质量门禁但 StateDiff 超限或校验暂停时，正文保留不回滚，支持一键单章重跑状态同步。",
  },
  {
    status: "可配置",
    tone: "bg-[#f7ecda] text-[#8a5414] border-[#e3c89d]",
    title: "多格式导出与告警 Webhook",
    body: "支持按章导出 MD / TXT / DOCX / EPUB（含设定附录），阻塞或超预算时可在事务外异步推送至飞书或 Slack。",
  },
] as const;

const productSections: readonly DockSection[] = [
  { id: "overview", label: "产品总览" },
  { id: "workspace", label: "工作台演示" },
  { id: "loom-engine", label: "记忆织机" },
  { id: "quality-gate", label: "双门审稿" },
  { id: "signals", label: "风险信号" },
  { id: "capabilities", label: "核心能力" },
];

export default async function ProductPage() {
  const session = await auth();
  const isAuthenticated = Boolean(session?.user);

  return (
    <div className="min-h-screen bg-background text-foreground mesh-gradient-bg">
      <MarketingHeader activePath="/product" isAuthenticated={isAuthenticated} />

      <main className="relative z-10">
        {/* Hero */}
        <section id="overview" className="px-6 pb-14 pt-14 md:px-10 md:pb-20 md:pt-20">
          <div className="mx-auto max-w-5xl text-center">
            <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-accent">
              INSIDE INKWEFT
            </p>
            <h1 className="mt-5 font-serif text-4xl font-semibold leading-[1.12] tracking-tight text-heading sm:text-6xl">
              先有可核查的故事档案，
              <br />
              <span className="italic text-accent">再谈长篇智能写作。</span>
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-text-secondary md:text-lg">
              长篇小说不是一次性问答。Inkweft 把版本化的剧情事实、向量+词法混合召回和分角色质量门禁串联起来，让百章连载依然连贯可控。
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-3.5 sm:flex-row">
              <Link
                href={isAuthenticated ? "/dashboard" : "/signup"}
                className="btn-primary px-9 py-3 text-base"
              >
                {isAuthenticated ? "进入我的工作台" : "免费开始写作"}
              </Link>
              <a href="#loom-engine" className="btn-secondary px-8 py-3 text-base">
                查看工作原理
              </a>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs">
              <span className="rounded-full border border-border-subtle bg-surface px-3 py-1 text-text-secondary">
                支持自有模型 API
              </span>
              <span className="rounded-full border border-border-subtle bg-surface px-3 py-1 text-text-secondary">
                PostgreSQL + pgvector + pg_trgm
              </span>
              <span className="rounded-full border border-border-subtle bg-surface px-3 py-1 text-text-secondary">
                支持 Shadow / Enforce 双模式门禁
              </span>
            </div>
          </div>

          <div className="mx-auto mt-14 grid max-w-6xl grid-cols-1 divide-y divide-border-subtle overflow-hidden rounded-[1.25rem] border border-border-subtle bg-surface shadow-sm md:grid-cols-3 md:divide-x md:divide-y-0">
            {overviewPillars.map((pillar) => (
              <div key={pillar.index} className="card-ledger p-6 md:p-7">
                <span className="font-mono text-xs font-bold text-accent">0{pillar.index}</span>
                <h2 className="mt-2 font-serif text-lg font-semibold text-heading">
                  {pillar.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-text-secondary">
                  {pillar.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Interactive Workspace */}
        <section id="workspace" className="px-6 py-10 md:px-10 md:py-16">
          <WorkspacePreviewWell />
        </section>

        {/* Loom Engine */}
        <section id="loom-engine" className="border-t border-border-subtle bg-paper-soft/70 px-6 py-16 md:px-10 md:py-24">
          <div className="mx-auto max-w-6xl">
            <div className="mb-12 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-6">
                <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-accent">
                  EVIDENCE &amp; MEMORY ENGINE
                </p>
                <h2 className="mt-3 font-serif text-3xl font-semibold text-heading md:text-4xl">
                  把零散前情线索，织成写手面前的有序档案
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-text-secondary md:text-base">
                  早期全靠静态设定拼接检索，角色一多就容易漏召回关键伏笔。现在每次检索都会读取当前卷目标、未回收伏笔以及上一章末尾情景，并结合数据库侧词法与向量结果交叉排序。
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-6">
                {loomSteps.map((item) => (
                  <div
                    key={item.step}
                    className="rounded-xl border border-border-subtle bg-surface p-4 shadow-sm"
                  >
                    <p className="font-mono text-xs font-bold text-accent">{item.step}</p>
                    <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
                      {item.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <WeftLoomDiagram />
          </div>
        </section>

        {/* Quality Gate & Judge Snapshot */}
        <section id="quality-gate" className="px-6 py-16 md:px-10 md:py-24">
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-accent">
                DUAL-GATE VERIFICATION
              </p>
              <h2 className="mt-3 font-serif text-3xl font-semibold text-heading md:text-4xl">
                启发式硬门禁把底线，宏观 Judge 盯节奏
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-text-secondary md:text-base">
                仅仅看单章字数与词频，往往拦不住“连续几章都在原地打转”。Inkweft 在规则门禁之外引入可配置的宏观 LLM Judge，对照老化伏笔和近几章走势打分；在{" "}
                <code className="font-mono text-xs text-heading">enforce</code>{" "}
                模式下自动给出修改建议并触发有限轮次修订，同时把连续低分信号反馈给下一轮大纲规划器。
              </p>
              <div className="mt-6 flex flex-wrap gap-2 text-xs">
                <span className="rounded-full border border-[#c5dbc2] bg-[#eaf2e9] px-3 py-1 font-semibold text-[#3d5f47]">
                  JudgeSnapshot 全链路落库
                </span>
                <span className="rounded-full border border-[#e3c89d] bg-[#f7ecda] px-3 py-1 font-semibold text-[#8a5414]">
                  支持 Shadow 异步影子评估
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="card-ledger rounded-[1.25rem] border border-border-strong bg-surface p-6 shadow-premium md:p-7">
                <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                  <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-text-muted">
                    CHAPTER JUDGE SNAPSHOT
                  </span>
                  <span className="rounded-full border border-[#e3c89d] bg-[#f7ecda] px-2.5 py-0.5 text-[11px] font-semibold text-[#8a5414]">
                    Enforce 闭环示例
                  </span>
                </div>
                <div className="mt-4 space-y-3 text-sm">
                  <div className="rounded-xl border border-border-subtle bg-paper-soft p-3.5">
                    <div className="flex items-center justify-between text-xs text-text-muted">
                      <span>首稿宏观评分：4 / 10（低于阈值 5）</span>
                      <span className="font-mono text-[#8d3c30]">触发修订 #1</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
                      诊断：连续两章停留在火房口角，第 2 章埋下的玄铁令线索未得到推进。
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#c5dbc2] bg-[#eaf2e9]/65 p-3.5">
                    <div className="flex items-center justify-between text-xs text-[#3d5f47]">
                      <span className="font-semibold">修订后复评：7 / 10（通过）</span>
                      <span className="font-mono">Gate 89/100</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#3d5f47]">
                      已将半块玄铁令并入祭剑阵夜审矛盾，推进主线并更新记忆状态。
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Cross-Chapter Signals */}
        <section id="signals" className="border-t border-border-subtle bg-secondary/40 px-6 py-16 md:px-10 md:py-24">
          <div className="mx-auto max-w-5xl text-center">
            <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-accent">
              LONG-RANGE SIGNALS
            </p>
            <h2 className="mt-3 font-serif text-3xl font-semibold text-heading md:text-4xl">
              把长篇写作最怕的“隐性失控”，提前变成可见信号
            </h2>
            <p className="mx-auto mt-3 mb-12 max-w-[44rem] text-sm leading-relaxed text-text-secondary md:text-base">
              不把异常掩盖成“好像写完了”，而是将伏笔逾期、知识越界、结构循环与状态同步异常分别拆开处理。
            </p>
          </div>
          <StitchedSignalsDiagram />
        </section>

        {/* Capabilities Grid */}
        <section id="capabilities" className="px-6 py-16 md:px-10 md:py-24">
          <div className="mx-auto max-w-6xl">
            <div className="mb-12 max-w-2xl">
              <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-accent">
                CAPABILITIES MATRIX
              </p>
              <h2 className="mt-3 font-serif text-3xl font-semibold text-heading md:text-4xl">
                从灵感建档到百章运维的完整底座
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {capabilities.map((cap) => (
                <article
                  key={cap.title}
                  className="card flex flex-col justify-between p-6"
                >
                  <div>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cap.tone}`}
                    >
                      {cap.status}
                    </span>
                    <h3 className="mt-4 font-serif text-xl font-semibold text-heading">
                      {cap.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-text-secondary">
                      {cap.body}
                    </p>
                  </div>
                </article>
              ))}
            </div>

            <div className="mt-16 rounded-[1.5rem] border border-border-strong bg-paper-soft p-8 text-center shadow-sm md:p-12">
              <h2 className="font-serif text-3xl font-semibold text-heading">
                准备好把你的世界观落成真实章节了吗？
              </h2>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-text-secondary">
                注册即可进入档案式写作工作台；已有本地数据库或 API 配置也可无缝接入。
              </p>
              <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Link
                  href={isAuthenticated ? "/new" : "/signup"}
                  className="btn-primary px-9 py-3 text-base"
                >
                  {isAuthenticated ? "新建一部作品" : "免费注册体验"}
                </Link>
                <Link href="/dashboard" className="btn-secondary px-8 py-3 text-base">
                  打开工作台
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <MarketingFooter />
      <FloatingSectionDock
        sections={productSections}
        ctaHref={isAuthenticated ? "/dashboard" : "/signup"}
        ctaLabel={isAuthenticated ? "进入工作台" : "开始写作"}
      />
    </div>
  );
}
