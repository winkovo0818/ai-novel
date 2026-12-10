import Link from "next/link";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { MarketingFooter, MarketingHeader } from "@/components/marketing/MarketingChrome";
import {
  FloatingSectionDock,
  WeftLoomDiagram,
  WorkspacePreviewWell,
  type DockSection,
} from "@/components/marketing/MarketingShowcase";

const pillars = [
  {
    index: "1",
    name: "StoryMemory · 长期档案",
    detail: "角色状态、物品线索与知识边界按章号版本化归档，不再越写越丢设定。",
  },
  {
    index: "2",
    name: "Hybrid Retrieval · 记忆织机",
    detail: "结合当前伏笔、前章结尾与 pgvector + pg_trgm 混合检索，把必要前情准确织入本章。",
  },
  {
    index: "3",
    name: "Dual Gate · 双门审校",
    detail: "7 维规则门禁与宏观 LLM Judge 快照联动，识别节奏循环与逻辑断层。",
  },
] as const;

const workflowSteps = [
  { step: "1", label: "灵感立项", body: "一句话确认题材、叙事视角与核心冲突。" },
  { step: "2", label: "立档建纲", body: "生成可编辑的人物小传、世界规则与分卷大纲。" },
  { step: "3", label: "织章审校", body: "每章注入过去事实并过门禁，同步更新版本化状态。" },
  { step: "4", label: "导出成书", body: "随时按章节范围导出 Markdown、TXT、DOCX 与 EPUB。" },
] as const;

const homeSections: readonly DockSection[] = [
  { id: "hero", label: "先立档案，再织正文" },
  { id: "preview", label: "三栏工作台" },
  { id: "manifesto", label: "写作理念" },
  { id: "loom", label: "上下文织机" },
  { id: "workflow", label: "四步流程" },
];

