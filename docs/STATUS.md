# AI Novel — 项目状态

> 最近更新：2026-12-10 · 完成 L1–L3 一句话全自动写书 Loop、创作手账验收与自愈优化，以及暖纸典藏 UI 体系与持久化零抖动作品壳层。
> 本文件是 PROGRESS / AUDIT / TASKS 三份历史状态文档的合并版本，是当前**唯一**的项目状态来源。
> 战略路线见 `docs/ROADMAP_2_4_8_WEEKS.md`，战术任务单见 `docs/IMPLEMENTATION_TASKS.md`，阶段 3 之后的 phase 决策见 `docs/phases/`，每次任务后的体检报告见 `docs/HEALTH.md`，真实产品标准的审阅见 `docs/PROJECT_REVIEW_REPORT.md`。

---

## 2026-10-01 修复交付

章节 PATCH 和恢复使用数据库版本条件防止并发覆盖。AI 写入会检查版本和执行权，在同一事务提交正文、状态、任务进度及后处理任务；已有正文保留。启动/恢复服务由 Web 与数据库 CLI 共用。

队列取任务在数据库锁内执行并发上限检查，增加心跳、取消信号和提交前执行权检查。回收期限同时考虑任务类型预算，避免默认五分钟 TTL 误回收二十分钟的生成任务。

质量门在落库前执行；最终修订再次审校，审校异常和 major/critical 冲突不再放行。短段落保留，索引替换原子提交，检索排除当前及未来章节，重写时避免使用可能包含后续剧情的汇总摘要。调用费用按用户、作品及任务记录，报价可配置。

本地文件 CLI 接入统一 Bible schema、章节生成管线、质量门和状态校验，恢复参数及成本上限接通，文件写入使用原子替换与互斥锁。生产登录修复 CSP nonce 与静态 HTML 不匹配，作品详情新增加载边界，节拍按钮接通。Docker standalone 构建及 pgvector 数据库可启动。

自动化验收使用 mock 模型，不代表真实小说质量已提升；后续仍需真实长篇样本和人工评审。费用上限属于估价控制；供应商实际计费和单次调用超额另行核对。详细证据及剩余风险见 HEALTH.md。

## 持续连载交付（2026-10-01）

详情页及数据库 CLI 支持 `continuous`：不预设完结章数，默认每批规划 10 章（最多 20），写完后依据最新剧情状态再次规划。新卷按 80 章切分，章节校验取消 1000 章和 20 卷限制。启动 HTTP 请求仅持久化 run 与 `plan_outline` job，规划结果及下一个任务在同一事务提交，暂停后恢复会重新检查大纲覆盖范围。

worker 启动及定期扫描会修复缺失的任务链；重试耗尽标记失败，数据库暂时失联时退避重试，空闲轮询不累积 AbortSignal 监听器。规划中可暂停，已暂停任务可提高累计预算后恢复。连载必须启用质量检查点及明确预算策略（累计上限或显式不限任务累计预算），已有正文不自动覆盖。生成任务只读取最近 20 章历史正文（未来正文仍保留用于已有内容保护），规划提示只注入最近 20 条大纲和有界剧情状态。

本轮验收覆盖真实本地数据库上的第 81 章、新卷、并发恢复、任务链修复、失败复核及下一批规划；模型使用 mock。尚未验证数百章真实生成质量与连续多日运行。长期记忆拆表与卷级剧情规划已交付。日预算调度、运行提醒与百章验收入口已接入，见 `docs/IMPL_AUTO_NOVEL_GENERATION_M1-M3.md` 的持续连载章节。

## 长期记忆与卷规划交付（2026-10-01）

新增独立事实、记忆检查点、章节大纲和卷计划四张表。事实保留有效章节范围、来源正文 ID 与版本；自动续写按章节读取有界事实，并额外召回卷计划指定的旧线索。旧事件不会随短时间线裁剪而消失。正文、Bible、记忆、任务进度和后续任务同一事务提交。相关正文改动或历史快照不可用时，规划与续写暂停待审。

卷计划包含目标、冲突、人物变化、高潮、阶段结果、后续钩子和线索回收期限，注入大纲、作者、审校与修订。计划按卷保存，重试复用，并发提交保留先保存的结果。期限已到但尚未回收的线索阻止自动定稿。详情页显示阶段目标和期限，所有者可通过 `story-memory` API 读取事实来源。

旧作品按需回填，也可运行 `npm run memory:backfill` 预览，指定 `--apply` 才写入。迁移只在本地独立测试库应用。Bible 完整 JSON 仍保留兼容编辑器；不能将本次拆表理解为已消除所有存储增长。回填也不能恢复旧版本已丢失的历史。

## 预算、唤醒和提醒交付（2026-10-02）

任务每日预算按北京时间零点重置。账户日/月费用或调用数配额耗尽后，任务记录 `pause_reason` / `resume_after`，队列记录 `available_at`；资源等待不消耗重试次数。worker 定期唤醒到期任务，并使用版本条件保护人工暂停、取消和并发恢复。人工暂停、累计预算及待审草稿不自动继续。配置可显式选择 `unlimited_budget`，每日和账户配额仍有效；`stop_after_chapter` 可用于限定验收样本。

书架显示待审、失败、累计预算及长时间无进展的站内提醒；确认提醒不恢复任务，重复扫描不重复提醒。提供所有者限定的 `/api/generation-alerts`，Prometheus 及 Grafana 规则包含待处理提醒数。没有发送外部消息。

`eval:serial` 默认只预览，显式执行时创建独立作品、使用真实管线、每步导出正文和报告。此次沿用数据库默认 `deepseek-v4-flash`，第 1 章通过，第 2 章因状态变更 16 条超过 15 条上限而保留待审草稿；未完成百章验收。模型记录中的占位默认配置在独立验收库修正，失败摘要已补跑。累计估价约 0.202034 元，非供应商账单。真实样本保存在本地 `artifacts/serial-agent/0c60a65f-91c1-4f33-be70-0e233ce35d19/`，未修改或迁移远程数据库。

