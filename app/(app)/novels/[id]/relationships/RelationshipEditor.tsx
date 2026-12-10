"use client";

import { useState } from "react";

import type { BibleDraft } from "@/lib/validation/schemas";

import { NovelSectionHeader } from "../_components/NovelSectionHeader";
import { useBibleEdit } from "../_components/useBibleEdit";
import { SaveBar } from "../_components/SaveBar";
import { RelationshipGraph } from "./RelationshipGraph";
import { CharacterRelationsCards } from "./CharacterRelationsCards";

interface RelationshipEditorProps {
  novelId: string;
  initialBible: BibleDraft;
}

export function RelationshipEditor({ novelId, initialBible }: RelationshipEditorProps) {
  const { bible, setBible, dirty, status, error, save } = useBibleEdit(novelId, initialBible);
  const [hoveredName, setHoveredName] = useState<string | null>(null);

  const characters = bible.characters;

  function updateRelations(index: number, relations: string[]) {
    setBible({
      ...bible,
      characters: characters.map((c, i) => (i === index ? { ...c, relations } : c)),
    });
  }

  return (
    <div>
      <NovelSectionHeader
        title="角色关系网"
        description={`${characters.length} 位核心角色。直接编辑角色关联文案，保存后下次 AI 起草与审校会同步生效。`}
      />

      <div className="space-y-10">
          <RelationshipGraph
            characters={characters}
            hoveredName={hoveredName}
            onHover={setHoveredName}
          />

          <CharacterRelationsCards
            characters={characters}
            hoveredName={hoveredName}
            onHover={setHoveredName}
            onUpdateRelations={updateRelations}
          />

          <section className="bg-surface border border-border-subtle rounded-[1.35rem] p-6 md:p-7 shadow-sm">
            <h2 className="font-serif text-lg font-semibold text-heading mb-4">连边与编辑说明</h2>
            <ul className="space-y-2.5 text-sm text-text-secondary leading-relaxed list-disc pl-5">
              <li>
                每位角色卡片可直接增改关系条目。只要文案中包含另一位角色的姓名，图谱就会自动画出一条有向连线。
              </li>
              <li>
                输入时实时校验匹配状态：<span className="font-semibold text-[#3d5f47]">松烟绿提示</span>表示成功连边；
                <span className="font-semibold text-accent">黄铜提示</span>表示未匹配现有角色姓名，将保留为背景备注。
              </li>
              <li>
                「被提及」区域汇总其他角色对当前角色的指向关系，为只读展示——如需修改，请在对应源角色卡片中调整。
              </li>
              <li>
                改动保存后，后续 AI 起草、Critic 审校与状态差异追踪都会使用最新的人物关系图谱。
              </li>
            </ul>
          </section>
      </div>

      <SaveBar dirty={dirty} status={status} error={error} onSave={save} />
    </div>
  );
}
