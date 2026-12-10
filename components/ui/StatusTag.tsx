import React from "react";

type StatusType =
  | "idle"
  | "clean"
  | "dirty"
  | "drafting"
  | "saving"
  | "saved"
  | "done"
  | "conflict"
  | "offline"
  | "error"
  | "ai";

interface StatusTagProps {
  type: StatusType;
  label?: string;
  className?: string;
}

export function StatusTag({ type, label, className = "" }: StatusTagProps) {
  const styles: Record<StatusType, { bg: string; text: string; border: string; dot?: string; animate?: string }> = {
    idle: { bg: "bg-[#efe7da]", text: "text-[#5a534a]", border: "border-[#dfd3c0]" },
    clean: { bg: "bg-[#efe7da]", text: "text-[#5a534a]", border: "border-[#dfd3c0]" },
    dirty: { bg: "bg-[#f7ecda]", text: "text-[#8a5414]", border: "border-[#e3c89d]", dot: "bg-[#b87422]" },
    drafting: { bg: "bg-[#f6ead4]", text: "text-[#7f4e16]", border: "border-[#dfb97f]", dot: "bg-[#b87422]", animate: "animate-pulse" },
    saving: { bg: "bg-[#ebf1f6]", text: "text-[#35557a]", border: "border-[#c7d7e6]", dot: "bg-[#426a96]", animate: "animate-pulse" },
    saved: { bg: "bg-[#eaf2e9]", text: "text-[#3d5f47]", border: "border-[#c5dbc2]", dot: "bg-[#597a45]" },
    done: { bg: "bg-[#eaf2e9]", text: "text-[#3d5f47]", border: "border-[#c5dbc2]", dot: "bg-[#597a45]" },
    conflict: { bg: "bg-[#f7ecda]", text: "text-[#8a5414]", border: "border-[#e3c89d]", dot: "bg-[#b87422]" },
    offline: { bg: "bg-[#f5e8e6]", text: "text-[#8d3c30]", border: "border-[#e3c3be]", dot: "bg-[#b65d4c]" },
    error: { bg: "bg-[#f5e8e6]", text: "text-[#8d3c30]", border: "border-[#e3c3be]", dot: "bg-[#b65d4c]" },
    ai: { bg: "bg-[#f6ead4]", text: "text-[#7f4e16]", border: "border-[#dfb97f]", dot: "bg-[#b87422]" },
  };

  const current = styles[type];
  const defaultLabels: Record<StatusType, string> = {
    idle: "就绪",
    clean: "已同步",
    dirty: "未保存",
    drafting: "正在生成",
    saving: "正在保存",
    saved: "已保存",
    done: "已完成",
    conflict: "版本冲突",
    offline: "离线",
    error: "需要处理",
    ai: "写作辅助",
  };

  return (
    <span className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-semibold tracking-wide border transition ${current.bg} ${current.text} ${current.border} ${className}`}>
      {current.dot && (
        <span className={`h-1.5 w-1.5 rounded-full ${current.dot} ${current.animate || ""}`} />
      )}
      {label || defaultLabels[type]}
    </span>
  );
}