## 审稿快照与离线校准（2026-12-03）

自动连载为每次 Judge 评审保存当时的输入、悬置线索和判定结果。同一章的重试可以按快照 ID 对应到具体稿件。连载报告按运行导出快照，离线工具对照人工标注分别统计不同阈值下的误拦与漏判。参见[校准说明](evals/judge-calibration.md)。

真实模型已完成四轮各 30 章的连载实测，期间有审稿和恢复干预。第四轮 Judge 使用 `shadow` 记录分数。当时用第 30 章的最终账本复判第三轮七个标注章，有三章与人工评价方向一致。七份旧标签缺少同期快照，新工具将它们计为未知。百章、跨卷成稿质量和连续多日运行仍待验证。[四轮实测汇总](evals/serial-valid4-2026-10.md)

## 一、当前实测验证基线

| 命令                          | 结果                                                                                                          |
|-----------------------------|-------------------------------------------------------------------------------------------------------------|
| `npm run typecheck`         | ✅ 通过                                                                                                        |
| `npm run lint` (`eslint .`) | ✅ 0 errors，6 条已有 warning |
| `npm run test` (Vitest)     | ✅ 通过，**163 files / 1444 tests**（`scripts/docs-check.ts` 在 verify 链路防数字漂移） |
| `npm run build`             | ✅ 通过                                                            |
| `tests/e2e/` (Playwright) | ✅ 13 条通过（12 条产品用例 + 真实登录 setup），含持续连载配置/规划暂停/预算调整/恢复/取消及卷进度展示，生产构建、每例独立账号 |
| coverage（v8）                | ✅ 已生成报告 + **CI 门禁**（thresholds: lines/statements 68 · functions 93 · branches 83，当前 lines 86.54 / functions 95.29 / branches 85.78）                                                                                  |
| 代码规模                     | 66 个 API route · 31 个 page.tsx · 36 条 Prisma migration · 30 个 Prisma model                                                                  |

`.github/workflows/ci.yml` 现有两个 job：`verify`（lint/typecheck/test/build）+ `e2e`（pgvector postgres + LLM_MOCK + playwright + 失败上传 trace）。

> 累计 migration（36 条），关键的近期迁移：
> - `20261210000000_optimize_memory_and_retrieval_indexes` — `StoryMemoryRecord.entity_refs` GIN 索引与 `MemoryChunk.text` `pg_trgm` GIN 索引。
> - `20261204000000_add_background_job_priority` — `BackgroundJob` 优先级列与队列索引，支撑同书后处理优先与多书并发。
> - `20261203000000_add_judge_snapshots` — 保存审稿输入、评分和模拟拦截结果。
> - `20261002000000_add_generation_budget_scheduling` — 任务每日费用、资源等待时间、队列可执行时间及提醒
> - `20261001000000_add_story_memory_and_volume_plans` — 事实版本、记忆检查点、独立大纲和卷计划
> - `20260511010000_add_embedding_models` — `EmbeddingModel` 表 + `(provider, model)` 唯一约束（Phase B）
> - `20260511020000_add_chapter_dirty_flags` — `ChapterDraft.summary_dirty / index_dirty` + 双索引 + 历史数据 backfill（M3.1，2026-05-11 晚）
> - `20260512000000_add_draft_sessions` — `DraftSession` 表（UX3 SSE 续传，2026-05-12）
> - `20260514010000_add_moderation_audit` — `ModerationAudit` 审核决策元数据、人工复核状态与 24h / 队列指标基础（不存原文）
> - `20260515010000_add_authjs_tables` — Auth.js `User` / `Account` / `Session` / `VerificationToken` 本地身份表
>
> 上线前需要 `npx prisma migrate deploy`，生产环境还必须配置 `AUTH_SECRET`。

---

## 二、模块完成度

| 模块                    | 状态 |    完成度 | 说明                                                                                     |
|-----------------------|----|-------:|----------------------------------------------------------------------------------------|
| Onboarding 5 步开书      | ✅  | 80-88% | 闭环可用；跳过 / 中断恢复 / 重复 finalize 仍待打磨                                                      |
| 多章节编辑器 MVP            | ✅  | 86-91% | 多章节、保存、AI 起草、删除、版本恢复 + diff、Critic、State Diff、retrieval 可视化、乐观锁、导出中心已实现             |
| 账号与 Ownership         | ✅  | 70-80% | Auth.js credentials + middleware + 应用层 ownership；RLS 已禁用                              |
| **DB-驱动权限**           | ✅  | 80-85% | **Phase A（2026-05-10）**：`user_roles` 多对多表 + `/admin/users` 页 + grant/revoke API；env allowlist 永久兜底 |
| LLM 基础设施              | ✅  | 78-85% | client / stream / mock / 加密 key / 用量 / 配额覆盖完整                                          |
| **Embedding 基础设施**    | ✅  | 80-85% | **Phase B（2026-05-11）**：`embedding_models` 表 + `/models/embeddings` 页 + DB→env fallback；维度严格 1024 |
| 内容审核                  | 🟡 | 78-85% | 关键词 + LLM + `MODERATION_FAILURE_MODE` 策略化；`ModerationAudit` 持久化 + 后台复核队列 + TTL cron 已闭环 |
| 长篇记忆 L1/L2            | 🟡 | 65-75% | Bible / Story State / 章节摘要 / 卷摘要 / 全书摘要 / state diff / 级联刷新已实现；dirty 检测仍粗              |
| RAG / MemoryChunk     | 🟡 | 65-75% | pgvector + HNSW + 混合检索已落地；M3.4 命中片段对用户可见；索引失败可观测性、召回评估未生产化                            |
| 多 Agent 协作            | 🟡 | 55-65% | 编辑器支持节拍起草和候选稿审校。连载 worker 可根据 Critic 的问题自动修订，质量检查失败时按检查点配置转入待审 |
| 工程验证                  | ✅  | 80-85% | lint/typecheck/test/build 都过                                                           |
| CI/CD                 | 🟡 | 65-75% | verify、E2E 和 coverage 门禁已接；生产部署仍需配置                                                      |
| 产品化能力                 | 🟡 | 77-83% | 候选稿、项目层信息架构、Dashboard、生成历史、版本恢复 + diff、独立导出中心、四格式导出、retrieval 命中可视化、UI 降噪 + 设计刷新、乐观锁、核心编辑器交互布线测试均已落地；发布前仍缺部分 E2E |
| **UI 设计语言**           | ✅  | 85-90% | **2026-05-11 一次性刷新**：tokens（颜色 / 阴影 / 字体节奏）+ 6 大页面层级（auth / onboarding / workspace / 详情 / 编辑器）一致采用；新增 SectionCard / StatCard 原语 |

