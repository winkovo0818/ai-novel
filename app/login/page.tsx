"use client";

import { useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";

import { Field, ErrorBanner, Spinner } from "@/components/auth/AuthForm";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const result = await signIn("credentials", {
      email,
      password,
      redirect: false,
    });

    if (result?.error) {
      setError("邮箱或密码错误");
      setLoading(false);
      return;
    }

    const params = new URLSearchParams(window.location.search);
    window.location.href = params.get("next") || "/";
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background mesh-gradient-bg px-6 py-12 relative">
      <div className="w-full max-w-md relative z-10">
        <div className="bg-surface border border-border-subtle p-8 md:p-10 rounded-[1.25rem] shadow-premium">
          <div className="flex flex-col items-center mb-8 text-center">
            <div className="h-11 w-11 rounded-xl paper-seal flex items-center justify-center font-serif font-bold text-base mb-5">
              Iw
            </div>
            <h1 className="text-2xl font-serif font-semibold text-heading tracking-tight">登录工作台</h1>
            <p className="mt-2 text-sm text-text-secondary">回到你的长篇档案与章节草稿。</p>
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

            <Field
              label="密码"
              id="password"
              right={
                <Link
                  href="/reset-password"
                  className="text-xs font-semibold text-accent hover:underline transition-colors"
                >
                  忘记密码？
                </Link>
              }
            >
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-base"
                placeholder="••••••••"
              />
            </Field>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full mt-2 text-base disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading ? <Spinner label="正在登录…" /> : "进入工作台"}
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-border-subtle text-center">
            <p className="text-sm text-text-muted">
              还没有账号？
              <Link href="/signup" className="ml-2 text-accent font-semibold hover:underline transition-colors">
                立即注册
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
