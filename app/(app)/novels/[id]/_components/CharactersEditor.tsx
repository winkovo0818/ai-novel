"use client";

import Link from "next/link";
import { useState } from "react";

import type { BibleDraft, Character, CharacterRole } from "@/lib/validation/schemas";

import { NovelSectionHeader } from "./NovelSectionHeader";
import { useBibleEdit } from "./useBibleEdit";
import { SaveBar } from "./SaveBar";

interface CharactersEditorProps {
  novelId: string;
  bible: BibleDraft;
}

const ROLE_ORDER: CharacterRole[] = ["protagonist", "mentor", "antagonist", "sidekick", "hidden"];

const CHARACTER_ROLE_META: Record<
  CharacterRole,
  {
    label: string;
    seal: string;
    badge: string;
    pillActive: string;
    dot: string;
  }
> = {
  protagonist: {
    label: "主角",
    seal: "bg-[#b87422] text-[#fffdf8] border-[#8e5614]/35",
    badge: "bg-[#f8ecda] text-[#8e5614] border-[#d9b88c]",
    pillActive: "bg-[#b87422] text-[#fffdf8] border-[#9a5f18]",
    dot: "bg-[#b87422]",
  },
  mentor: {
    label: "导师",
    seal: "bg-[#597a45] text-[#fffdf8] border-[#3d5f47]/35",
    badge: "bg-[#ebf2e6] text-[#3d5f47] border-[#bdd1b2]",
    pillActive: "bg-[#597a45] text-[#fffdf8] border-[#3d5f47]",
    dot: "bg-[#597a45]",
  },
  antagonist: {
    label: "反派",
    seal: "bg-[#b65d4c] text-[#fffdf8] border-[#8d3c30]/35",
    badge: "bg-[#f9e9e5] text-[#8d3c30] border-[#e2b8af]",
    pillActive: "bg-[#b65d4c] text-[#fffdf8] border-[#8d3c30]",
    dot: "bg-[#b65d4c]",
  },
  sidekick: {
    label: "伙伴",
    seal: "bg-[#426a96] text-[#fffdf8] border-[#2e4e72]/35",
    badge: "bg-[#e7eef6] text-[#2e4e72] border-[#b7cbe0]",
    pillActive: "bg-[#426a96] text-[#fffdf8] border-[#2e4e72]",
    dot: "bg-[#426a96]",
  },
  hidden: {
    label: "隐线",
    seal: "bg-[#6c6358] text-[#fffdf8] border-[#4b443c]/35",
    badge: "bg-[#efe9df] text-[#5a534a] border-[#d7ccbc]",
    pillActive: "bg-[#6c6358] text-[#fffdf8] border-[#4b443c]",
    dot: "bg-[#6c6358]",
  },
};