---

## 三、已完成主要能力

### Onboarding（D-01 ~ D-04）
- `/new` 5 步 Wizard（基础信息 → logline → 反向追问 → Bible SSE → Review）
- `partial-json` 增量解析 + 解析失败 fallback
- 重摆限制 ≤3 次
- Finalize 创建 Novel + BibleDraft（事务化、`session_id` 唯一约束保证幂等）

### 项目层信息架构（M1.1 / M1.2 / M2.1 / M2.3 / M2.4 - 2026-05-10）
- **`/dashboard`（M2.4）**：登录后默认入口，最近编辑 / 待继续章节 / 最近 AI 调用 / 月度用量 / 失败 jobs / "下一步建议" 卡
- `/novels/:id` 详情页：进度 / Bible 状态 / 最近编辑章节 / 5 个入口卡 / 最近章节列表
- `/novels/:id/characters` 角色管理页（左名单 + 右编辑器，含 schema 全字段）
- `/novels/:id/world` 世界观页（背景 / 规则 / 地理 / 势力，与 schema min/max 对齐）
- `/novels/:id/outline` 大纲页（按卷分组、起草状态徽章、深链入编辑器）
- **`/novels/:id/chapters`（M2.1）**：按卷分组的章节管理表，按状态/摘要/索引筛选，行内"重新刷新"按钮
- **`/novels/:id/history`（M2.3）**：最近 100 次 AI 调用，按 agent/status 筛选，详情抽屉展示路由/模型/Token/耗时/费用
- 共享 `useBibleEdit` hook + `SaveBar` 组件
- NovelCard 改指向项目详情页
- Sidebar 加入"工作台"入口

### 多章节编辑器（D-05 ~ D-15 + M1.3 + M1.5 + M2.2 + M2.5）
- `/editor/[novelId]` 章节切换、自动保存、Ctrl/Cmd+S、章节状态切换
- 支持 `?chapter=N` query 直达指定章节
- **AI 起草改候选稿流（M1.3）**：流式不再覆盖正文，候选面板 4 个动作（覆盖 / 追加 / 插入光标 / 放弃），critic 内嵌为警告，覆盖前自动存版本
- **目标字数 + 最近保存时间（M1.5）**：toolbar 显示 `X / Y 字 · NN%`、`保存于 X 分钟前`
- **Beat Sheet 接入主流程（M2.2）**：AIPanel 内可生成节拍 → 编辑节拍 → 基于节拍起草，复用候选稿流
- **JobsBadge 展开面板 + 单 job 重试（M2.5）**：点击徽章查看最近 20 个任务，失败可点重试（POST `/jobs/:jobId/retry`）
- **Retrieval 状态显示（M2.5）**：候选稿面板顶部显示"未召回记忆 / 检索失败"提示
- 章节删除、版本历史、autosave 与版本解耦（source=autosave/manual/ai/status_change）
- Bible 编辑器（角色 / 世界规则 / 章节大纲）— 编辑器侧栏快速查看，主编辑入口已迁至独立页面
- State Diff 生成 / 确认 / 回写 Bible
- Chapter Context Builder（Bible + 摘要 + state + retrieved memories）
- 分层摘要（VolumeSummary / NovelSummary）+ 改稿后级联刷新
- MemoryChunk + pgvector + HNSW 混合检索

### UI 一致性（M1.4 - 2026-05-10）
- ConfirmProvider 提到 `(app)/layout.tsx` 全局
- 全仓 `window.confirm` 清零

### 长篇可靠性 + 版本 + 导出（阶段 3，2026-05-10）

> 优先级在阶段开工时重排为：版本恢复 → 导出中心 → retrieval 可视化 → UI 降噪 → 乐观锁。M3.1（dirty 字段）按 ROADMAP 原计划暂缓。

