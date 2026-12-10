"use client";

import { useEffect, useState } from "react";

import { NovelSectionHeader } from "./NovelSectionHeader";

const GENRE_MAIN_OPTIONS = [
  { value: "web", label: "网文" },
  { value: "literary", label: "严肃文学" },
  { value: "script", label: "剧本" },
  { value: "fanfic", label: "同人" },
  { value: "shortstory", label: "短篇集" },
] as const;

const AUDIENCE_OPTIONS = [
  { value: "male", label: "男性向" },
  { value: "female", label: "女性向" },
  { value: "general", label: "普遍" },
] as const;

const LENGTH_OPTIONS = [
  { value: "short", label: "短篇 (≤5万字)" },
  { value: "mid", label: "中篇 (5-20万字)" },
  { value: "long", label: "长篇 (20-60万字)" },
  { value: "super_long", label: "超长篇 (60万字+)" },
] as const;

const TONE_OPTIONS = [
  { value: "cool", label: "冷静" },
  { value: "serious", label: "严肃" },
  { value: "healing", label: "治愈" },
  { value: "dark", label: "暗黑" },
  { value: "comedy", label: "喜剧" },
] as const;

const PACE_OPTIONS = [
  { value: "fast", label: "快节奏" },
  { value: "mid", label: "中等" },
  { value: "slow", label: "慢节奏" },
] as const;

const POV_OPTIONS = [
  { value: "first", label: "第一人称" },
  { value: "third_limited", label: "第三人称限知" },
  { value: "omniscient", label: "全知视角" },
] as const;

const CHAPTER_WORD_COUNT_OPTIONS = [
  { value: "2000", label: "2,000 字/章" },
  { value: "3000", label: "3,000 字/章" },
  { value: "5000", label: "5,000 字/章" },
] as const;

const AI_FREEDOM_OPTIONS = [
  { value: "conservative", label: "保守（严格贴合设定）" },
  { value: "mid", label: "均衡（推荐）" },
  { value: "wild", label: "大胆（更多创意发散）" },
] as const;

interface ProfileData {
  genre_main: string;
  genre_sub: string;
  description?: string;
  audience: string;
  length: string;
  tone: string;
  pace: string;
  pov: string;
  chapter_word_count: number;
  ai_freedom: string;
}

