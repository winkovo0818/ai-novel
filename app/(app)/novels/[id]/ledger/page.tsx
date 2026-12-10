import { notFound, redirect } from "next/navigation";

import { canAccessOwnerResource } from "@/lib/auth/ownership";
import { getRequiredUserId } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { CreationLedgerClient } from "./_components/CreationLedgerClient";

interface PageProps {
  params: Promise<{ id: string }>;
}

export const dynamic = "force-dynamic";

export default async function NovelLedgerPage({ params }: PageProps) {
  const { id } = await params;

  let userId: string;
  try {
    userId = await getRequiredUserId();
  } catch {
    redirect("/login");
  }

  const novel = await prisma.novel.findUnique({
    where: { id },
    select: { id: true, title: true, user_id: true, deleted_at: true },
  });

  if (!novel || novel.deleted_at || !canAccessOwnerResource(novel.user_id, userId)) {
    notFound();
  }

  return <CreationLedgerClient novelId={novel.id} initialTitle={novel.title} />;
}