- **章节版本恢复 + diff（M3.2）**：`POST /api/chapters/:id/versions/:versionId/restore` 在事务里先把当前正文存为 manual 版本（同 hash 时跳过）再覆盖 draft，restore 行也参与乐观锁的 version 自增；`VersionsModal` 升级为可操作的历史面板，每行有"与当前对比"打开 `components/ui/DiffView`（按行 diff，超过 8 行未变的段折叠为"省略 N 行"）和"恢复此版本"（带 ConfirmDialog 警告）；恢复后 hook 通过 `applyRestoredChapter` 同步本地状态而不是整页刷新。
- **四格式导出（M3.3）**：`lib/export/formatNovel` 在 markdown / txt 之上扩出 `formatAsDocx`（用 `docx` 包，每个章节是 HEADING_1 + 每行一个 Paragraph 保留硬换行）和 `formatAsEpub`（用 `epub-gen-memory`，每行 `<p>` HTML 转义，作者缺省时填"佚名"）；`formatNovel` 改为 async 返回 `string | ArrayBuffer`；`/api/novels/:id/export` 接受 `format=docx|epub`，并支持 `range=1-10` / `1,3,5-8` 与 `include_bible=true`；导出中心页提供章节范围输入和 Bible 附录开关；编辑器 `ExportMenu` 统一跳转导出中心；测试覆盖 ZIP 头 `PK` 字节、空章节稳健、disposition 文件名、range 筛选、非法参数和 Bible 附录。
- **Retrieval 可视化（M3.4）**：draft SSE 在第一个 `chapter_delta` 之前推送 `event: retrieval` 携带 `{status, error?, memories: [{source, reason, score, text}]}`，每条 text 截断到 200 字 + 省略号；`useChapterEditor` 解析后把命中片段交给 `CandidatePanel`，渲染为可折叠的"已引用 N 条历史记忆"区块（source / 三位小数相似度 / reason / 截断片段）；`retrieval_status` 在 `done` 事件里保留以兼容旧客户端。
- **UI 降噪（M3.5）**：编辑界面减去 26 行装饰性 chrome —— 标题上方的 `Unit XX · Manuscript Draft` chip 行去掉、placeholder 由"在此处镌刻章节标题..."改为"章节标题"、"正在创作" eyebrow 删除、StatusTag 闲时不渲染、pendingStateDiff 收成琥珀小圆点图标、画布底部"云端同步协议已激活"+ 重复字数行整段移除、CandidatePanel 检索块绿色降为中性 secondary；候选稿"sim"前缀去掉只留数字。
- **章节乐观锁（M3.6）**：`ChapterDraft.version Int @default(0)` 计数器，PATCH 与 restore 都自增；`UpdateChapterDraftRequestSchema` 新增 `expected_version`，不匹配时返回 `409 CHAPTER_VERSION_CONFLICT` 并把最新行同时回吐；`useChapterEditor` 维护 `chapterVersion`，autosave / manual / ai / target_words 四条 PATCH 路径全部带 expected_version；命中 409 后存 `conflictChapter`，编辑器在工具栏下方渲染琥珀色冲突横幅（"加载最新" / "暂不处理"），本地正文保留以便复制。候选稿应用前的快照保存改走 `persistChapter("manual")` 避免与紧随的 ai PATCH 自我冲突。

### Phase A — DB-驱动权限（2026-05-10）

> 决策记录：`docs/phases/PHASE-A-PERMISSIONS-CONTEXT.md`

- **`UserRole` 多对多表**：`(user_id, role)` 复合主键 + `granted_by` + `created_at`；`role` 是字符串字段，Phase A 只填 `'admin'`，后续 phase 加 `'embedding_admin'` 等不动 schema。
- **`checkAdmin()` 改为 DB-then-env**：`lib/auth/admin.ts:36-48` 先查 `user_roles`，未命中或 DB 抛错时 fallback 到 `ADMIN_USER_IDS` / `ADMIN_EMAILS` env。env 永久兜底，应对 DB 删空 / 最后一个 admin 误删的死锁场景。
- **`/admin/users` 管理页**：列出本地 Auth.js `User` 表 + 当前 roles + grant/revoke 按钮；403 网关页风格与 `/models` 一致。
- **REST API（admin-only）**：`GET /api/admin/users` 列表（含 roles）、`POST /api/admin/users/:id/roles` 授权、`DELETE /api/admin/users/:id/roles/:role` 收回。Role allowlist 当前只接受 `'admin'`。
- **无 service-role auth 依赖**：用户列表与角色校验都走本地 Prisma 表；不再需要 `SUPABASE_SERVICE_ROLE_KEY`。
- **零自我保护护栏**：admin 可以撤回自己 / 删到 0 个 admin（依赖 env fallback 兑底）。无 `role_changes` 审计表（个人项目当前不需要）。

### Phase B — Embedding 配置入 UI（2026-05-11）

> 决策记录：`docs/phases/PHASE-B-EMBEDDINGS-CONTEXT.md`

- **`EmbeddingModel` 表**：与 `LlmModel` 平行字段集 + 新增 `dim Int` 字段（默认 1024）。`(provider, model)` 唯一约束。
- **维度严格 1024**：`lib/validation/embeddingModel.ts` 的 zod schema 拒绝 dim ≠ 1024，提示 "需要单独迁移脚本"。原因：`MemoryChunk.embedding` 是 `vector(1024)`，混维度会让旧 chunk 失效。换其他维度的迁移流程留 backlog。
- **`createEmbeddings` 改为 DB-then-env**：`lib/llm/embeddings.ts` 先查 `is_default=true && is_enabled=true` 的行（解密 api_key 后用），未命中或 DB 抛错时 fallback 到 `EDGEFN_API_KEY` / `EDGEFN_BASE_URL` env。两个 caller（`lib/agent/chunking.ts` 写入、`lib/agent/retrieval.ts` 读取）签名不变。
- **多配置 + 全局唯一 default**：与 LlmModel 相似的 `is_default + is_enabled` 模式，但 `is_default=true` 时 unset 所有其他行（不分 provider），因为 runtime 只挑一个 default。
- **`/models/embeddings` 独立页**：自带"Chat 节点"返回链接。Tab 整合到 `/models` 是 backlog（避免与未提交 UI 改动冲突，决策见 PHASE-B-EMBEDDINGS-CONTEXT §B-D-05）。
- **REST API（admin-only）**：`GET/POST /api/embedding-models`、`PATCH/DELETE /api/embedding-models/:id`。AES-256-GCM 加密 + SSRF 防护 与 LlmModel 共用 helper。
- **沿用 admin role**：不引入 `embedding_admin`（schema 已支持，未来加 guard 时一行）。

### UI 设计刷新（2026-05-11）

