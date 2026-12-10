"use client";

import type { BibleDraft } from "@/lib/validation/schemas";

import { NovelSectionHeader } from "./NovelSectionHeader";
import { useBibleEdit } from "./useBibleEdit";
import { SaveBar } from "./SaveBar";

interface WorldEditorProps {
  novelId: string;
  bible: BibleDraft;
}

export function WorldEditor({ novelId, bible: initialBible }: WorldEditorProps) {
  const { bible, setBible, dirty, status, error, save } = useBibleEdit(novelId, initialBible);
  const world = bible.world;

  const updateWorld = (patch: Partial<typeof world>) => {
    setBible({ ...bible, world: { ...world, ...patch } });
  };

  const updateRule = (idx: number, value: string) => {
    updateWorld({ rules: world.rules.map((r, i) => (i === idx ? value : r)) });
  };

  const addRule = () => {
    if (world.rules.length >= 10) return;
    updateWorld({ rules: [...world.rules, ""] });
  };

  const removeRule = (idx: number) => {
    if (world.rules.length <= 2) return;
    updateWorld({ rules: world.rules.filter((_, i) => i !== idx) });
  };

  const updateGeo = (idx: number, value: string) => {
    updateWorld({ geography: world.geography.map((g, i) => (i === idx ? value : g)) });
  };

  const addGeo = () => {
    if (world.geography.length >= 10) return;
    updateWorld({ geography: [...world.geography, ""] });
  };

  const removeGeo = (idx: number) => {
    if (world.geography.length <= 2) return;
    updateWorld({ geography: world.geography.filter((_, i) => i !== idx) });
  };

  const updateFaction = (idx: number, patch: Partial<(typeof world.factions)[number]>) => {
    updateWorld({
      factions: world.factions.map((f, i) => (i === idx ? { ...f, ...patch } : f)),
    });
  };

  const addFaction = () => {
    if (world.factions.length >= 4) return;
    updateWorld({
      factions: [...world.factions, { name: "新势力", alignment: "中立", role: "" }],
    });
  };

  const removeFaction = (idx: number) => {
    if (world.factions.length <= 2) return;
    updateWorld({ factions: world.factions.filter((_, i) => i !== idx) });
  };

  const summaryLen = world.setting_summary.length;
  const summaryOutOfBounds = summaryLen < 40 || summaryLen > 180;

  return (
    <div>
      <NovelSectionHeader
        title="世界观规则"
        description="时空背景、底层法则、势力格局与地标地理。保存后自动注入写作与一致性格栅。"
      />

      <div className="space-y-8">
          {/* Setting summary */}
          <AlmanacSection title="时空背景设定" hint="建议 40–180 字" icon="globe">
            <textarea
              value={world.setting_summary}
              onChange={(e) => updateWorld({ setting_summary: e.target.value })}
              rows={4}
              className="w-full rounded-xl border border-border-subtle bg-paper-soft px-4 py-3.5 text-sm font-medium text-heading leading-relaxed placeholder:text-text-dim/60 focus:bg-surface focus:border-accent-bright/65 focus:ring-2 focus:ring-accent-bright/15 focus:outline-none transition resize-y"
              placeholder="描述故事发生的时间、地点及其核心秩序特征…"
            />
            <div className="mt-3 flex items-center justify-between text-[11px]">
              <span className={summaryOutOfBounds ? "text-[#8d3c30]" : "text-text-dim"}>
                {summaryLen < 40
                  ? `还差 ${40 - summaryLen} 字达到最短 40 字要求`
                  : summaryLen > 180
                    ? `已超出上限 ${summaryLen - 180} 字`
                    : "字数符合规范"}
              </span>
              <span className={`font-semibold tabular-nums ${summaryOutOfBounds ? "text-[#8d3c30]" : "text-text-muted"}`}>
                {summaryLen} / 180 字
              </span>
            </div>
          </AlmanacSection>

          {/* World rules */}
          <AlmanacSection title="底层运行规则" hint={`${world.rules.length} / 10 条`} icon="rules">
            <div className="space-y-3">
              {world.rules.map((rule, i) => {
                const overLimit = rule.length > 40;
                return (
                  <div key={i} className="flex items-center gap-3">
                    <span className="h-7 w-7 rounded-lg bg-secondary/80 border border-border-subtle flex items-center justify-center font-mono text-[11px] font-semibold text-text-secondary shrink-0">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <div className="relative flex-1">
                      <input
                        value={rule}
                        onChange={(e) => updateRule(i, e.target.value)}
                        className={`w-full rounded-xl border px-4 py-2.5 pr-16 text-sm font-medium text-heading bg-paper-soft focus:bg-surface focus:outline-none focus:ring-2 transition ${
                          overLimit
                            ? "border-[#c97767] focus:border-[#b65d4c] focus:ring-[#b65d4c]/15"
                            : "border-border-subtle focus:border-accent-bright/65 focus:ring-accent-bright/15"
                        }`}
                        placeholder="定义一条不可违背的世界法则（不超过 40 字）"
                      />
                      <span
                        className={`absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-semibold tabular-nums ${
                          overLimit ? "text-[#8d3c30]" : "text-text-dim"
                        }`}
                      >
                        {rule.length}/40
                      </span>
                    </div>
                    {world.rules.length > 2 && (
                      <button
                        type="button"
                        onClick={() => removeRule(i)}
                        className="p-2 rounded-lg text-text-dim hover:text-[#8d3c30] hover:bg-[#f9e9e5] transition-colors"
                        aria-label={`移除第 ${i + 1} 条规则`}
                        title="移除规则"
                      >
                        <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    )}
                  </div>
                );
              })}
              {world.rules.length < 10 && (
                <button
                  type="button"
                  onClick={addRule}
                  className="w-full py-3 rounded-xl border border-dashed border-border-strong bg-paper-soft/60 text-xs font-semibold text-text-secondary hover:border-accent-bright hover:text-accent hover:bg-surface transition"
                >
                  + 增添世界法则
                </button>
              )}
            </div>
          </AlmanacSection>

          {/* Factions */}
          <AlmanacSection title="活跃势力图谱" hint={`${world.factions.length} / 4 个势力`} icon="factions">
            <div className="grid gap-5 md:grid-cols-2">
              {world.factions.map((faction, i) => (
                <div
                  key={i}
                  className="rounded-2xl border border-border-subtle bg-paper-soft/70 p-5 space-y-4 transition hover:border-border-strong"
                >
                  <div className="flex items-start justify-between gap-3 pb-3 border-b border-border-subtle">
                    <div className="flex-1 min-w-0">
                      <span className="text-[11px] font-semibold text-text-dim block mb-1">
                        势力 #{i + 1}
                      </span>
                      <input
                        value={faction.name}
                        onChange={(e) => updateFaction(i, { name: e.target.value })}
                        placeholder="例如：玄剑门、天机阁"
                        className="w-full font-serif text-lg font-semibold text-heading bg-transparent border-b border-transparent hover:border-border-strong focus:border-accent-bright focus:outline-none py-0.5"
                      />
                    </div>
                    {world.factions.length > 2 && (
                      <button
                        type="button"
                        onClick={() => removeFaction(i)}
                        className="p-1.5 rounded-lg text-text-dim hover:text-[#8d3c30] hover:bg-[#f9e9e5] transition-colors"
                        aria-label={`删除势力 ${faction.name || i + 1}`}
                        title="删除势力"
                      >
                        <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    )}
                  </div>
                  <div className="space-y-3">
                    <div>
                      <label className="text-[11px] font-semibold text-text-secondary mb-1 block">阵营倾向</label>
                      <input
                        value={faction.alignment}
                        onChange={(e) => updateFaction(i, { alignment: e.target.value })}
                        className="w-full rounded-xl border border-border-subtle bg-surface px-3.5 py-2 text-xs font-semibold text-heading focus:border-accent-bright/65 focus:ring-2 focus:ring-accent-bright/15 focus:outline-none transition"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-text-secondary mb-1 block">叙事作用</label>
                      <textarea
                        value={faction.role}
                        onChange={(e) => updateFaction(i, { role: e.target.value })}
                        rows={3}
                        className="w-full rounded-xl border border-border-subtle bg-surface px-3.5 py-2.5 text-xs text-text-secondary leading-relaxed focus:border-accent-bright/65 focus:ring-2 focus:ring-accent-bright/15 focus:outline-none transition resize-none"
                        placeholder="描述该势力在故事冲突中的角色与利益诉求…"
                      />
                    </div>
                  </div>
                </div>
              ))}
              {world.factions.length < 4 && (
                <button
                  type="button"
                  onClick={addFaction}
                  className="min-h-[210px] rounded-2xl border-2 border-dashed border-border-strong bg-paper-soft/50 flex flex-col items-center justify-center gap-3 text-text-muted hover:border-accent-bright hover:bg-surface hover:text-accent transition group"
                >
                  <div className="h-10 w-10 rounded-full bg-secondary flex items-center justify-center text-text-secondary group-hover:bg-accent group-hover:text-[#fffdf8] transition-colors">
                    <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 4v16m8-8H4" />
                    </svg>
                  </div>
                  <span className="text-xs font-semibold">新增势力节点</span>
                </button>
              )}
            </div>
          </AlmanacSection>

          {/* Geography */}
          <AlmanacSection title="关键地标与地理" hint={`${world.geography.length} / 10 处`} icon="map">
            <div className="grid gap-3 sm:grid-cols-2">
              {world.geography.map((geo, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-[11px] font-mono font-semibold text-text-dim w-6 text-center shrink-0">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <input
                    value={geo}
                    onChange={(e) => updateGeo(i, e.target.value)}
                    className="flex-1 rounded-xl border border-border-subtle bg-paper-soft px-3.5 py-2.5 text-sm font-medium text-heading focus:bg-surface focus:border-accent-bright/65 focus:ring-2 focus:ring-accent-bright/15 focus:outline-none transition"
                    placeholder="重要地点名称或地貌特征"
                  />
                  {world.geography.length > 2 && (
                    <button
                      type="button"
                      onClick={() => removeGeo(i)}
                      className="p-2 rounded-lg text-text-dim hover:text-[#8d3c30] hover:bg-[#f9e9e5] transition-colors"
                      aria-label={`移除地点 ${geo || i + 1}`}
                      title="移除地点"
                    >
                      <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  )}
                </div>
              ))}
              {world.geography.length < 10 && (
                <button
                  type="button"
                  onClick={addGeo}
                  className="py-2.5 rounded-xl border border-dashed border-border-strong bg-paper-soft/60 text-xs font-semibold text-text-secondary hover:border-accent-bright hover:text-accent hover:bg-surface transition"
                >
                  + 添加新地点
                </button>
              )}
            </div>
          </AlmanacSection>
      </div>

      <SaveBar dirty={dirty} status={status} error={error} onSave={save} />
    </div>
  );
}

function AlmanacSection({
  title,
  hint,
  icon,
  children,
}: {
  title: string;
  hint?: string;
  icon: "globe" | "rules" | "factions" | "map";
  children: React.ReactNode;
}) {
  const iconMap: Record<typeof icon, React.ReactNode> = {
    globe: (
      <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
      </svg>
    ),
    rules: (
      <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 002-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
      </svg>
    ),
    factions: (
      <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
      </svg>
    ),
    map: (
      <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
      </svg>
    ),
  };

  return (
    <section className="bg-surface border border-border-subtle rounded-[1.35rem] p-6 md:p-7 shadow-sm">
      <div className="flex items-center justify-between gap-3 mb-5 pb-4 border-b border-border-subtle">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-secondary/80 border border-border-subtle flex items-center justify-center text-accent">
            {iconMap[icon]}
          </div>
          <h2 className="font-serif text-lg font-semibold text-heading">{title}</h2>
        </div>
        {hint && <span className="text-[11px] font-semibold text-text-dim">{hint}</span>}
      </div>
      {children}
    </section>
  );
}
