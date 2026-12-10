import Link from "next/link";

interface MarketingHeaderProps {
  activePath: "/" | "/product";
  isAuthenticated?: boolean;
}

const navLinks = [
  { label: "产品架构", href: "/product", match: "/product" },
  { label: "记忆织机", href: "/product#loom-engine", match: null },
  { label: "质量门禁", href: "/product#quality-gate", match: null },
  { label: "全部能力", href: "/product#capabilities", match: null },
] as const;

export function MarketingHeader({
  activePath,
  isAuthenticated = false,
}: MarketingHeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-border-subtle/85 bg-[#f7f1e6]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-3.5 md:px-10">
        <Link
          href="/"
          className="group flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-bright rounded-lg"
          aria-label="Inkweft 首页"
        >
          <span className="paper-seal flex h-8 w-8 items-center justify-center rounded-[9px] font-serif text-xs font-bold tracking-tight transition-transform duration-300 group-hover:scale-105">
            Iw
          </span>
          <span className="font-serif text-lg font-semibold tracking-tight text-heading">
            Inkweft
          </span>
        </Link>

        <nav aria-label="主导航" className="hidden items-center gap-7 md:flex">
          {navLinks.map((item) => {
            const isActive = item.match === activePath;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative py-1 text-sm font-medium transition-colors ${
                  isActive
                    ? "text-heading font-semibold"
                    : "text-text-secondary hover:text-heading"
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-1 h-[2px] rounded-full bg-accent-bright"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5">
          {isAuthenticated ? (
            <Link href="/dashboard" className="btn-primary text-xs md:text-sm">
              进入工作台
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="btn-ghost text-xs md:text-sm"
              >
                登录
              </Link>
              <Link
                href="/signup"
                className="btn-primary text-xs md:text-sm"
              >
                开始写作
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function MarketingFooter() {
  return (
    <footer id="marketing-footer" className="border-t border-border-subtle bg-[#ece3d5] px-6 py-12 md:px-10">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 md:flex-row md:items-center">
        <div className="flex items-center gap-3">
          <span className="paper-seal flex h-7 w-7 items-center justify-center rounded-[8px] font-serif text-[11px] font-bold">
            Iw
          </span>
          <div>
            <p className="font-serif text-sm font-semibold text-heading">Inkweft</p>
            <p className="text-xs text-text-secondary">
              面向长篇小说创作者的档案式 AI 写作工作台
            </p>
          </div>
        </div>

        <nav aria-label="页脚导航" className="flex flex-wrap items-center gap-6 text-sm text-text-secondary">
          <Link href="/product" className="transition-colors hover:text-heading">
            产品架构
          </Link>
          <Link href="/dashboard" className="transition-colors hover:text-heading">
            工作台
          </Link>
          <Link href="/login" className="transition-colors hover:text-heading">
            登录
          </Link>
          <Link href="/signup" className="transition-colors hover:text-heading">
            注册
          </Link>
        </nav>
      </div>
    </footer>
  );
}