- 一次性切换设计 token：indigo 主色提亮（`#4f46e5` → `#6366f1`）、阴影柔化、纸感背景升级、文本灰阶（`text-muted` / `text-dim`）拉开层次。
- `PageHeader` API 调整：`breadcrumb` 由 `ReactNode` 改为 `{label, href?}[]`；移除装饰性下边线条。
- 新增 `SectionCard` / `StatCard` UI 原语（Dashboard 风格布局复用）。
- 6 个页面层级一致采用：auth/landing/profile · onboarding wizard · workspace shell（dashboard / 我的书架 / 模型配置）· novel detail（含 6 个子页）· editor（client + sidebar + toolbar + AIPanel）· shared primitives。

### API（统一 jsonOk / jsonError 响应）

#### 内容创作
- `GET /api/novels` `/api/novels/:id`
- `POST /api/novels/:id/chapters`、`PATCH/DELETE /api/chapters/:id`
- `POST /api/novels/:id/chapters/draft`（SSE）
- `POST /api/novels/:id/chapters/critic`、`/outline`（Beat Sheet）
- `POST /api/chapters/:id/state-diff`、`/summarize`、`/index`
- `GET /api/chapters/:id/versions`、`POST /api/chapters/:id/versions/:versionId/restore`（M3.2）
- `POST /api/novels/:id/consistency`、`/summaries/refresh`、`/export`（md / txt / docx / epub，M3.3）、`/jobs`

#### 配置与权限（admin-only）
- `GET/POST /api/llm-models`、`PATCH/DELETE /api/llm-models/:id`
- `GET/POST /api/embedding-models`、`PATCH/DELETE /api/embedding-models/:id`（**Phase B**）
- `GET /api/admin/users`、`POST /api/admin/users/:id/roles`、`DELETE /api/admin/users/:id/roles/:role`（**Phase A**）
- `GET /api/admin/moderation-audits`、`PATCH /api/admin/moderation-audits/:id`（内容审核人工复核队列）
- `GET /api/healthz/llm`

### 安全 / 成本（S-01 ~ S-07，全部完成；Phase A 加固）
- `/api/healthz` 公开 + `/api/healthz/llm` admin-only
- AES-256-GCM 加密 LLM api_key + 脱敏返回；EmbeddingModel 沿用同一加密链路
- LLM / Embedding 模型 SSRF 防护（URL/scheme/私网 IP）共享 `validateLlmBaseUrl`
- RateLimiter 接口抽象（memory + Redis 占位），扩面 critic/state-diff/healthz_llm
- `MODERATION_FAILURE_MODE`、`QUOTA_FAILURE_MODE` 生产默认 block
- `canAccessOwnerResource` 默认拒绝空 owner；anonymous onboarding session 的 claim 流程走 `authorizeOnboardingSession` 直接 update，不再用单独的 helper
- novels/route、summaries/refresh 负向测试覆盖 401/404
- **DB-驱动 admin 权限**：`user_roles` + env 永久 fallback（Phase A）

### 工程基线（Q-01 ~ Q-10）
- `.dockerignore`、Docker/Compose 生产边界标注
- 统一 `lib/http/json.ts`，14 个 route 接入
- 关键写入 `prisma.$transaction`（章节更新+版本+pruning；finalize 含幂等）
- `BackgroundJob` 表 + `lib/jobs/queue` + `JobsBadge`，编辑器 3 处 fire-and-forget 改走 jobs API

---

## 四、待处理（按优先级）

> 详细任务拆分见 `docs/IMPLEMENTATION_TASKS.md`，每条对应到具体页面/接口/文件。

### P0 — 影响内测可用性

| 编号       | 任务                                                          | 状态                           | 来源                             |
|----------|-------------------------------------------------------------|------------------------------|--------------------------------|
| ~~P0-1~~ | ~~AI 起草改候选稿，停止直接覆盖正文~~                                      | ✅ M1.3 完成（2026-05-10）        | TASKS P-04 / ROADMAP M1.3      |
| ~~P0-2~~ | ~~项目层信息架构（小说详情页 + 角色/世界观/大纲独立页）~~                           | ✅ M1.1 + M1.2 完成（2026-05-10） | TASKS P-07 / ROADMAP M1.1-M1.2 |
| ~~P0-3~~ | ~~消灭 `app/(app)/models/page.tsx:110` 残留的 `window.confirm`~~ | ✅ M1.4 完成（2026-05-10）        | TASKS P-05 / ROADMAP M1.4      |

### P1 — 工作台与可靠性

| 编号       | 任务                                                                     | 状态                                       | 来源                        |
|----------|------------------------------------------------------------------------|------------------------------------------|---------------------------|
| ~~P1-1~~ | ~~E2E 进 CI（onboarding + editor-failure + 新增 candidate / project-shell）~~ | ✅ M2.6 完成（2026-05-10）                    | TASKS Q-03 / ROADMAP M2.6 |
| ~~P1-2~~ | ~~章节管理页（`/novels/:id/chapters`）+ 摘要/索引状态可见~~                            | ✅ M2.1 完成（2026-05-10）                    | ROADMAP M2.1 / M2.5       |
| ~~P1-3~~ | ~~Beat Sheet 接入主写作流程（`POST /chapters/outline` 已存在）~~                    | ✅ M2.2 完成（2026-05-10）                    | ROADMAP M2.2              |
| ~~P1-4~~ | ~~生成历史页 + `LlmGeneration` 表~~                                           | ✅ M2.3 完成，复用 `LlmUsage`（无新表）             | ROADMAP M2.3              |
| ~~P1-5~~ | ~~Dashboard（`/`）替换当前重定向~~                                               | ✅ M2.4 完成（2026-05-10，新 `/dashboard`）     | ROADMAP M2.4              |
| ~~P1-6~~ | ~~编辑器基础写作工具（目标字数 / 最近保存 / AI 反馈）~~                                     | ✅ M1.5 完成；AI 反馈 chip 由 M2.3 历史页替代        | TASKS P-03 / ROADMAP M1.5 |
| ~~P1-7~~ | ~~retrieval 失败显式提示 + jobs retry API~~                                   | ✅ M2.5 完成（候选稿面板 + JobsBadge 重试 + 单 job 重试 API） | TASKS L-05 / ROADMAP M2.5 / M3.1 |