export default function NovelSettingsClient({ novelId }: { novelId: string }) {
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch(`/api/novels/${novelId}`);
        const json = await res.json();
        if (!json.ok) {
          setError(json.error?.message ?? "加载失败");
          return;
        }
        setProfile(json.data.profile as ProfileData);
      } catch {
        setError("网络连接异常");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [novelId]);

  async function save() {
    if (!profile) return;
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const res = await fetch(`/api/novels/${novelId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile }),
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "保存失败");
        return;
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch {
      setError("网络连接异常");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <NovelSectionHeader
        title="写作偏好设置"
        description="调整 AI 起草时的文风基调、叙事节奏与单章字数目标。修改仅作用于后续生成，不改写已完成正文。"
      />

      {loading && (
        <div className="space-y-6">
          {[1, 2].map((i) => (
            <div key={i} className="h-44 rounded-[1.35rem] border border-border-subtle bg-surface animate-pulse" />
          ))}
        </div>
      )}

      {!loading && !profile && (
        <div className="rounded-2xl border border-[#e2b8af] bg-[#f9e9e5] p-6 text-sm text-[#8d3c30]">
          {error || "无法加载写作偏好设置"}
        </div>
      )}

      {!loading && profile && (
        <div className="max-w-4xl space-y-7">
            <section className="bg-surface border border-border-subtle rounded-[1.35rem] p-6 md:p-7 shadow-sm">
              <h2 className="font-serif text-lg font-semibold text-heading mb-5 pb-3 border-b border-border-subtle">
                基础属性
              </h2>
              <div className="grid gap-5 sm:grid-cols-2">
                <SelectField
                  label="作品大类"
                  value={profile.genre_main}
                  onChange={(v) => setProfile({ ...profile, genre_main: v })}
                  options={GENRE_MAIN_OPTIONS}
                />
                <InputField
                  label="细分题材"
                  value={profile.genre_sub}
                  onChange={(v) => setProfile({ ...profile, genre_sub: v })}
                  maxLength={40}
                />
                <SelectField
                  label="目标受众"
                  value={profile.audience}
                  onChange={(v) => setProfile({ ...profile, audience: v })}
                  options={AUDIENCE_OPTIONS}
                />
                <SelectField
                  label="预期篇幅"
                  value={profile.length}
                  onChange={(v) => setProfile({ ...profile, length: v })}
                  options={LENGTH_OPTIONS}
                />
                <div className="sm:col-span-2">
                  <TextareaField
                    label="作品简介"
                    value={profile.description ?? ""}
                    onChange={(v) => setProfile({ ...profile, description: v })}
                    maxLength={500}
                  />
                </div>
              </div>
            </section>

            <section className="bg-surface border border-border-subtle rounded-[1.35rem] p-6 md:p-7 shadow-sm">
              <h2 className="font-serif text-lg font-semibold text-heading mb-5 pb-3 border-b border-border-subtle">
                文风与叙事参数
              </h2>
              <div className="grid gap-5 sm:grid-cols-2">
                <SelectField
                  label="叙事基调"
                  value={profile.tone}
                  onChange={(v) => setProfile({ ...profile, tone: v })}
                  options={TONE_OPTIONS}
                />
                <SelectField
                  label="推进节奏"
                  value={profile.pace}
                  onChange={(v) => setProfile({ ...profile, pace: v })}
                  options={PACE_OPTIONS}
                />
                <SelectField
                  label="叙事视角"
                  value={profile.pov}
                  onChange={(v) => setProfile({ ...profile, pov: v })}
                  options={POV_OPTIONS}
                />
                <SelectField
                  label="单章字数目标"
                  value={String(profile.chapter_word_count)}
                  onChange={(v) => setProfile({ ...profile, chapter_word_count: Number(v) })}
                  options={CHAPTER_WORD_COUNT_OPTIONS}
                />
                <div className="sm:col-span-2">
                  <SelectField
                    label="AI 创作自由度"
                    value={profile.ai_freedom}
                    onChange={(v) => setProfile({ ...profile, ai_freedom: v })}
                    options={AI_FREEDOM_OPTIONS}
                  />
                </div>
              </div>
            </section>

            {error && (
              <div className="rounded-xl border border-[#e2b8af] bg-[#f9e9e5] px-4 py-3 text-sm text-[#8d3c30]">
                {error}
              </div>
            )}

            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={save}
                disabled={saving}
                className="btn-primary gap-2 px-8 disabled:opacity-45"
              >
                {saving ? "保存中…" : "保存写作偏好"}
              </button>
              {saved && (
                <span className="text-sm font-medium text-[#3d5f47]">
                  ✓ 设置已更新，后续创作将采用新参数
                </span>
              )}
            </div>
          </div>
        )}
    </div>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: ReadonlyArray<{ value: string; label: string }>;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-semibold text-heading">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-xl border border-border-subtle bg-paper-soft px-4 py-2.5 text-sm text-heading focus:bg-surface focus:outline-none focus:border-accent-bright/65 focus:ring-2 focus:ring-accent-bright/15 transition"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function InputField({
  label,
  value,
  onChange,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  maxLength: number;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-semibold text-heading">{label}</label>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={maxLength}
        className="rounded-xl border border-border-subtle bg-paper-soft px-4 py-2.5 text-sm text-heading focus:bg-surface focus:outline-none focus:border-accent-bright/65 focus:ring-2 focus:ring-accent-bright/15 transition"
      />
    </div>
  );
}

function TextareaField({
  label,
  value,
  onChange,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  maxLength: number;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold text-heading">{label}</label>
        <span className="text-[11px] text-text-dim tabular-nums">
          {value.length} / {maxLength}
        </span>
      </div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={maxLength}
        rows={4}
        className="rounded-xl border border-border-subtle bg-paper-soft px-4 py-3 text-sm text-heading leading-relaxed focus:bg-surface focus:outline-none focus:border-accent-bright/65 focus:ring-2 focus:ring-accent-bright/15 transition resize-y"
      />
    </div>
  );
}