export default async function HomePage() {
  const session = await auth();
  if (session?.user) redirect("/dashboard");

  return (
    <div className="min-h-screen bg-background text-foreground mesh-gradient-bg">
      <MarketingHeader activePath="/" />

      <main className="relative z-10">
        {/* Hero */}
        <section id="hero" className="px-6 pb-16 pt-16 md:px-10 md:pb-24 md:pt-24">
          <div className="mx-auto max-w-5xl text-center">
            <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-accent">
              ARCHIVAL LONG-FORM NOVEL WORKBENCH
            </p>
            <h1 className="mt-5 font-serif text-4xl font-semibold leading-[1.12] tracking-tight text-heading sm:text-6xl lg:text-7xl">
              先立故事档案，
              <br />
              <span className="italic text-accent">再织长篇正文。</span>
            </h1>
            <p className="mx-auto mt-6 max-w-[44rem] text-base leading-relaxed text-text-secondary md:text-lg">
              长篇创作真正的难点不是首章文采，而是写到第四十章时还记得第二章埋下的铜牌、人物何时获知真相，以及这一卷该推进哪条主线。Inkweft 把设定、记忆与审校织成一体。
            </p>

            <div className="mt-9 flex flex-col items-center justify-center gap-3.5 sm:flex-row">
              <Link href="/signup" className="btn-primary px-9 py-3 text-base">
                免费开始创作
              </Link>
              <Link href="/product" className="btn-secondary px-8 py-3 text-base">
                深入了解产品架构
              </Link>
            </div>
            <p className="mt-4 text-xs text-text-muted">
              支持自带模型 API 密钥与本地 PostgreSQL + pgvector 部署 · 全过程数据与成稿可自由导出
            </p>
          </div>

          {/* 3-Pillar Ledger Strip */}
          <div className="mx-auto mt-14 grid max-w-6xl grid-cols-1 divide-y divide-border-subtle overflow-hidden rounded-[1.25rem] border border-border-subtle bg-surface shadow-sm md:grid-cols-3 md:divide-x md:divide-y-0">
            {pillars.map((pillar) => (
              <div key={pillar.index} className="card-ledger p-6 md:p-7">
                <span className="font-mono text-xs font-bold text-accent">0{pillar.index}</span>
                <h2 className="mt-2 font-serif text-lg font-semibold text-heading">
                  {pillar.name}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-text-secondary">
                  {pillar.detail}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Interactive Workspace Showcase */}
        <section id="preview" className="px-6 py-10 md:px-10 md:py-14">
          <WorkspacePreviewWell />
        </section>

        {/* Strategic Dark Charcoal Manifesto Band */}
        <section id="manifesto" className="px-6 py-16 md:px-10 md:py-24">
          <div className="mx-auto max-w-7xl overflow-hidden rounded-[1.75rem] border border-[#c7a25c]/25 bg-slate-band px-6 py-14 text-[#f8f2e8] shadow-premium md:px-14 md:py-20">
            <div className="mx-auto max-w-3xl text-center">
              <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-[#d2aa73]">
                WHY INKWEFT
              </p>
              <h2 className="mt-4 font-serif text-3xl font-semibold leading-tight text-[#f8f2e8] md:text-5xl">
                拒绝千篇一律的 AI 套话，
                <span className="italic text-[#d2aa73]">让每章推进有据可查。</span>
              </h2>
              <p className="mt-5 text-sm leading-relaxed text-[#cfc6b8] md:text-base">
                通用对话窗口没有长程状态概念，聊到二十章就开始忘设定、自相矛盾。Inkweft 把创作拆成可核查的记忆事实、可控的审稿门禁和可随时接管的三栏手稿台。
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-3">
              {[
                {
                  title: "事实先于文采",
                  body: "每条人物状态与伏笔变更都带来源章号，重写旧章不会污染或漏入未来剧透。",
                },
                {
                  title: "AI 味可量化拦截",
                  body: "启发式去套话规则配合宏观 Judge 审稿，识别连续章同质化与无推进描写。",
                },
                {
                  title: "创作者始终掌舵",
                  body: "随时暂停、局部选区改写、版本对比还原或单章重跑状态同步，绝不黑盒锁死。",
                },
              ].map((card) => (
                <div
                  key={card.title}
                  className="rounded-2xl border border-[#c7a25c]/25 bg-white/[0.04] p-6"
                >
                  <h3 className="font-serif text-xl font-semibold text-[#f8f2e8]">
                    {card.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#cfc6b8]">
                    {card.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Thread-Loom Provenance Diagram */}
        <section id="loom" className="px-6 py-14 md:px-10 md:py-20">
          <div className="mx-auto max-w-6xl">
            <div className="mb-10 max-w-2xl">
              <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-accent">
                PROVENANCE WEAVING
              </p>
              <h2 className="mt-3 font-serif text-3xl font-semibold text-heading md:text-4xl">
                前文伏笔与当前冲突，如何在每一章精确汇合
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-text-secondary md:text-base">
                Writer 动笔前，系统自动把世界档案、混合检索召回片段、活跃知识边界与本卷伏笔目标编织进提示词。
              </p>
            </div>
            <WeftLoomDiagram />
          </div>
        </section>

        {/* 4-Step Editorial Sequence */}
        <section id="workflow" className="border-t border-border-subtle bg-secondary/45 px-6 py-16 md:px-10 md:py-24">
          <div className="mx-auto max-w-6xl">
            <div className="mb-12 text-center">
              <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-accent">
                HOW IT FLOWS
              </p>
              <h2 className="mt-3 font-serif text-3xl font-semibold text-heading md:text-4xl">
                四步从一句话构想到整本成稿
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {workflowSteps.map((s) => (
                <div key={s.step} className="card card-ledger p-6">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#e3c89d] bg-[#f7ecda] font-mono text-xs font-bold text-[#8a5414]">
                    0{s.step}
                  </span>
                  <h3 className="mt-4 font-serif text-xl font-semibold text-heading">
                    {s.label}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-text-secondary">
                    {s.body}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-16 rounded-[1.5rem] border border-border-strong bg-surface p-8 text-center shadow-sm md:p-12">
              <h2 className="font-serif text-3xl font-semibold text-heading md:text-4xl">
                开始写完你的第一部长篇
              </h2>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-text-secondary md:text-base">
                从建立一部作品的故事设定档案开始，把繁琐的记忆追踪交给 Inkweft。
              </p>
              <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Link href="/signup" className="btn-primary px-9 py-3 text-base">
                  创建第一部作品
                </Link>
                <Link href="/product" className="btn-secondary px-8 py-3 text-base">
                  浏览完整产品架构
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <MarketingFooter />
      <FloatingSectionDock sections={homeSections} ctaHref="/signup" ctaLabel="开始写作" />
    </div>
  );
}