### P2 — 长篇可靠性 + 版本 + 导出

| 编号       | 任务                                      | 状态                          | 来源                           |
|----------|-----------------------------------------|-----------------------------|------------------------------|
| ~~P2-1~~ | ~~章节版本恢复 API + UI（当前只有列表无 restore）~~  | ✅ M3.2 完成（2026-05-10）       | ROADMAP M3.2                 |
| ~~P2-2~~ | ~~版本 / 候选稿 diff 渲染~~                   | ✅ M3.2 完成（DiffView 接入历史 modal；候选稿 diff 暂未接） | ROADMAP M3.2                 |
| ~~P2-3~~ | ~~导出中心 v1（`/novels/:id/export`，docx/epub）~~ | 🟡 M3.3 完成 docx/epub 格式扩展，仍是 ExportMenu，独立页面未做 | TASKS P-02 后续 / ROADMAP M3.3 |
| ~~P2-4~~ | ~~长篇记忆 dirty 字段 + 改稿不立即触发，改为标脏~~     | ✅ M3.1 完成（2026-05-11 晚）：`summary_dirty / index_dirty` + PATCH 标脏 + handler 清脏 + `POST /api/novels/:id/jobs/refresh-dirty` + 章节管理页"刷新所有 dirty (N)"按钮 | TASKS L-03 续 / ROADMAP M3.1 |
| ~~P2-5~~ | ~~UI 文案降噪 + 状态四态统一~~                  | ✅ M3.5 完成（编辑界面 26 行装饰性 chrome 移除；状态四态统一组件复用情况未审计） | TASKS P-08 / ROADMAP M3.4    |
| ~~P2-6~~ | ~~多人协作前置（章节乐观锁）~~                    | ✅ M3.6 完成（version 列 + 409 + 加载最新横幅） | ROADMAP M3.5                 |

### P3 — 阶段 3 之后追加（已完成）

| 编号    | 任务                                                | 状态                           | 来源                                |
|-------|---------------------------------------------------|------------------------------|-----------------------------------|
| ~~P3-A~~ | ~~DB-驱动 admin 权限（`user_roles` + `/admin/users`）~~ | ✅ Phase A 完成（2026-05-10）     | `docs/phases/PHASE-A-PERMISSIONS-CONTEXT.md` |
| ~~P3-B~~ | ~~Embedding 配置入 UI + DB→env fallback~~           | ✅ Phase B 完成（2026-05-11）     | `docs/phases/PHASE-B-EMBEDDINGS-CONTEXT.md`  |
| ~~P3-UI~~ | ~~设计语言刷新（tokens + 6 大页面层级）~~                  | ✅ 2026-05-11 完成              | commit `6610943` 起 6 个原子 refactor commit |

### 其他遗留小项
（已清空）

