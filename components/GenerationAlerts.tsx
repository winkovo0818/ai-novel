"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
interface Alert { id: string; kind?: string; message: string; novel_id: string; novel_title: string }

export default function GenerationAlerts() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const read = async () => {
      try {
        const response = await fetch("/api/generation-alerts", { signal: controller.signal });
        const body = await response.json();
        if (!body.ok) throw new Error(body.error?.message ?? "连载提醒读取失败");
        if (!controller.signal.aborted) { setAlerts(body.data); setError(null); }
      } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "连载提醒读取失败"); }
    };
    void read();
    const timer = setInterval(read, 30_000);
    return () => { controller.abort(); clearInterval(timer); };
  }, []);
  const acknowledge = async (id: string) => {
    try {
      const response = await fetch("/api/generation-alerts", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [id] }) });
      const body = await response.json();
      if (!body.ok) throw new Error(body.error?.message ?? "确认失败");
      setAlerts(current => current.filter(a => a.id !== id)); setError(null);
    } catch (e) { setError(e instanceof Error ? e.message : "确认失败"); }
  };
  if (!alerts.length && !error) return null;
  return <section aria-label="连载提醒" className="mt-8 card border-[#dfc294] bg-[#fbf1df]">
    <h2 className="font-serif font-semibold text-[#7f4e16] mb-3">连载与验收提醒</h2>
    {error && <p role="status" className="text-sm text-[#8a5414] mb-3">{error}</p>}
    <ul className="space-y-4">{alerts.map(a => {
      const isCompleted = a.kind === "completed";
      const targetHref = isCompleted ? `/novels/${a.novel_id}/ledger` : `/novels/${a.novel_id}`;
      return (
        <li key={a.id} className="flex flex-wrap items-center gap-3 text-sm">
          <div className="flex-1 min-w-48">
            <div className="flex flex-wrap items-center gap-2">
              {isCompleted && (
                <span className="rounded-full bg-[#eef4ea] border border-[#597a45]/35 px-2.5 py-0.5 text-[11px] font-bold text-[#3a552a]">
                  完结可验收
                </span>
              )}
              <Link href={targetHref} className="font-semibold text-heading underline decoration-accent-bright/60 underline-offset-4">
                {a.novel_title}
              </Link>
            </div>
            <p className="mt-1 text-text-secondary">{a.message}</p>
          </div>
          <div className="flex items-center gap-2">
            {isCompleted && (
              <Link href={targetHref} className="btn-primary px-4 py-1.5 text-xs">
                前往验收
              </Link>
            )}
            <button type="button" className="btn-secondary" onClick={() => void acknowledge(a.id)}>已知晓</button>
          </div>
        </li>
      );
    })}</ul>
  </section>;
}
