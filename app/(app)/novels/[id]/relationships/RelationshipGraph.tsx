"use client";

import { useMemo } from "react";

import type { Character } from "@/lib/validation/schemas";
import {
  circularLayout,
  extractRelationEdges,
  insetSegment,
} from "@/lib/bible/relations";

interface RelationshipGraphProps {
  characters: Character[];
  hoveredName: string | null;
  onHover(name: string | null): void;
}

const VIEWBOX_WIDTH = 800;
const VIEWBOX_HEIGHT = 640;
const CENTER_X = VIEWBOX_WIDTH / 2;
const CENTER_Y = VIEWBOX_HEIGHT / 2 - 16;
const NODE_RADIUS = 46;
const ORBIT_RADIUS = 208;
export type CharacterRole = Character["role"];

const ROLE_COLOR: Record<
  CharacterRole,
  { fill: string; stroke: string; label: string; gradient: [string, string] }
> = {
  protagonist: { fill: "#b87422", stroke: "#8e5614", label: "主角", gradient: ["#d2aa73", "#9a5f18"] },
  mentor: { fill: "#597a45", stroke: "#3d5f47", label: "导师", gradient: ["#749660", "#4d6e3c"] },
  antagonist: { fill: "#b65d4c", stroke: "#8d3c30", label: "反派", gradient: ["#c97767", "#9a4638"] },
  sidekick: { fill: "#426a96", stroke: "#2e4e72", label: "伙伴", gradient: ["#5e86b2", "#35557a"] },
  hidden: { fill: "#7c7266", stroke: "#5a534a", label: "隐线", gradient: ["#978d80", "#6c6358"] },
};

