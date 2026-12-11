"use client";

import { PageHeader } from "@/components/ui/PageHeader";
import { LoadingState, EmptyState } from "@/components/ui/StatusStates";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { ModelsTabs } from "./_components/ModelsTabs";
import { useModelAdmin } from "@/lib/hooks/useModelAdmin";

interface LlmModel {
  id: string;
  name: string;
  provider: string;
  base_url: string;
  api_key: string;
  model: string;
  is_default: boolean;
  is_enabled: boolean;
}

const emptyForm: LlmModel = { id: "", name: "", provider: "deepseek", base_url: "https://api.deepseek.com/v1", api_key: "", model: "deepseek-chat", is_default: true, is_enabled: true };

export default function ModelsPage() {
  const confirm = useConfirm();
  const admin = useModelAdmin<LlmModel>("/api/llm-models", emptyForm, confirm);

  if (admin.forbidden) {
    return (
      <div className="flex-1 overflow-y-auto bg-background custom-scrollbar">
        <div className="p-8 md:p-12 lg:p-16 max-w-3xl mx-auto min-h-full pb-24">
          <PageHeader
            title="模型基础设施"
            description="该模块仅对管理员开放。"
          />
          <div className="card bg-surface mt-8 border-[#b65d4c]/30 p-8 text-center">
             <div className="h-16 w-16 bg-[#f9efec] rounded-[22px] flex items-center justify-center text-[#8d3c30] mx-auto mb-6">
                <svg aria-hidden="true" className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
             </div>
             <h3 className="text-xl font-bold text-text-primary mb-2">访问权限不足</h3>
             <p className="text-text-secondary max-w-sm mx-auto">
              当前账号没有访问 LLM 模型配置的权限。请联系系统管理员进行授权。
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-background custom-scrollbar">
      <div className="p-8 md:p-12 lg:p-16 max-w-6xl mx-auto min-h-full pb-32">
        <PageHeader
          title="Chat 模型配置"
          description="管理 Chat Completion 供应商、模型 ID、API 端点和默认路由。支持 DeepSeek、OpenAI 及兼容 API。"
          actions={
            <button
              onClick={() => (admin.showForm ? admin.handleCancelForm() : admin.setShowForm(true))}
              className={admin.showForm ? "btn-secondary rounded-xl" : "btn-primary rounded-xl px-6"}
            >
              <div className="flex items-center gap-2">
                {admin.showForm ? (
                  <>取消操作</>
                ) : (
                  <>
                    <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                    </svg>
                    新增模型配置
                  </>
                )}
              </div>
            </button>
          }
        />

        <ModelsTabs />

        {admin.showForm && (
          <div className="mt-10">
            <form onSubmit={admin.handleSubmit} className="card bg-surface border-accent/25 p-8 rounded-[22px]">
              <div className="flex items-center gap-4 mb-8 border-b border-border-subtle pb-6">
                 <div className="h-10 w-10 rounded-2xl bg-accent/10 border border-accent/20 flex items-center justify-center text-accent">
                    <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z" />
                    </svg>
                 </div>
                 <div className="flex flex-col">
                    <h3 className="text-xl font-bold text-text-primary">
                      {admin.editingId ? "编辑模型配置" : "新增模型配置"}
                    </h3>
                    <span className="text-[11px] font-medium text-text-dim">节点配置</span>
                 </div>
              </div>

              <div className="grid gap-8 md:grid-cols-2">
                <div className="grid gap-3">
                  <label className="text-[11px] font-bold tracking-[0.12em] text-text-dim">节点名称</label>
                  <input required value={admin.form.name} onChange={(e) => admin.setForm({ ...admin.form, name: e.target.value })} className="input-base" placeholder="例如：DEEPSEEK_PRO_NODE" />
                </div>
                <div className="grid gap-3">
                  <label className="text-[11px] font-bold tracking-[0.12em] text-text-dim">模型标识</label>
                  <input required value={admin.form.model} onChange={(e) => admin.setForm({ ...admin.form, model: e.target.value })} className="input-base" placeholder="deepseek-chat" />
                </div>
                <div className="grid gap-3">
                  <label className="text-[11px] font-bold tracking-[0.12em] text-text-dim">供应商</label>
                  <input required value={admin.form.provider} onChange={(e) => admin.setForm({ ...admin.form, provider: e.target.value })} className="input-base" placeholder="deepseek" />
                </div>
                <div className="grid gap-3">
                  <label className="text-[11px] font-bold tracking-[0.12em] text-text-dim">API 端点</label>
                  <input required value={admin.form.base_url} onChange={(e) => admin.setForm({ ...admin.form, base_url: e.target.value })} className="input-base" placeholder="https://api.deepseek.com/v1" />
                </div>
                <div className="md:col-span-2 grid gap-3">
                  <label className="text-[11px] font-bold tracking-[0.12em] text-text-dim">访问令牌</label>
                  <input required type="password" value={admin.form.api_key} onChange={(e) => admin.setForm({ ...admin.form, api_key: e.target.value })} className="input-base" placeholder="sk-••••••••••••••••••••••••" />
                </div>
                <div className="md:col-span-2 flex items-center gap-4 p-5 bg-paper-soft rounded-2xl border border-border-subtle">
                  <input type="checkbox" id="is_default" checked={admin.form.is_default} onChange={(e) => admin.setForm({ ...admin.form, is_default: e.target.checked })} className="h-5 w-5 border-border-strong rounded-lg text-accent focus:ring-accent/20" />
                  <div className="flex flex-col">
                    <label htmlFor="is_default" className="text-sm font-bold text-text-primary">设为默认 Chat 模型</label>
                    <p className="text-[11px] text-text-muted mt-0.5">勾选后，新生成任务会优先使用此配置。</p>
                  </div>
                </div>
              </div>

              {admin.error && (
                <div className="mt-8 p-4 bg-[#f9efec] border border-[#b65d4c]/30 rounded-2xl flex items-center gap-3">
                   <div className="h-2 w-2 rounded-full bg-[#b65d4c]" />
                   <p className="text-[12px] font-bold text-[#8d3c30]">配置保存失败: {admin.error}</p>
                </div>
              )}

              <div className="mt-10 pt-8 border-t border-border-subtle flex gap-4">
                <button type="submit" className="btn-primary px-10 py-3 rounded-2xl active:scale-95 transition">
                  {admin.editingId ? "保存配置更改" : "保存新配置"}
                </button>
                <button type="button" onClick={admin.handleCancelForm} className="btn-secondary px-8 py-3 rounded-2xl">取消</button>
              </div>
            </form>
          </div>
        )}

        <div className="mt-12">
          {admin.loading ? (
            <div className="py-20">
              <LoadingState message="正在加载模型配置…" />
            </div>
          ) : admin.models.length === 0 ? (
            <EmptyState
              title="尚未配置 Chat 模型"
              description="请添加一个 OpenAI、DeepSeek 或兼容 API 的 Chat 模型配置。"
              icon={
                <div className="h-24 w-24 bg-surface rounded-[22px] flex items-center justify-center border border-border-subtle relative overflow-hidden group">
                  <div className="absolute inset-0 bg-accent/5 group-hover:scale-150 transition-transform duration-300" />
                  <svg aria-hidden="true" className="w-10 h-10 text-accent relative z-10 opacity-40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 002-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                  </svg>
                </div>
              }
              action={
                <button onClick={() => admin.setShowForm(true)} className="btn-primary h-12 px-12 text-sm rounded-2xl">
                  添加首个配置
                </button>
              }
            />
          ) : (
            <div className="grid gap-5">
              {admin.models.map((model) => (
                <div key={model.id} className="card bg-surface p-7 rounded-[22px] border border-border-subtle hover:border-accent-bright/45 transition duration-300 group flex flex-col md:flex-row md:items-center justify-between gap-8">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3.5 mb-4">
                      <div className={`h-2.5 w-2.5 rounded-full ${model.is_enabled ? "bg-[#597a45]" : "bg-border-strong"} transition`} />
                      <h3 className="text-xl font-bold text-text-primary truncate group-hover:text-accent transition-colors">{model.name}</h3>
                      {model.is_default && (
                        <span className="px-2.5 py-1 bg-accent/12 text-accent border border-accent/25 text-[10px] font-bold rounded-lg tracking-wider">默认节点</span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-y-3 gap-x-6 text-[11px] font-semibold text-text-dim">
                      <span className="flex items-center gap-2 bg-paper-soft px-3 py-1.5 rounded-xl border border-border-subtle">
                        <svg aria-hidden="true" className="w-3.5 h-3.5 text-accent/80" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 002-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                        </svg>
                        {model.provider} · {model.model}
                      </span>
                      <span className="flex items-center gap-2 truncate max-w-[340px]">
                        <svg aria-hidden="true" className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                        </svg>
                        {model.base_url}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 border-t md:border-t-0 pt-6 md:pt-0 border-border-subtle">
                    <button onClick={() => admin.handleStartEdit(model)} className="btn-secondary !px-5 !py-2.5 text-[11px] rounded-xl font-bold">
                      编辑配置
                    </button>
                    <button
                      onClick={() => admin.handleToggleEnabled(model)}
                      className={`px-5 py-2.5 text-[11px] font-bold rounded-xl border transition duration-300 ${
                        model.is_enabled
                          ? "bg-paper-soft border-border-strong text-text-secondary hover:bg-secondary hover:text-text-primary"
                          : "bg-[#eef4ea] border-[#597a45]/30 text-[#3d5f47] hover:bg-[#e5efe0]"
                      }`}
                    >
                      {model.is_enabled ? "设为离线" : "恢复在线"}
                    </button>
                    <button onClick={() => admin.handleDelete(model.id, model.name)} className="p-2.5 text-text-dim hover:text-[#8d3c30] hover:bg-[#f9efec] rounded-xl transition group/del" aria-label={`删除 ${model.name}`}>
                      <svg aria-hidden="true" className="w-5 h-5 group-hover/del:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
