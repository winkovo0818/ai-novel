import Link from "next/link";

export function NoBible({ novelId, title, hint }: { novelId: string; title: string; hint: string }) {
  return (
    <div className="py-10">
      <div className="max-w-2xl mx-auto card bg-surface text-center py-16">
        <h2 className="text-xl font-serif font-semibold text-heading mb-2">{title}</h2>
        <p className="text-sm text-text-secondary mb-6">
          这本书还没有 Bible，需要先完成创建流程才能{hint}。
        </p>
        <Link href={`/novels/${novelId}`} className="btn-primary inline-flex">
          返回项目页
        </Link>
      </div>
    </div>
  );
}
