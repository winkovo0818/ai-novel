"use client";

import { useEffect, useState } from "react";

interface Stats {
  total_words: number;
  total_chapters: number;
  done_chapters: number;
  daily_avg: number;
  streak_days: number;
}

export function NovelStats({ novelId }: { novelId: string }) {
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    fetch("/api/novels/" + novelId + "/stats")
      .then((res) => res.json())
      .then((json) => {
        if (json.ok) setStats(json.data);
      })
      .catch(() => {});
  }, [novelId]);

  if (!stats) return null;

  return (
    <section className="mt-10">
      <h2 className="font-serif text-lg font-semibold text-heading mb-4">
        写作统计
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatBox label="累计字数" value={stats.total_words.toLocaleString()} unit="字" />
        <StatBox label="日均产出" value={stats.daily_avg.toLocaleString()} unit="字/天" />
        <StatBox label="连续创作" value={String(stats.streak_days)} unit="天" />
        <StatBox label="完结进度" value={stats.done_chapters + " / " + stats.total_chapters} unit="章" />
      </div>
    </section>
  );
}

function StatBox({ label, value, unit }: {
  label: string;
  value: string;
  unit: string;
}) {
  return (
    <div className="rounded-2xl border border-border-subtle bg-surface p-5 flex flex-col gap-1 shadow-sm hover:shadow-md transition">
      <span className="text-xs font-semibold text-text-muted">
        {label}
      </span>
      <span className="text-2xl font-serif font-semibold text-heading tabular-nums">
        {value}
      </span>
      <span className="text-[11px] text-text-dim">{unit}</span>
    </div>
  );
}
