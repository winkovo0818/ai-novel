import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { canAccessOwnerResource } from "@/lib/auth/ownership";
import { getRequiredUserId } from "@/lib/auth/session";
import { prisma } from "@/lib/db";

import { NovelArchiveNav } from "./_components/NovelArchiveNav";

interface LayoutProps {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}

const GENRE_MAIN_MAP: Record<string, string> = {
  web: "网文",
  literary: "严肃文学",
  script: "剧本",
  fanfic: "同人",
  shortstory: "短篇集",
};

export default async function NovelShellLayout({ children, params }: LayoutProps) {
  const { id } = await params;

  let userId: string;
  try {
    userId = await getRequiredUserId();
  } catch {
    redirect("/login");
  }

  const novel = await prisma.novel.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      user_id: true,
      deleted_at: true,
      profile: true,
    },
  });

  if (!novel || novel.deleted_at || !canAccessOwnerResource(novel.user_id, userId)) {
    notFound();
  }

  const profile =
    typeof novel.profile === "object" && novel.profile !== null
      ? (novel.profile as { genre_main?: unknown; genre_sub?: unknown })
      : null;
  const genreMain =
    typeof profile?.genre_main === "string"
      ? (GENRE_MAIN_MAP[profile.genre_main] ?? "文学作品")
      : "文学作品";
  const genreSub = typeof profile?.genre_sub === "string" ? profile.genre_sub.trim() : "";

  return (
    <div className="flex-1 overflow-y-auto bg-background custom-scrollbar [scrollbar-gutter:stable]">
      <header className="sticky top-0 z-20 bg-background/95 backdrop-blur-md border-b border-border-subtle">
        <div className="max-w-7xl mx-auto px-6 md:px-10 lg:px-12 pt-4">
          <div className="flex items-center justify-between gap-4 pb-3 min-h-[40px]">
            <div className="flex items-center gap-2.5 min-w-0 text-sm">
              <Link
                href="/novels"
                className="text-text-muted hover:text-accent transition-colors shrink-0 font-medium"
              >
                我的书架
              </Link>
              <span aria-hidden="true" className="text-border-strong shrink-0">/</span>
              <Link
                href={`/novels/${novel.id}`}
                className="font-serif text-lg font-semibold text-heading hover:text-accent transition-colors truncate"
              >
                {novel.title}
              </Link>
              <span className="hidden sm:inline-flex items-center rounded-full border border-border-subtle bg-paper-soft px-2.5 py-0.5 text-[11px] font-medium text-text-secondary shrink-0">
                {genreMain}
                {genreSub ? ` · ${genreSub}` : ""}
              </span>
            </div>

            <Link
              href={`/editor/${novel.id}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-border-strong/75 bg-surface px-3.5 py-1.5 text-xs font-semibold text-heading hover:border-accent-bright hover:text-accent transition shrink-0"
            >
              <svg aria-hidden="true" className="w-3.5 h-3.5 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
              专业编辑器
            </Link>
          </div>

          <NovelArchiveNav novelId={novel.id} />
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-6 md:px-10 lg:px-12 pt-7 pb-32">
        {children}
      </div>
    </div>
  );
}