### 阶段 3 后续已完成（2026-05-11 末批）
- ✅ **Tab 整合 `/models` ↔ `/models/embeddings`**：commit `98dcdcd` 加 `ModelsTabs` 共享 nav
- ✅ **候选稿 vs 正文 diff**：commit `9cbe39b`，DiffView 接入 `CandidatePanel`
- ✅ **编辑器字号切换（M3.4.4）**：commit `7508714`，small / medium / large 三档
- ✅ **状态四态统一组件审计**：commit `ce9aa9c`，新增 `GeneratingState` + `StatusStates` 跨 6 页面统一
- ✅ **rateLimit Upstash adapter + healthz 子系统探针**：commit `a76af3c`
- ✅ **生产响应头基线**：commit `2ed876b`
- ✅ **onboarding routes 负向 ownership 测试**：questions / loglines / bible 各加 5-6 个测试（401 / 404 / 400 INVALID_INPUT / 429 RATE_LIMITED / 429 QUOTA / REGEN_LIMIT / MODERATION_BLOCKED），原 finalize 测试已有
- ✅ **coverage CI 门禁**：`vitest.config.ts` 加 thresholds（lines/statements 64 · functions 90 · branches 80，留 ~2 pt 缓冲）；CI verify job 由 `npm run test` 改为 `npm run test:coverage`，覆盖率回退会让 build 失败
- ✅ **独立导出中心页 `/novels/[id]/export`**：server component + `ExportCenterClient`；3 张 StatCard（已起草 / 累计字数 / 最近编辑）+ 2×2 格式卡片（markdown / txt / docx / epub），每张卡片含说明 + 用例 + loading 状态 + 成功/错误反馈；novel 详情页 5 卡 NavCard 升至 5 列网格；编辑器 `ExportMenu` 已收敛为导出中心入口
- ✅ **死代码清理 + i18n 拆除**：删除 `canClaimAnonymousResource`（无 caller 的 ownership helper）；移除 next-intl + messages/ + i18n/（0 处 `useTranslations` 调用，纯死基础设施）；layout 与 next.config.ts 简化
- ✅ **lib/llm/usage.ts 测试满覆盖**：从 46.24% / 50% 拉到 **100% / 100%**；新增 11 个测试覆盖 logUsage / getUserUsage / checkQuota 全部分支；全仓 coverage lines 65.83→68.28、funcs 92.24→93.75、branches 83.40→84.30；阈值升级到 66/66/92/82
- ✅ **useChapterEditor 提纯（Phase A + 续批）**：抽出 `lib/editor/chapterUtils.ts`（resolveStartIndex / deriveChapterStateFromDraft / mergeChapterIntoList / patchChapterInList / hasUnsavedChapterChanges / shouldAutoSaveChapter / build*Request / applyDraftSseEvent / applyAcceptMode / candidateAcceptedMessage / resumableDraftLoadedMessage / hasStateDiffChanges / normalizeResumableDraftPayload），53 个单元测试；保存 / 版本 / 候选稿 / state-diff / beat-sheet / actions / selection / core state 已拆为子 hook，主 hook 298 行且公共 API 不变；轻量 hook runtime 覆盖 20 条关键行为，并修复删除章节后 targetWords / lastSavedAt / version 等派生状态残留
- ✅ **EditorClient 交互级测试**：`EditorClient.test.ts` 在不新增 jsdom / Testing Library 的前提下，用轻量 JSX/runtime mock 覆盖 Ctrl/Cmd+S 保存、防 drafting 误保存、标题/正文编辑回 idle、AI 面板开关和 ExportMenu 导出中心链接 5 条测试。
- ✅ **Prometheus metrics 端点**：`/api/metrics`（bearer token 鉴权 via `METRICS_TOKEN`）；`lib/metrics/prometheus.ts` 自手写 text exposition formatter（无 prom-client 依赖，避开 serverless in-memory state 丢失问题）+ `lib/metrics/collector.ts` 从 Postgres 汇总 10 个 metric family（LLM 请求/Token/成本/24h 与 30d 成本窗口/p95 耗时、Job 状态、Novel/Chapter 计数）；13 个测试 + .env.example 加 `METRICS_TOKEN` 注释；阈值升级到 68/68/93/83（基线 70.04/94.24/85.50）
- ✅ **Sentry / Grafana alert 接入（P1-13）**：`instrumentation.ts` 通过 `onRequestError` 捕获服务端未处理请求异常；`lib/observability/sentry.ts` 按 `SENTRY_DSN` 直发 Sentry envelope（无新增 SDK 依赖，未配置时无副作用）；`observability/grafana/ai-novel-alert-rules.yaml` 提供 LLM fail rate >5%、draft SSE p95 >8s、24h cost、background job failed 四条 Grafana provisioning rule；`docs/OBSERVABILITY.md` 记录接入方式；新增 4 个 Sentry 单测。
- ✅ **内容审核 audit trail**：`ModerationAudit` 持久化本地关键词拦截、LLM `allowed=false`、审核服务异常后的 allow/block/review 降级决策；只存 route/source/action/outcome/mode/reason/matched_pattern、sha256 与字符数，不存原文；`/api/metrics` 暴露 `ai_novel_moderation_decisions_total{source,action,outcome,window="24h"}`，可聚合 block volume、fail-open volume 与 route 热点。
- ✅ **内容审核 review queue + TTL**：新增 `/admin/moderation` 后台复核页，按 `pending / confirmed / false_positive / ignored` 队列筛选并 PATCH 标记复核结果；`ModerationAudit` 增加 review 状态、复核人、复核时间和备注；`/api/metrics` 增加 `ai_novel_moderation_review_queue{review_status}`；`GET /api/cron/moderation-audits/cleanup` 通过 `CRON_SECRET` 每日清理超过 90 天的 audit 行，`MODERATION_AUDIT_RETENTION_MS` 可调。
- ✅ **project-shell 轻量 RSC 测试**：`app/(app)/novels/[id]/project-shell.test.ts` 用 Vitest mock RSC 页面依赖，覆盖 owned novel detail 的 editor/export/history/chapters 入口、foreign novel notFound、导出中心空正文 disabled、AI history 查询按 user+novel+filter 限定；在本地 PostgreSQL 未就绪前先锁住项目层导航和 ownership 分支。
- ✅ **F-04 角色关系图（编辑态 MVP）**：`/novels/[id]/relationships` 拆为 `RelationshipEditor`（client wrapper，用 `useBibleEdit` 同 characters/world/outline 三页共用）+ `RelationshipGraph`（纯展示 SVG）+ `CharacterRelationsCards`（可编辑卡片）；每条 relation 输入实时显示绿色「将连边到 X」/ 黄色「未匹配」反馈；保存 PATCH `/api/novels/:id/bible`；SaveBar 沿用 characters 编辑器同款；hover 联动覆盖 SVG 节点 + 卡片双向；`lib/bible/relations.ts` 纯函数 12 单测保持不变
- ✅ **UX3 SSE 续传**：新增 `DraftSession` 表（migration `20260512000000`，唯一 (user, novel, chapter) 槽位）；`/draft` SSE 流开始时 upsert 行，过程中 throttled flush（≥500ms 或 ≥256 字符），结束 / 失败 / moderation 阻断时持久化最终 status；首事件推 `{event:"session",sessionId}`。新增 `GET/DELETE /api/novels/:id/chapters/draft/resume?chapter_index=N`：404 NO_DRAFT_SESSION / 200 返回 buffer + status + retrieval / DELETE 清场。客户端 `useChapterEditor` 切换章节时探测 resumable session（>10 字才弹），编辑器渲染 indigo 横幅「上次起草中断，已保留 X 字」+「恢复候选稿 / 丢弃」按钮；accept / discard 后自动 DELETE 服务端会话。`lib/agent/draftSession.ts` 助手 15 单测、resume route 10 单测；阈值仍 68/68/93/83

### 暂缓（3 个月内不做）
F-01 多人实时协作 / F-02 分支创作 / F-03 平台直发 / F-04 角色关系图 / F-05 Prompt Cache 多模型 Router / F-06 计费支付

---

## 五、关键文件索引

