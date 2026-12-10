"use client";

import { useMemo } from "react";

import type { Character } from "@/lib/validation/schemas";
import { extractRelationEdges } from "@/lib/bible/relations";

import { ROLE_COLOR, type CharacterRole } from "./RelationshipGraph";

interface CharacterRelationsCardsProps {
  characters: Character[];
  hoveredName: string | null;
  onHover(name: string | null): void;
  onUpdateRelations(index: number, relations: string[]): void;
}

const ROLE_BADGE_CLASS: Record<CharacterRole, string> = {
  protagonist: "bg-[#f8ecda] text-[#8e5614] border-[#d9b88c]",
  mentor: "bg-[#ebf2e6] text-[#3d5f47] border-[#bdd1b2]",
  antagonist: "bg-[#f9e9e5] text-[#8d3c30] border-[#e2b8af]",
  sidekick: "bg-[#e7eef6] text-[#2e4e72] border-[#b7cbe0]",
  hidden: "bg-[#efe9df] text-[#5a534a] border-[#d7ccbc]",
};

/**
 * Editable per-character relation cards under the graph.
 */
export function CharacterRelationsCards({
  characters,
  hoveredName,
  onHover,
  onUpdateRelations,
}: CharacterRelationsCardsProps) {
  const { edges } = useMemo(() => extractRelationEdges(characters), [characters]);

  return (
    <div>
      <h2 className="font-serif text-xl font-semibold text-heading mb-5">分角色编辑关系</h2>
      <div className="grid gap-6 md:grid-cols-2">
        {characters.map((c, idx) => {
          const incoming = edges.filter((e) => e.toName === c.name);
          const isActive = hoveredName === c.name;
          const roleMeta = ROLE_COLOR[c.role];

          return (
            <div
              key={`${c.name}-${idx}`}
              onMouseEnter={() => onHover(c.name)}
              onMouseLeave={() => onHover(null)}
              className={`bg-surface rounded-[1.35rem] p-6 border transition-all duration-300 ${
                isActive
                  ? "border-accent-bright/70 shadow-premium"
                  : "border-border-subtle shadow-sm"
              }`}
            >
              <header className="flex items-start justify-between gap-4 pb-4 mb-5 border-b border-border-subtle">
                <div className="flex items-center gap-3 min-w-0">
                  <svg aria-hidden="true" className="w-3.5 h-3.5 shrink-0" viewBox="0 0 12 12">
                    <circle cx="6" cy="6" r="6" fill={roleMeta.fill} />
                  </svg>
                  <div className="min-w-0">
                    <h3 className="font-serif text-xl font-semibold text-heading truncate">{c.name}</h3>
                    <p className="text-xs text-text-muted mt-0.5 tabular-nums">
                      {roleMeta.label} · {String(c.age).trim() ? `${c.age} 岁` : "年龄未填"}
                    </p>
                  </div>
                </div>
                <span className={`text-[11px] px-2.5 py-0.5 rounded-full border font-semibold shrink-0 ${ROLE_BADGE_CLASS[c.role]}`}>
                  {roleMeta.label}
                </span>
              </header>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
                <section>
                  <h4 className="text-xs font-semibold text-text-dim mb-1.5">性格小传</h4>
                  <p className="text-sm text-text-secondary leading-relaxed">{c.personality}</p>
                </section>
                <section>
                  <h4 className="text-xs font-semibold text-text-dim mb-1.5">外貌速写</h4>
                  <p className="text-sm text-text-secondary leading-relaxed">{c.appearance}</p>
                </section>
              </div>

              <div className="space-y-5">
                <section className="bg-paper-soft/80 p-4 rounded-xl border border-border-subtle text-sm space-y-1.5">
                  <p className="text-text-secondary leading-relaxed">
                    <span className="font-semibold text-accent mr-1.5">动机：</span>
                    {c.motivation}
                  </p>
                  <p className="text-text-secondary leading-relaxed">
                    <span className="font-semibold text-accent mr-1.5">目标：</span>
                    {c.goals}
                  </p>
                </section>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <h4 className="text-xs font-semibold text-heading mb-2.5">向外关联</h4>
                    <RelationsEditor
                      relations={c.relations}
                      onChange={(next) => onUpdateRelations(idx, next)}
                      knownNames={characters.map((other) => other.name).filter((n) => n !== c.name)}
                    />
                  </div>

                  {incoming.length > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold text-heading mb-2.5">被提及</h4>
                      <ul className="space-y-2">
                        {incoming.map((e, i) => (
                          <li
                            key={i}
                            className="text-xs text-text-secondary bg-paper-soft/85 p-3 rounded-xl border border-border-subtle flex items-start gap-2"
                          >
                            <span className="font-bold text-accent shrink-0">←</span>
                            <span>
                              <span className="font-semibold text-heading">{e.fromName}</span>
                              <span className="text-text-dim mx-1">·</span>
                              <span className="text-text-muted">{e.label}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RelationsEditor({
  relations,
  onChange,
  knownNames,
}: {
  relations: string[];
  onChange(next: string[]): void;
  knownNames: string[];
}) {
  if (relations.length === 0) {
    return (
      <div className="space-y-2.5">
        <p className="text-xs text-text-dim">暂未填写向外关联</p>
        <button
          type="button"
          onClick={() => onChange([""])}
          className="w-full py-2.5 bg-paper-soft/60 border border-dashed border-border-strong rounded-xl text-xs font-semibold text-text-secondary hover:border-accent-bright hover:text-accent hover:bg-surface transition"
        >
          + 新增一条关系
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {relations.map((value, i) => {
        const trimmed = value.trim();
        const matchedNames = trimmed ? knownNames.filter((n) => trimmed.includes(n)) : [];
        return (
          <div key={i} className="space-y-1">
            <div className="flex gap-1.5 items-center">
              <input
                type="text"
                value={value}
                placeholder="例：曾救过沈言的师兄"
                onChange={(e) => {
                  const next = [...relations];
                  next[i] = e.target.value;
                  onChange(next);
                }}
                className="flex-1 text-xs font-medium bg-paper-soft border border-border-subtle rounded-xl px-3.5 py-2.5 text-heading focus:bg-surface focus:border-accent-bright/65 focus:ring-2 focus:ring-accent-bright/15 focus:outline-none transition"
              />
              <button
                type="button"
                onClick={() => onChange(relations.filter((_, idx) => idx !== i))}
                className="p-2 text-text-dim hover:text-[#8d3c30] hover:bg-[#f9e9e5] rounded-lg transition-colors"
                aria-label={`删除第 ${i + 1} 条关系`}
                title="删除"
              >
                <svg aria-hidden="true" className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            {trimmed && matchedNames.length > 0 && (
              <p className="text-[11px] text-[#3d5f47] pl-1 font-medium flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#597a45]" />
                已识别连边：{matchedNames.join("、")}
              </p>
            )}
            {trimmed && matchedNames.length === 0 && (
              <p className="text-[11px] text-accent pl-1 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-accent-bright" />
                未匹配角色名，仅作背景备注
              </p>
            )}
          </div>
        );
      })}
      <button
        type="button"
        onClick={() => onChange([...relations, ""])}
        className="w-full py-2.5 bg-paper-soft/60 border border-dashed border-border-strong rounded-xl text-xs font-semibold text-text-secondary hover:border-accent-bright hover:text-accent hover:bg-surface transition"
      >
        + 新增关系项
      </button>
    </div>
  );
}