export function RelationshipGraph({ characters, hoveredName, onHover }: RelationshipGraphProps) {
  const { edges, positions } = useMemo(() => {
    const positions = circularLayout(characters.length, ORBIT_RADIUS, CENTER_X, CENTER_Y);
    const graph = extractRelationEdges(characters);
    return { ...graph, positions };
  }, [characters]);

  const positionByName = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    characters.forEach((c, i) => {
      map.set(c.name, positions[i]);
    });
    return map;
  }, [characters, positions]);

  return (
    <div className="bg-surface border border-border-subtle rounded-[1.5rem] overflow-hidden shadow-sm relative">
      <div className="absolute top-6 left-7 z-10 pointer-events-none">
        <p className="text-[11px] font-semibold tracking-[0.14em] text-accent">角色关系脉络</p>
        <p className="text-base font-serif font-semibold text-heading mt-0.5">人物因果与羁绊实时映射</p>
      </div>

      <svg
        viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
        className="w-full h-auto max-h-[680px] block bg-paper-soft/35"
        role="img"
        aria-label="角色关系图：显示角色间的冲突、伙伴和导师关系"
      >
        <defs>
          <filter id="node-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur in="SourceAlpha" stdDeviation="3" />
            <feOffset dx="0" dy="2" result="offsetblur" />
            <feComponentTransfer>
              <feFuncA type="linear" slope="0.14" />
            </feComponentTransfer>
            <feMerge>
              <feMergeNode />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          {characters.map((c, idx) => {
            const color = ROLE_COLOR[c.role];
            return (
              <linearGradient key={`grad-${idx}`} id={`grad-${idx}`} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor={color.gradient[0]} />
                <stop offset="100%" stopColor={color.gradient[1]} />
              </linearGradient>
            );
          })}

          <marker
            id="arrow"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M0,0 L10,5 L0,10 z" fill="#cfc2b0" />
          </marker>
          <marker
            id="arrow-active"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M0,0 L10,5 L0,10 z" fill="#9a5f18" />
          </marker>
        </defs>

        {/* Subtle archival celestial ring */}
        <circle
          cx={CENTER_X}
          cy={CENTER_Y}
          r={ORBIT_RADIUS}
          fill="none"
          stroke="#e4dacb"
          strokeWidth="1"
          strokeDasharray="4 6"
          opacity="0.7"
        />
        <circle
          cx={CENTER_X}
          cy={CENTER_Y}
          r={ORBIT_RADIUS * 0.48}
          fill="none"
          stroke="#e4dacb"
          strokeWidth="1"
          opacity="0.45"
        />

        {/* Edges first so nodes paint on top */}
        {edges.map((edge, i) => {
          const from = positionByName.get(edge.fromName);
          const to = positionByName.get(edge.toName);
          if (!from || !to) return null;
          const { start, end } = insetSegment(from, to, NODE_RADIUS + 8);
          const isActive =
            hoveredName === edge.fromName || hoveredName === edge.toName;
          const stroke = isActive ? "#9a5f18" : "#d6cab8";
          const opacity = hoveredName && !isActive ? 0.14 : 0.85;

          return (
            <g key={`${edge.fromName}-${edge.toName}-${i}`} opacity={opacity} className="transition-opacity duration-300">
              <path
                d={`M ${start.x} ${start.y} L ${end.x} ${end.y}`}
                fill="none"
                stroke={stroke}
                strokeWidth={isActive ? 2.4 : 1.5}
                markerEnd={`url(#${isActive ? "arrow-active" : "arrow"})`}
                className="transition duration-300"
              />
              {isActive && (
                <text
                  x={(start.x + end.x) / 2}
                  y={(start.y + end.y) / 2 - 8}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="700"
                  fill="#8e5614"
                  className="animate-fade-in"
                >
                  {edge.label}
                </text>
              )}
            </g>
          );
        })}

        {/* Nodes */}
        {characters.map((c, i) => {
          const pos = positions[i];
          if (!pos) return null;
          const color = ROLE_COLOR[c.role];
          const isActive = hoveredName === c.name;
          const isOtherActive = hoveredName !== null && !isActive;

          return (
            <g
              key={`${c.name}-${i}`}
              transform={`translate(${pos.x}, ${pos.y})`}
              className="cursor-pointer group transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
              onMouseEnter={() => onHover(c.name)}
              onMouseLeave={() => onHover(null)}
              opacity={isOtherActive ? 0.35 : 1}
            >
              <circle
                r={NODE_RADIUS}
                fill={`url(#grad-${i})`}
                stroke={isActive ? "#fffdf8" : color.stroke}
                strokeWidth={isActive ? 3.5 : 1}
                filter="url(#node-shadow)"
                className="transition duration-300"
              />

              <text
                textAnchor="middle"
                dy="0.35em"
                fontSize="15"
                fontWeight="700"
                fill="#fffdf8"
                pointerEvents="none"
                className="select-none"
              >
                {c.name}
              </text>

              <g transform={`translate(0, ${NODE_RADIUS + 20})`}>
                <rect
                  x="-24"
                  y="-10"
                  width="48"
                  height="19"
                  rx="9.5"
                  fill={isActive ? color.fill : "#fffdf8"}
                  stroke={color.stroke}
                  strokeWidth="1"
                  className="transition-colors duration-300"
                />
                <text
                  textAnchor="middle"
                  dy="0.32em"
                  fontSize="10"
                  fontWeight="700"
                  fill={isActive ? "#fffdf8" : color.stroke}
                  pointerEvents="none"
                  className="select-none"
                >
                  {color.label}
                </text>
              </g>

              {isActive && (
                <circle
                  r={NODE_RADIUS + 6}
                  fill="none"
                  stroke={color.fill}
                  strokeWidth="1.2"
                  strokeDasharray="4 4"
                  className="animate-[spin_10s_linear_infinite]"
                />
              )}
            </g>
          );
        })}
      </svg>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border-subtle bg-paper-soft/75 px-6 py-3.5">
        <span className="text-xs text-text-muted">悬停节点或关系卡片可高亮关联人物与关系标注</span>
        <div className="flex flex-wrap gap-4">
          {Object.values(ROLE_COLOR).map((role) => (
            <div key={role.label} className="flex items-center gap-1.5">
              <svg aria-hidden="true" className="w-2.5 h-2.5 shrink-0" viewBox="0 0 10 10">
                <circle cx="5" cy="5" r="5" fill={role.fill} />
              </svg>
              <span className="text-xs font-medium text-text-secondary">{role.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export { ROLE_COLOR };
