export default function LoadingNovel() {
  return (
    <div role="status" aria-label="正在加载" className="space-y-7 animate-pulse">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-border-subtle">
        <div className="space-y-2.5">
          <div className="h-8 w-44 rounded-lg bg-secondary/75" />
          <div className="h-4 w-72 rounded bg-secondary/60" />
        </div>
        <div className="h-9 w-28 rounded-full bg-secondary/65" />
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        {[1, 2, 3].map((item) => (
          <div
            key={item}
            className="h-32 rounded-[1.25rem] border border-border-subtle bg-surface/75 p-6"
          >
            <div className="h-3 w-20 rounded bg-secondary/70" />
            <div className="mt-4 h-7 w-24 rounded bg-secondary/80" />
          </div>
        ))}
      </div>

      <div className="h-64 rounded-[1.35rem] border border-border-subtle bg-surface/75" />
    </div>
  );
}
