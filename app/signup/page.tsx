"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import Link from "next/link";

import { Field, ErrorBanner, Spinner } from "@/components/auth/AuthForm";

export default function SignupPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (password.length < 6) {
      setError("密码至少 6 位");
      return;
    }
    if (password !== confirmPassword) {
      setError("两次密码不一致");
      return;
    }

    setLoading(true);
    let response: Response;
    try {
      response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
    } catch {
      setError("无法连接认证服务，请检查网络连接");
      setLoading(false);
      return;
    }

    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      setError(payload?.error?.message ?? "注册失败");
      setLoading(false);
      return;
    }

    setLoading(false);
    // 注册成功后自动登录并跳转到创作页面
    const result = await signIn("credentials", { email, password, redirect: false });
    if (result?.ok) {
      router.push("/new");
    } else {
      router.push("/login");
    }
  }


  return (
    <main className="flex min-h-screen items-center justify-center bg-background mesh-gradient-bg px-6 py-12 relative">
      <div className="w-full max-w-md relative z-10">
        <div className="bg-surface border border-border-subtle p-8 md:p-10 rounded-[1.25rem] shadow-premium">
          <div className="flex flex-col items-center mb-8 text-center">
            <div className="h-11 w-11 rounded-xl paper-seal flex items-center justify-center font-serif font-bold text-base mb-5">
              Iw
            </div>
            <h1 className="text-2xl font-serif font-semibold text-heading tracking-tight">注册账号</h1>
            <p className="mt-2 text-sm text-text-secondary">开启你的 AI 协同创作之旅。</p>
          </div>

          {error && <ErrorBanner>{error}</ErrorBanner>}

          <form onSubmit={handleSubmit} className="grid gap-5">
            <Field label="邮箱" id="email">
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-base"
                placeholder="you@example.com"
              />
            </Field>

            <Field label="密码" id="password" hint="至少 6 位字符">
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-base"
                placeholder="••••••••"
              />
            </Field>

            <Field label="确认密码" id="confirmPassword">
              <input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="input-base"
                placeholder="再次输入密码"
              />
            </Field>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full mt-2 text-base disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading ? <Spinner label="注册中…" /> : "创建账号"}
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-border-subtle text-center">
            <p className="text-sm text-text-muted">
              已经有账号？
              <Link href="/login" className="ml-2 text-accent font-semibold hover:underline transition-colors">
                登录
              </Link>
            </p>
          </div>
        </div>

        <div className="mt-6 text-center">
          <p className="text-[11px] font-medium text-text-muted tracking-wider">Inkweft · Novel Workbench</p>
        </div>
      </div>
    </main>
  );
}

// @ts-expect-error unused after fast-start
function SuccessShell({
  title,
  description,
  action,
}: {
  title: string;
  description: React.ReactNode;
  action: { label: string; href: string };
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6 py-12">
      <div className="w-full max-w-md bg-surface border border-border-subtle p-8 md:p-10 text-center rounded-2xl shadow-xl animate-fade">
        <div className="flex justify-center mb-6">
          <div
            className="h-12 w-12 bg-emerald-500 rounded-full flex items-center justify-center text-white shadow-lg shadow-emerald-500/30"
          >
            <svg aria-hidden="true" className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          </div>
        </div>
        <h1 className="text-2xl font-bold text-text-primary tracking-tight">{title}</h1>
        <p className="mt-4 text-sm text-text-secondary leading-relaxed">{description}</p>
        <Link href={action.href} className="btn-primary mt-8 inline-block px-6 h-11">
          {action.label}
        </Link>
      </div>
    </main>
  );
}