### 内容创作
| 文件                                                | 用途                                |
|---------------------------------------------------|-----------------------------------|
| `app/(app)/new/**`                                | Onboarding 5 步 Wizard             |
| `app/(app)/editor/[novelId]/EditorClient.tsx`     | 编辑器主 UI 编排                        |
| `app/(app)/editor/[novelId]/useChapterEditor.ts`  | 编辑器状态机、保存、起草、版本、审校                |
| `app/(app)/editor/[novelId]/BibleEditorPanel.tsx` | 角色/世界/大纲编辑（待拆为独立页面）               |
| `app/api/novels/[id]/route.ts`                    | 获取 Novel + Bible + chapters       |
| `app/api/novels/[id]/chapters/draft/route.ts`     | 章节 SSE 起草                         |
| `app/api/novels/[id]/chapters/outline/route.ts`   | Beat Sheet 生成                     |
| `app/api/chapters/[id]/route.ts`                  | 章节更新 + 版本快照 + pruning + 乐观锁 409（事务化）   |
| `app/api/chapters/[id]/versions/route.ts`         | 版本列表                                  |
| `app/api/chapters/[id]/versions/[versionId]/restore/route.ts` | 版本恢复（M3.2，事务内先快照当前再覆盖 + 自增 version） |
| `app/api/novels/[id]/jobs/route.ts`               | 后台任务入队 + 状态                       |

### Agent / 记忆
| 文件                                                | 用途                                |
|---------------------------------------------------|-----------------------------------|
| `lib/agent/chapterContext.ts`                     | 章节上下文编排                           |
| `lib/agent/summaries.ts`                          | 分层摘要刷新                            |
| `lib/agent/retrieval.ts`                          | RAG 检索（pgvector）                  |
| `lib/agent/chunking.ts`                           | chunk 切分 + 写入 embedding           |
| `lib/llm/client.ts`                               | DeepSeek 客户端 + 加密 key             |
| `lib/llm/embeddings.ts`                           | **Phase B**：embedding 客户端，DB-first + EDGEFN env fallback |
| `lib/llm/usage.ts` + `generationPolicy.ts`        | 用量配额 + profile→prompt 映射          |

### 权限 / 配置（admin-only）
| 文件                                                | 用途                                |
|---------------------------------------------------|-----------------------------------|
| `lib/auth/admin.ts`                               | **Phase A**：`checkAdmin` DB-then-env，`adminGuardResponse` 通用 gate |
| `lib/auth/ownership.ts`                           | 资源归属校验（应用层唯一隔离）                   |
| `lib/auth/rateLimit.ts`                           | RateLimiter 接口（memory + Redis 占位） |
| `lib/auth/session.ts`                             | Auth.js 当前用户读取 helper，替代原 Supabase auth helper |
| `lib/validation/llmModel.ts`                      | LLM 配置 zod + SSRF guard            |
| `lib/validation/embeddingModel.ts`                | **Phase B**：Embedding zod，dim 严格 1024 |
| `lib/validation/userRole.ts`                      | **Phase A**：role allowlist（当前只 `'admin'`） |
| `app/(app)/admin/users/page.tsx`                  | **Phase A**：用户与权限页                  |
| `app/(app)/models/page.tsx`                       | LLM 模型配置页                          |
| `app/(app)/models/embeddings/page.tsx`            | **Phase B**：Embedding 模型配置页         |
| `app/api/admin/users/**`                          | **Phase A**：list / grant / revoke   |
| `app/api/llm-models/**` + `app/api/embedding-models/**` | 模型配置 REST                       |
| `lib/moderation/moderate.ts`                      | 内容审核 + `MODERATION_FAILURE_MODE`  |
| `app/(app)/admin/moderation/page.tsx`             | 内容审核人工复核队列                    |
| `app/api/admin/moderation-audits/**`              | 审核 audit 列表 + review 状态更新       |
| `app/api/cron/moderation-audits/cleanup/route.ts` | `ModerationAudit` 保留期清理 cron      |

### 共享 UI / 数据
| 文件                                                | 用途                                |
|---------------------------------------------------|-----------------------------------|
| `lib/export/formatNovel.ts`                       | 四格式导出（markdown / txt / docx / epub，M3.3） |
| `components/ui/DiffView.tsx`                      | 行级 diff 渲染（M3.2，VersionsModal 引用）     |
| `components/ui/PageHeader.tsx`                    | 页面标题（UI 刷新后 breadcrumb API 改为对象数组） |
| `components/ui/SectionCard.tsx` / `StatCard.tsx`  | 设计刷新新增的卡片原语                        |
| `lib/jobs/queue.ts` + `handlers.ts`               | 后台任务队列                            |
| `lib/http/json.ts`                                | jsonOk / jsonError 统一响应           |
| `prisma/schema.prisma`                            | 数据模型（含 `LlmModel` / `EmbeddingModel` / `UserRole`） |

---

## 六、验证命令

```bash
# 一键验证
npm run verify

# 单独验证
npm run typecheck
npm run lint
npm run test
npm run build

# 在本地测试库部署迁移，再运行数据库读写检查
npm run db:deploy
npm run db:smoke
```

运行 Playwright 需要独立测试数据库。环境配置和命令见[项目测试说明](../README.md#-测试)。

---

## 七、文档地图

| 文档                             | 角色                |
|--------------------------------|-------------------|
| `README.md`                    | 项目入口、启动方式         |
| `docs/STATUS.md`               | **本文件**：当前状态唯一来源  |
| `docs/ROADMAP_2_4_8_WEEKS.md`  | 2/4/8 周战略路线（阶段 1-3） |
| `docs/IMPLEMENTATION_TASKS.md` | 路线图的页面/接口级任务单     |
| `docs/contracts.md`            | API / Schema 契约参考 |
| `docs/phases/`                 | 阶段 3 之后的 phase 决策记录（PHASE-A、PHASE-B…） |
| `design.md`                    | 设计目标参考（不是实现状态）    |
| `docs/archive/**`              | 已归档的历史规划/设计稿      |
