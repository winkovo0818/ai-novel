export default function AppLoading() {
  return (
    <div className="flex-1 overflow-y-auto bg-background custom-scrollbar">
      <div className="p-8 md:p-12 lg:p-16 max-w-7xl mx-auto min-h-full space-y-8">
        <div className="space-y-3">
          <div className="h-8 w-52 rounded-xl bg-secondary animate-pulse" />
          <div className="h-4 w-80 max-w-full rounded-lg bg-secondary/70 animate-pulse" />
        </div>
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          <div className="h-44 rounded-[22px] border border-border-subtle bg-surface animate-pulse" />
          <div className="h-44 rounded-[22px] border border-border-subtle bg-surface animate-pulse" />
          <div className="h-44 rounded-[22px] border border-border-subtle bg-surface animate-pulse hidden lg:block" />
        </div>
      </div>
    </div>
  );
}
