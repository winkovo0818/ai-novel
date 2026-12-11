"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { LoadingState } from "@/components/ui/StatusStates";

interface UserProfile {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
}

export default function ProfilePage() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exportingData, setExportingData] = useState(false);
  const [error, setError] = useState("");
  const [dataExportError, setDataExportError] = useState("");
  const [saved, setSaved] = useState(false);
  const [lastDataExport, setLastDataExport] = useState<string | null>(null);

  const [editName, setEditName] = useState("");
  const [editImage, setEditImage] = useState("");
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/user/profile");
        const json = await res.json();
        if (!json.ok) { setError(json.error?.message ?? "加载失败"); return; }
        setProfile(json.data);
        setEditName(json.data.name ?? "");
        setEditImage(json.data.image ?? "");
      } catch {
        setError("网络连接异常");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  async function handleSave() {
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const payload: Record<string, string> = {};
      if (editName !== (profile?.name ?? "")) payload.name = editName;
      if (editImage !== (profile?.image ?? "")) payload.image = editImage;

      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.ok) { setError(json.error?.message ?? "保存失败"); return; }
      setProfile(json.data);
      setSaved(true);
      setEditing(false);
      setTimeout(() => setSaved(false), 3000);
    } catch {
      setError("网络连接异常");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  async function handleDataExport() {
    if (exportingData) return;
    setExportingData(true);
    setDataExportError("");
    setLastDataExport(null);
    try {
      const res = await fetch("/api/user/profile/export");
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        setDataExportError(json?.error?.message ?? "导出失败，请稍后重试");
        return;
      }

      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = disposition.match(/filename\*?=(?:UTF-8''|"?)([^";]+)/);
      const filename = match ? decodeURIComponent(match[1]) : "ai-novel-account-data.json";
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      setLastDataExport(filename);
    } catch {
      setDataExportError("导出失败，请检查网络连接");
    } finally {
      setExportingData(false);
    }
  }

  if (loading) {
    return (
      <div className="flex-1 overflow-y-auto bg-background custom-scrollbar">
        <div className="py-24">
          <LoadingState message="加载中…" />
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="flex-1 overflow-y-auto bg-background custom-scrollbar">
        <div className="p-8 md:p-12 max-w-5xl mx-auto">
          <p className="text-sm text-[#8d3c30]">{error || "无法加载用户信息"}</p>
        </div>
      </div>
    );
  }

  const avatarFallback = (profile.name?.[0] ?? profile.email?.[0] ?? "?").toUpperCase();

  return (
    <div className="flex-1 overflow-y-auto bg-background custom-scrollbar">
      <div className="p-8 md:p-12 max-w-5xl mx-auto pb-24">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <PageHeader
            title="个人设置"
            description="管理你的账户、安全和创作身份。"
          />
          <button
            onClick={handleLogout}
            className="btn-secondary !px-6 !py-2.5 text-xs text-[#8d3c30] hover:bg-[#f9efec] hover:border-[#b65d4c]/40"
          >
            退出当前账号
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Profile Card */}
          <div className="lg:col-span-4 lg:sticky lg:top-8">
            <div className="card overflow-hidden !p-0 border border-border-subtle bg-surface">
              <div className="h-28 bg-paper-soft border-b border-border-subtle" />
              <div className="px-8 pb-8 -mt-14 text-center">
                <div className="relative inline-block group">
                  {profile.image ? (
                    <Image
                      src={profile.image}
                      alt="头像"
                      width={112}
                      height={112}
                      unoptimized
                      className="w-28 h-28 rounded-[2rem] object-cover ring-4 ring-surface border border-border-subtle shadow-md group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-28 h-28 rounded-[2rem] bg-accent/12 text-accent border border-accent/25 flex items-center justify-center text-4xl font-serif ring-4 ring-surface shadow-sm group-hover:scale-105 transition-transform duration-300">
                      {avatarFallback}
                    </div>
                  )}
                  <div className="absolute -bottom-1.5 -right-1.5 w-9 h-9 rounded-xl bg-surface border border-border-subtle flex items-center justify-center text-accent shadow-sm">
                    <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  </div>
                </div>

                <h2 className="mt-6 text-2xl font-serif text-heading tracking-tight">
                  {profile.name || "未设置笔名"}
                </h2>
                <p className="text-sm text-text-muted mt-1.5 font-medium break-words">{profile.email}</p>

                <div className="mt-8 grid grid-cols-2 gap-3.5">
                  <div className="bg-paper-soft border border-border-subtle rounded-2xl p-3.5 text-center">
                    <p className="text-[11px] font-bold text-text-dim mb-1">身份</p>
                    <p className="text-sm font-bold text-text-secondary">创作者</p>
                  </div>
                  <div className="bg-paper-soft border border-border-subtle rounded-2xl p-3.5 text-center">
                    <p className="text-[11px] font-bold text-text-dim mb-1">权限</p>
                    <p className="text-sm font-bold text-[#3d5f47]">已激活</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Settings */}
          <div className="lg:col-span-8 flex flex-col gap-6">
            {/* Identity Settings */}
            <section className="card bg-surface border border-border-subtle">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h3 className="text-xl font-serif text-heading">创作身份</h3>
                  <p className="text-sm text-text-muted mt-1">展示在作品扉页和社区中的公开信息。</p>
                </div>
                {!editing && (
                  <button
                    onClick={() => setEditing(true)}
                    className="text-xs font-bold text-accent hover:underline decoration-accent/40 underline-offset-4"
                  >
                    编辑资料
                  </button>
                )}
              </div>

              {editing ? (
                <div className="grid gap-6">
                  <div className="grid gap-6 md:grid-cols-2">
                    <div className="flex flex-col gap-2">
                      <label className="text-[11px] font-bold text-text-secondary px-1">公开笔名</label>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        maxLength={60}
                        placeholder="输入你的创作笔名"
                        className="input-base"
                      />
                    </div>
                    <div className="flex flex-col gap-2">
                      <label className="text-[11px] font-bold text-text-secondary px-1">头像链接</label>
                      <input
                        type="url"
                        value={editImage}
                        onChange={(e) => setEditImage(e.target.value)}
                        placeholder="https://example.com/avatar.jpg"
                        className="input-base"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-4 pt-4 border-t border-border-subtle">
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={saving}
                      className="btn-primary"
                    >
                      {saving ? "保存中..." : "保存更改"}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setEditing(false); setEditName(profile.name ?? ""); setEditImage(profile.image ?? ""); }}
                      className="btn-secondary"
                    >
                      取消
                    </button>
                    {saved && <span className="text-sm font-medium text-[#3d5f47]">更改已保存</span>}
                    {error && <p className="text-sm font-medium text-[#8d3c30]">{error}</p>}
                  </div>
                </div>
              ) : (
                <div className="grid gap-2">
                  <div className="flex items-center justify-between py-3.5 border-b border-border-subtle/70">
                    <span className="text-sm font-medium text-text-muted">笔名</span>
                    <span className="text-sm font-bold text-text-primary">{profile.name || "未设置"}</span>
                  </div>
                  <div className="flex items-center justify-between py-3.5">
                    <span className="text-sm font-medium text-text-muted">创作主页</span>
                    <span className="text-sm font-mono font-semibold text-text-primary">inkweft / @{profile.id.slice(0, 8)}</span>
                  </div>
                </div>
              )}
            </section>

            {/* Account & Security */}
            <section className="card bg-surface border border-border-subtle">
              <h3 className="text-xl font-serif text-heading mb-6">账户与安全</h3>
              <div className="grid gap-2">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 py-3.5 border-b border-border-subtle/70">
                  <div>
                    <p className="text-sm font-bold text-text-primary">绑定邮箱</p>
                    <p className="text-xs text-text-muted mt-0.5">用于登录和接收系统通知。</p>
                  </div>
                  <p className="text-sm font-mono text-text-secondary bg-paper-soft border border-border-subtle px-3 py-1 rounded-lg">{profile.email}</p>
                </div>

                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-3.5">
                  <div>
                    <p className="text-sm font-bold text-text-primary">登录密码</p>
                    <p className="text-xs text-text-muted mt-0.5">建议每 90 天更新一次密码。</p>
                  </div>
                  <button
                    onClick={() => window.location.href = "/reset-password"}
                    className="btn-secondary !px-6 !py-2 text-xs"
                  >
                    修改密码
                  </button>
                </div>
              </div>
            </section>

            <section className="card bg-surface border border-border-subtle">
              <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
                <div>
                  <h3 className="text-xl font-serif text-heading">数据导出</h3>
                  <p className="mt-1 text-sm text-text-muted">
                    下载当前账号资料和所有作品的完整 JSON 备份，包含作品设定、章节、摘要和记忆元数据。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDataExport}
                  disabled={exportingData}
                  className="btn-secondary shrink-0 !px-6 !py-2 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {exportingData ? "正在导出…" : "导出我的数据"}
                </button>
              </div>
              {dataExportError && (
                <p role="alert" className="mt-4 text-sm font-medium text-[#8d3c30]">
                  {dataExportError}
                </p>
              )}
              {lastDataExport && !dataExportError && (
                <p role="status" className="mt-4 text-sm font-medium text-[#3d5f47]">
                  已下载 {lastDataExport}
                </p>
              )}
            </section>

            {/* Notifications Placeholder */}
            <section className="card bg-paper-soft border border-border-subtle opacity-75">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xl font-serif text-heading">通知设置</h3>
                <span className="text-[10px] font-bold bg-secondary text-text-muted border border-border-subtle px-2.5 py-0.5 rounded-full">即将推出</span>
              </div>
              <p className="text-sm text-text-muted">管理作品更新、互动评论和系统消息的通知方式。</p>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