export function CharactersEditor({ novelId, bible: initialBible }: CharactersEditorProps) {
  const { bible, setBible, dirty, status, error, save } = useBibleEdit(novelId, initialBible);
  const [activeIdx, setActiveIdx] = useState(0);
  const characters = bible.characters;
  const active = characters[activeIdx];
  const activeRole = active ? CHARACTER_ROLE_META[active.role] : null;

  const updateChar = (idx: number, patch: Partial<Character>) => {
    setBible({
      ...bible,
      characters: characters.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    });
  };

  return (
    <div>
      <NovelSectionHeader
        title="角色图谱"
        description={`共 ${characters.length} 位核心角色。修改后的设定会实时同步至 AI 起草、审校与记忆引擎。`}
        actions={
          <Link href={`/novels/${novelId}/relationships`} className="btn-secondary gap-2 px-5">
            <svg aria-hidden="true" className="w-4 h-4 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            查看关系网
          </Link>
        }
      />

      <div className="grid gap-7 md:grid-cols-[276px_1fr] items-start">
        {/* Left: archival cast roster */}
        <aside className="bg-surface border border-border-subtle rounded-[1.35rem] p-3.5 shadow-sm md:sticky md:top-32">
            <div className="flex items-center justify-between px-2.5 pb-2.5 mb-2 border-b border-border-subtle">
              <span className="text-[11px] font-semibold tracking-[0.14em] text-text-muted">角色名录</span>
              <span className="text-[11px] font-semibold text-text-dim tabular-nums">{characters.length} 人</span>
            </div>

            <ul className="space-y-1.5">
              {characters.map((char, idx) => {
                const roleMeta = CHARACTER_ROLE_META[char.role];
                const isSelected = activeIdx === idx;
                const glyph = (char.name.trim()[0] ?? "角").toUpperCase();
                return (
                  <li key={idx}>
                    <button
                      type="button"
                      onClick={() => setActiveIdx(idx)}
                      aria-current={isSelected ? "true" : undefined}
                      className={`relative w-full text-left px-3 py-2.5 rounded-xl border transition-all duration-200 flex items-center gap-3 ${
                        isSelected
                          ? "bg-paper-soft border-accent-bright/45 shadow-sm"
                          : "bg-transparent border-transparent hover:bg-secondary/55 hover:border-border-subtle"
                      }`}
                    >
                      {isSelected && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-accent-bright"
                        />
                      )}
                      <span
                        className={`h-9 w-9 rounded-full border flex items-center justify-center font-serif font-semibold text-sm shrink-0 shadow-xs ${roleMeta.seal}`}
                      >
                        {glyph}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-serif text-[15px] font-semibold text-heading truncate">
                          {char.name || "未命名角色"}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-text-muted">
                          <span className={`inline-block px-1.5 py-0.2 rounded border text-[10px] font-semibold leading-4 ${roleMeta.badge}`}>
                            {roleMeta.label}
                          </span>
                          <span className="tabular-nums text-text-dim">
                            {String(char.age).trim() ? `${char.age} 岁` : "年龄未填"}
                          </span>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>

          {/* Right: character archival dossier */}
          {active && activeRole && (
            <section className="bg-surface border border-border-subtle rounded-[1.5rem] shadow-sm overflow-hidden">
              {/* Dossier header */}
              <div className="bg-paper-soft/90 border-b border-border-subtle px-6 py-6 md:px-8">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
                  <div className="flex items-start gap-4 min-w-0 flex-1">
                    <div
                      className={`h-14 w-14 rounded-2xl border flex items-center justify-center font-serif font-semibold text-2xl shrink-0 shadow-sm ${activeRole.seal}`}
                    >
                      {(active.name.trim()[0] ?? "角").toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <label htmlFor="char-name-input" className="text-[11px] font-semibold tracking-[0.14em] text-text-dim block mb-1">
                        角色姓名 · 档案编号 #{String(activeIdx + 1).padStart(2, "0")}
                      </label>
                      <input
                        id="char-name-input"
                        type="text"
                        value={active.name}
                        onChange={(e) => updateChar(activeIdx, { name: e.target.value })}
                        placeholder="输入角色姓名"
                        className="w-full font-serif text-2xl md:text-3xl font-semibold text-heading bg-transparent border-b border-transparent hover:border-border-strong focus:border-accent-bright focus:outline-none pb-1 transition-colors"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-3 shrink-0">
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="角色定位">
                      {ROLE_ORDER.map((roleKey) => {
                        const meta = CHARACTER_ROLE_META[roleKey];
                        const isRole = active.role === roleKey;
                        return (
                          <button
                            key={roleKey}
                            type="button"
                            onClick={() => updateChar(activeIdx, { role: roleKey })}
                            className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors ${
                              isRole
                                ? meta.pillActive
                                : "bg-surface text-text-secondary border-border-subtle hover:border-border-strong hover:text-heading"
                            }`}
                          >
                            {meta.label}
                          </button>
                        );
                      })}
                    </div>

                    <label className="inline-flex items-center gap-2 text-xs text-text-secondary bg-surface border border-border-subtle rounded-xl px-3 py-1.5">
                      <span className="font-semibold text-text-dim">年龄</span>
                      <input
                        type="text"
                        value={String(active.age ?? "")}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const trimmed = raw.trim();
                          const numeric = /^\d+$/.test(trimmed) ? Number(trimmed) : raw;
                          updateChar(activeIdx, { age: numeric });
                        }}
                        className="w-20 text-right font-semibold text-heading bg-transparent focus:outline-none tabular-nums"
                        placeholder="例如 18"
                      />
                      <span className="text-text-dim text-[11px]">岁</span>
                    </label>
                  </div>
                </div>

                {active.relations.length > 0 && (
                  <div className="mt-5 pt-4 border-t border-border-subtle/80 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold text-text-dim mr-1">关联人物</span>
                    {active.relations.map((rel, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center px-2.5 py-1 rounded-full bg-surface border border-border-subtle text-xs text-text-secondary"
                      >
                        {rel}
                      </span>
                    ))}
                    <Link
                      href={`/novels/${novelId}/relationships`}
                      className="text-xs font-semibold text-accent hover:underline ml-auto"
                    >
                      编辑人物关系 →
                    </Link>
                  </div>
                )}
              </div>

              {/* Dossier body */}
              <div className="p-6 md:p-8 space-y-8">
                {/* Appearance with schema char counter */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label htmlFor="char-appearance" className="text-xs font-semibold text-heading">
                      外貌速写
                    </label>
                    <span
                      className={`text-[11px] font-semibold tabular-nums ${
                        active.appearance.length > 40 ? "text-[#8d3c30]" : "text-text-dim"
                      }`}
                    >
                      {active.appearance.length} / 40 字
                    </span>
                  </div>
                  <input
                    id="char-appearance"
                    type="text"
                    value={active.appearance}
                    onChange={(e) => updateChar(activeIdx, { appearance: e.target.value })}
                    placeholder="用一两笔勾勒最鲜明的体貌、衣着与气质特征"
                    className={`w-full rounded-xl border px-4 py-3 text-sm font-medium text-heading bg-paper-soft transition focus:bg-surface focus:outline-none focus:ring-2 ${
                      active.appearance.length > 40
                        ? "border-[#c97767] focus:border-[#b65d4c] focus:ring-[#b65d4c]/15"
                        : "border-border-subtle focus:border-accent-bright/65 focus:ring-accent-bright/15"
                    }`}
                  />
                  {active.appearance.length > 40 && (
                    <p className="mt-1.5 text-[11px] text-[#8d3c30]">
                      外貌速写需控制在 40 字以内，以便提示词紧凑注入。
                    </p>
                  )}
                </div>

                {/* Catchphrase literary quote block */}
                <div>
                  <label htmlFor="char-catchphrase" className="block text-xs font-semibold text-heading mb-2">
                    招牌口头禅 / 人物信条
                  </label>
                  <div className="flex items-center gap-2 rounded-r-xl border border-border-subtle border-l-4 border-l-accent-bright bg-paper-soft/85 px-4 py-3 focus-within:bg-surface focus-within:border-accent-bright/65 transition">
                    <span aria-hidden="true" className="font-serif text-xl text-accent/70 select-none">「</span>
                    <input
                      id="char-catchphrase"
                      type="text"
                      value={active.catchphrase}
                      onChange={(e) => updateChar(activeIdx, { catchphrase: e.target.value })}
                      placeholder="最能体现说话腔调与处事态度的一句话"
                      className="flex-1 bg-transparent font-serif text-base text-heading placeholder:text-text-dim/60 focus:outline-none"
                    />
                    <span aria-hidden="true" className="font-serif text-xl text-accent/70 select-none">」</span>
                  </div>
                </div>

                {/* Personality & motivation */}
                <div className="grid gap-6 md:grid-cols-2">
                  <DossierField
                    id="char-personality"
                    label="核心性格"
                    hint="性情底色、处事弱点与反差感"
                    value={active.personality}
                    onChange={(v) => updateChar(activeIdx, { personality: v })}
                    multiline
                  />
                  <DossierField
                    id="char-motivation"
                    label="内在动机"
                    hint="真正驱使角色行动的深层欲望或执念"
                    value={active.motivation}
                    onChange={(v) => updateChar(activeIdx, { motivation: v })}
                    multiline
                  />
                </div>

                <DossierField
                  id="char-goals"
                  label="阶段与终极目标"
                  hint="故事主线中期望达成的结果"
                  value={active.goals}
                  onChange={(v) => updateChar(activeIdx, { goals: v })}
                  multiline
                  rows={3}
                />

                {/* Abilities & secrets (strictly matched to CharacterSchema min/max) */}
                <div className="grid gap-8 md:grid-cols-2 pt-7 border-t border-border-subtle">
                  <ArchivalListField
                    label="能力与特长"
                    helper="1–3 项"
                    values={active.abilities}
                    onChange={(values) => updateChar(activeIdx, { abilities: values })}
                    min={1}
                    max={3}
                    placeholder="填写核心能力、武学或专长"
                  />
                  <ArchivalListField
                    label="不可言说的秘密"
                    helper="1–2 项"
                    values={active.secrets}
                    onChange={(values) => updateChar(activeIdx, { secrets: values })}
                    min={1}
                    max={2}
                    placeholder="填写埋设于剧情后的秘密或隐患"
                  />
                </div>
              </div>
            </section>
          )}
      </div>

      <SaveBar dirty={dirty} status={status} error={error} onSave={save} />
    </div>
  );
}

function DossierField({
  id,
  label,
  hint,
  value,
  onChange,
  multiline,
  rows = 4,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  onChange(v: string): void;
  multiline?: boolean;
  rows?: number;
}) {
  return (
    <div className="group">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <label htmlFor={id} className="text-xs font-semibold text-heading">
          {label}
        </label>
        {hint && <span className="text-[11px] text-text-dim">{hint}</span>}
      </div>
      {multiline ? (
        <textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={rows}
          className="w-full rounded-xl border border-border-subtle bg-paper-soft px-4 py-3 text-sm text-heading leading-relaxed placeholder:text-text-dim/60 focus:bg-surface focus:border-accent-bright/65 focus:ring-2 focus:ring-accent-bright/15 focus:outline-none transition resize-y"
        />
      ) : (
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-xl border border-border-subtle bg-paper-soft px-4 py-3 text-sm font-medium text-heading focus:bg-surface focus:border-accent-bright/65 focus:ring-2 focus:ring-accent-bright/15 focus:outline-none transition"
        />
      )}
    </div>
  );
}

function ArchivalListField({
  label,
  helper,
  values,
  onChange,
  min,
  max,
  placeholder,
}: {
  label: string;
  helper: string;
  values: string[];
  onChange(values: string[]): void;
  min: number;
  max: number;
  placeholder: string;
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-semibold text-heading">{label}</span>
        <span className="text-[11px] font-semibold text-text-dim tabular-nums">
          {values.length} / {max}（{helper}）
        </span>
      </div>
      <div className="space-y-2.5">
        {values.map((v, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="text-[11px] font-mono font-semibold text-text-dim w-6 text-center shrink-0">
              {String(i + 1).padStart(2, "0")}
            </span>
            <input
              type="text"
              value={v}
              placeholder={placeholder}
              onChange={(e) => {
                const next = [...values];
                next[i] = e.target.value;
                onChange(next);
              }}
              className="flex-1 rounded-xl border border-border-subtle bg-paper-soft px-3.5 py-2.5 text-sm text-heading placeholder:text-text-dim/60 focus:bg-surface focus:border-accent-bright/65 focus:ring-2 focus:ring-accent-bright/15 focus:outline-none transition"
            />
            {values.length > min && (
              <button
                type="button"
                onClick={() => onChange(values.filter((_, idx) => idx !== i))}
                className="p-2 rounded-lg text-text-dim hover:text-[#8d3c30] hover:bg-[#f9e9e5] transition-colors"
                aria-label={`删除第 ${i + 1} 项`}
                title="删除此项"
              >
                <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        ))}
        {values.length < max && (
          <button
            type="button"
            onClick={() => onChange([...values, ""])}
            className="w-full py-2.5 rounded-xl border border-dashed border-border-strong bg-paper-soft/60 text-xs font-semibold text-text-secondary hover:border-accent-bright hover:text-accent hover:bg-surface transition active:scale-[0.99]"
          >
            + 新增一项
          </button>
        )}
      </div>
    </div>
  );
}
