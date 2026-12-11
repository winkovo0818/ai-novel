"use client";

import { useEffect, useState } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { LoadingState, EmptyState } from "@/components/ui/StatusStates";
import { useConfirm } from "@/components/ui/ConfirmDialog";

interface AdminUser {
  id: string;
  email: string | null;
  created_at: string | null;
  last_sign_in_at: string | null;
  roles: string[];
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export default function AdminUsersPage() {
  const confirm = useConfirm();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);

  useEffect(() => {
    fetchUsers();
  }, []);

  async function fetchUsers() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/users?perPage=100");
      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }
      if (res.status === 403) {
        setForbidden(true);
        return;
      }
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "加载失败");
      } else {
        setUsers(json.data.users);
      }
    } catch {
      setError("无法连接到服务器");
    } finally {
      setLoading(false);
    }
  }

  async function handleGrantAdmin(user: AdminUser) {
    setError("");
    setActingId(user.id);
    try {
      const res = await fetch(`/api/admin/users/${user.id}/roles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "admin" }),
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "授权失败");
        return;
      }
      fetchUsers();
    } finally {
      setActingId(null);
    }
  }

  async function handleRevokeAdmin(user: AdminUser) {
    const ok = await confirm({
      title: `移除「${user.email ?? user.id}」的 admin 权限？`,
      message: "移除后该用户立即失去模型与权限管理页访问。系统会阻止移除最后一个数据库 admin；env allowlist 仍作为兜底。",
      confirmLabel: "移除权限",
      danger: true,
    });
    if (!ok) return;
    setError("");
    setActingId(user.id);
    try {
      const res = await fetch(`/api/admin/users/${user.id}/roles/admin`, { method: "DELETE" });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "移除失败");
        return;
      }
      fetchUsers();
    } finally {
      setActingId(null);
    }
  }

  if (forbidden) {
    return (
      <div className="flex-1 overflow-y-auto bg-background custom-scrollbar">
        <div className="p-8 md:p-12 lg:p-16 max-w-3xl mx-auto min-h-full pb-24">
          <PageHeader title="用户与权限" description="该模块仅对管理员开放。" />
          <div className="card bg-surface mt-8 border-[#b65d4c]/30 p-8 text-center">
            <div className="h-16 w-16 bg-[#f9efec] rounded-[20px] flex items-center justify-center text-[#8d3c30] mx-auto mb-6">
              <svg aria-hidden="true" className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-text-primary mb-2">访问权限不足</h3>
            <p className="text-text-secondary max-w-sm mx-auto">
              当前账号没有访问用户与权限管理的权限。请联系系统管理员，或通过 .env 的 ADMIN_EMAILS 临时授权。
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-background custom-scrollbar">
      <div className="p-8 md:p-12 lg:p-16 max-w-6xl mx-auto min-h-full pb-32">
        <PageHeader
          title="用户与权限"
          description="管理 admin 角色授权。env allowlist (ADMIN_EMAILS / ADMIN_USER_IDS) 仍作为永久兜底。"
        />

        {error && (
          <div className="mt-8 p-4 bg-[#f9efec] border border-[#b65d4c]/30 rounded-2xl flex items-center gap-3">
            <div className="h-2 w-2 rounded-full bg-[#b65d4c]" />
            <p className="text-[12px] font-bold text-[#8d3c30]">{error}</p>
          </div>
        )}

        <div className="mt-10">
          {loading ? (
            <div className="py-20">
              <LoadingState message="正在加载用户列表…" />
            </div>
          ) : users.length === 0 ? (
            <EmptyState title="暂无用户" description="当前数据库里还没有任何注册用户。" />
          ) : (
            <div className="grid gap-4">
              {users.map((user) => {
                const isAdmin = user.roles.includes("admin");
                const acting = actingId === user.id;
                return (
                  <div
                    key={user.id}
                    className="card bg-surface p-6 rounded-[20px] border border-border-subtle hover:border-accent-bright/40 transition duration-300 flex flex-col md:flex-row md:items-center justify-between gap-6"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="text-lg font-bold text-text-primary truncate">{user.email ?? "（未绑定邮箱）"}</h3>
                        {isAdmin && (
                          <span className="px-2.5 py-0.5 bg-accent/12 text-accent border border-accent/25 text-[10px] font-bold rounded-lg uppercase tracking-wider">
                            Admin
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[11px] text-text-dim">
                        <span>ID: <span className="font-mono">{user.id}</span></span>
                        <span>注册：{formatDate(user.created_at)}</span>
                        <span>上次登录：{formatDate(user.last_sign_in_at)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      {isAdmin ? (
                        <button
                          onClick={() => handleRevokeAdmin(user)}
                          disabled={acting}
                          className="px-5 py-2.5 text-[11px] font-bold rounded-xl border bg-paper-soft border-border-strong text-text-secondary hover:bg-[#f9efec] hover:border-[#b65d4c]/40 hover:text-[#8d3c30] disabled:opacity-50 transition"
                        >
                          {acting ? "处理中…" : "移除 Admin"}
                        </button>
                      ) : (
                        <button
                          onClick={() => handleGrantAdmin(user)}
                          disabled={acting}
                          className="px-5 py-2.5 text-[11px] font-bold rounded-xl bg-primary text-[#fffdf8] hover:bg-primary-hover disabled:opacity-50 transition"
                        >
                          {acting ? "处理中…" : "授权 Admin"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
