<div align="center">

# 墨境 · AI Novel Studio

**面向长篇小说写作的 AI 辅助工作台。**

从一句灵感开始整理角色、世界观和分卷大纲。在章节编辑器里对照原稿挑选 AI 候选稿，也可以让后台逐章续写，在设定冲突或预算用尽时接手。

[![TypeScript Strict](https://img.shields.io/badge/TypeScript-strict-blue)](https://www.typescriptlang.org/tsconfig#strict)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/winkovo0818/ai-novel/pulls)

</div>

[阅读公开样章《雨夜火房》](docs/evals/chapters/chapter-01-雨夜火房.md) · [本地启动](#-快速开始) · [审稿快照与校准](docs/evals/judge-calibration.md)

## 第 9 章有 5 枚镇魂钉，第 20 章怎么成了 6 枚？

在一次 30 章连载实测中，第 9 章已经交代镇魂钉共有 5 枚（4 + 1）。到了第 20 章，草稿却写成匣里 5 枚、井底还有 1 枚。审稿 Agent（Critic）对照前文发现多出一枚，拦下了这一稿。清空草稿、重新生成后，第 20 章通过了审校。[查看第二轮实测记录](docs/evals/serial-valid2-2026-10.md#二三次中断的定性)

---

## 🚀 快速开始

### 在本机试写第一章

准备 Git、Node.js 22.12 或更高版本，以及带 Compose v2 的 Docker。本例把网页和后台任务运行在本机，只把带 pgvector 的 PostgreSQL 放在 Docker 里。

```bash
git clone https://github.com/winkovo0818/ai-novel.git
cd ai-novel
cp .env.example .env
npm ci
docker compose up -d --wait postgres
```

在 `.env` 中取消 `LLM_MOCK=1` 前面的 `#`，即可用固定样稿体验创作流程，无需模型 API Key。保留 `DATABASE_URL` 和 `DIRECT_URL` 的本机示例地址（`127.0.0.1:5432`）。将 `AUTH_SECRET` 和 `MODEL_KEY_ENCRYPTION_SECRET` 分别替换为独立随机值，可用 `openssl rand -hex 32` 各生成一次。

```bash
npm run db:deploy
npm run dev
```

打开 [本机注册页](http://localhost:3000/signup)，注册并登录。从侧栏选择「新建作品」，输入一句故事灵感，确认生成的角色和大纲后进入章节编辑器。试着起草第一章，再决定是否采用候选稿。

### 使用真实模型和自动连载

- **换成真实模型**。在 `.env` 里设置 `LLM_MOCK=0`，将 `DEEPSEEK_API_KEY` 的示例值换成自己的 Key。需要更换服务时可配置 `DEEPSEEK_BASE_URL` 和 `DEEPSEEK_MODEL`，也可以通过管理员的 `/models` 页面配置模型。更改环境变量后重启网页和已启动的 worker。真实调用按供应商计费。
- **让作品在后台连载**。在项目目录另开终端，运行 `npm run jobs:worker` 并保持运行。然后在作品详情页设定章数或持续连载模式、预算与质量阈值，启动任务。网页和 worker 应连接同一数据库。
- **使用已有数据库**。准备启用了 pgvector 或允许迁移创建该扩展的 PostgreSQL 16+，把 `DATABASE_URL` 指向应用连接地址、`DIRECT_URL` 指向可执行迁移的直连地址。跳过启动本地 PostgreSQL 的命令，从 `npm run db:deploy` 继续。

---

## ✨ 核心特性

### 🪄 五步创作向导

将一句话灵感整理成可继续写作的作品设定：

| 步骤 | 内容 | 说明 |
|:----:|------|------|
| 01 | 类型与标题 | 选择文学领域（网文 / 严肃文学 / 剧本 / 同人 / 短篇集），命名作品 |
| 02 | 故事灵感 | 撰写核心冲突，或让 AI 推荐 5 条灵感建议 |
| 03 | 创作追问 | AI 生成深挖世界与角色的关键问题，附带推荐答案 |
| 04 | 生成设定 | SSE 实时流式生成角色、世界观、阵营、章节大纲 |
| 05 | 核对微调 | 逐字段编辑、最多 3 次重新合成，确认后直接进入写作 |

### 📝 多章节写作编辑器

![《雨夜火房》章节编辑器，左侧为章节目录，中间为原稿，右侧为候选稿及其采用选项](docs/images/editor-candidate.png)

图中间是已保存的样章《雨夜火房》，右侧是本地模拟模式生成的候选稿。点「与正文对比」可以先看改动，再决定如何采用。

- **章节切换** + 未保存确认
- **自动保存** — 停止输入后保存，也支持 Ctrl/Cmd+S
- **AI 起草 → 候选稿模式** — AI 不再覆盖原文，草稿出现在侧面板，支持对照差异、替换正文或选区、追加到末尾、插入光标处和放弃候选稿
- **Critic 一致性检查** — AI 逻辑警告内嵌候选面板
- **Beat Sheet 节拍表** — 生成并编辑章节节拍大纲，从节拍直接起草
- **检索可视化** — 查看 AI 引用了哪些记忆块（来源、相似度、原因、片段）
- **版本历史 + Diff** — 任意版本恢复，侧栏对比差异
- **乐观锁** — 409 冲突检测，防止多端静默覆盖
- **目标字数** — 实时进度环 + 上次保存时间

### 🗂 项目工作台

- **仪表盘** — 最近编辑、待写章节、AI 调用统计、月度用量、失败任务提醒、下一步建议
- **作品详情** — 创作进度、作品设定状态、最近章节和工作区入口
- **角色编辑器** — 全 schema 角色卡片
- **世界观编辑器** — 背景、规则、地理、阵营结构化编辑
- **大纲编辑器** — 按卷分组的章节大纲，草稿状态标记
- **角色关系图** — 交互式 SVG 关系图，可编辑关系卡片
- **章节管理** — 可筛选表格，摘要/索引脏标记，批量刷新
- **AI 调用历史** — 按 Agent 和状态筛选最近的调用，查看模型、耗时、Token 用量和估算费用
- **导出中心** — 阅读稿可选 Markdown、纯文本、Word（.docx）或 EPUB，支持章节范围和设定附录。整部作品资料可导出 JSON 或 ZIP，包含正文、设定和已生成的摘要等内容

### 🛡 管理与安全

- **数据库驱动角色系统** — `user_roles` 表 + 环境变量灾备回退
- **用户管理** — `/admin/users` 授予/撤销管理员
- **LLM 模型配置** — 管理写作模型的端点和默认模型，API Key 加密存储
- **Embedding 模型配置** — 管理 Embedding 提供商（严格 1024 维 pgvector 兼容）
- **内容审核** — 本地关键词 + LLM 双重检查，可配置失败模式（allow/block/review），完整审计链
- **审核复核队列** — 人工复核标记内容，状态追踪，90 天 TTL 清理
- **速率限制** — 内存 / Upstash Redis 双后端
- **CSP Nonce** — 每请求 Content Security Policy
- **SSRF 防护** — URL/协议/私网 IP 校验

### 🤖 自动生成与持续连载 (Auto-Pilot)

支持固定章数与同一本小说持续连载。启动请求持久化任务，独立 worker 执行大纲规划、起草、审校、修订和质量检查：

- **一键启动** — 小说详情页选择固定章数或持续连载，配置质量阈值、累计及每日预算，或显式选择不限累计预算
- **后台分批规划** — 每次最多规划 20 章；连载写完当前批次后，结合最新剧情继续规划，新卷每卷最多 80 章
- **逐章自修** — 每章起草后自动审校、修订，最多 N 轮，不合格正文保留为待审草稿
- **定稿检查** — 连续三章起，启发式总分按默认阈值 85/100 检查。开头不足三章时跳过总分门槛，Critic 仍会检查严重的设定矛盾。连续连载中未通过的章节进入待审。
- **跨章审稿（Judge）** — 结合未回收的线索评估人物处境、伏笔兑现和情节推进。默认 `shadow` 只记录判断。宏观均分低于 5/10 会记为一次模拟拦截，供事后比对。
- **预算与恢复** — 达到累计预算后暂停；暂停时可提高预算，再显式恢复。调用前检查，单次调用和后处理可能超出阈值
- **自动唤醒** — 每日预算按北京时间零点重置，账户日/月配额到期恢复；资源等待不消耗重试次数，人工暂停和质量复核保持暂停
- **运行提醒** — 书架显示待审、失败、累计预算和长时间无进展提醒；确认提醒不会恢复任务
- **断点续跑** — worker 重启后回收失效执行权、修复缺失的后续任务；重试耗尽标记失败，可检查后恢复
- **长期记忆** — 事实按章节保留历史版本，记录正文来源；按需召回旧线索，正文修改后提示校准
- **卷级剧情规划** — 保存阶段目标、冲突、高潮、人物变化和伏笔期限；到期未回收时暂停待审
- **进度面板** — 详情页显示章数、成本、任务状态、本卷目标及线索回收期限
- **验证范围** — 已用真实模型完成四轮各 30 章的连载实测。第四轮使用 60/100 的启发式阈值，估价 6.33 元，期间处理过设定矛盾和服务商超时。百章及跨卷的成稿质量仍待验证。[四轮实测汇总](docs/evals/serial-valid4-2026-10.md#五四轮总账)

日常创作可以从作品详情页启动连载。命令行使用同一套任务与数据库。在快速开始的 Web 服务和 worker 都启动后，复制作品详情页 URL 末尾的作品 ID，再运行：

```bash
NOVEL_ID='替换为作品ID'
npm run auto:generate -- --novel "$NOVEL_ID" --continuous --plan-ahead 10 --rounds 2 --cost-cap 5
```

这条命令以 5 元累计估价为暂停阈值，每批规划 10 章。可另加 `--daily-cost-cap` 设置每日预算；账户配额也会生效。本地文件模式 `npm run auto:new` 支持固定章数。

### 怎么验证审稿判断

`eval:serial` 用独立的本地数据库评测连载。下面只预览 5 章的配置，不调用模型。实际运行需要先为专用库部署迁移、配置真实模型和费用预算，再显式传入 `--execute`。[连载评测入口](scripts/eval-serial-agent.ts)

```bash
SERIAL_DATABASE_URL='postgresql://postgres:postgres@127.0.0.1:5432/ai_novel_serial' npm run eval:serial -- --chapters 5 --cost-cap 5
```

实际执行后，可在输出目录的 `report.json` 里逐次查看 Judge 读到的章节窗口、当时悬置的线索和判断。同一章重新生成会产生新的快照 ID。盲读后把人工标签绑定到读过的那份快照，即可离线比较不同阈值下的误拦和漏判。历史七章的人工评价缺少同期快照，计入未知。[盲评清单、标签格式与校准命令](docs/evals/judge-calibration.md)

升级已有实例时先执行 `npm run db:deploy`。旧作品会在读取时回填独立记忆和大纲，也可先用 `npm run memory:backfill` 预览，再用 `--novel "$NOVEL_ID" --apply` 处理指定作品。

回填以作品当前保存的设定为起点，只能恢复仍有记录的事实。连续多日运行仍待实测。

---

## 🏗 技术架构

| 层 | 技术 |
|----|------|
| 框架 | [Next.js 15](https://nextjs.org/) App Router + TypeScript strict |
| UI | [Tailwind CSS v4](https://tailwindcss.com/) Ivory & Ink 设计令牌 |
| 状态 | [Zustand](https://zustand.docs.pmnd.rs/)（客户端）+ React Server Components（服务端）|
| 数据库 | [PostgreSQL 16](https://www.postgresql.org/) + [Prisma](https://www.prisma.io/) + [pgvector](https://github.com/pgvector/pgvector) HNSW |
| LLM | 可配置 DeepSeek、OpenAI 兼容端点和 Anthropic 协议端点，按配置路由 |
| 认证 | [Auth.js v5](https://authjs.dev/) Credentials Provider |
| 校验 | [Zod](https://zod.dev/) — 全链路单一数据形状来源 |
| 测试 | [Vitest](https://vitest.dev/)（单元/API）+ [Playwright](https://playwright.dev/)（E2E）|
| 可观测 | Prometheus 指标 · Sentry（零 SDK）· Grafana 告警 |

---

## 📁 项目结构

```
ai-novel/
├── app/                          # Next.js App Router
│   ├── (app)/                    # 认证路由（侧边栏布局）
│   │   ├── dashboard/            # 工作台仪表盘
│   │   ├── novels/               # 作品管理 & 设定编辑器
│   │   ├── editor/[novelId]/     # 多章节编辑器
│   │   ├── new/                  # 五步创作向导
│   │   ├── models/               # LLM & Embedding 配置（管理）
│   │   ├── admin/                # 用户管理 & 审核（管理）
│   │   └── profile/              # 账号设置
│   └── api/                      # HTTP API 与流式起草端点
├── components/
│   ├── auth/                     # 认证表单组件
│   ├── layout/                   # 侧边栏
│   └── ui/                       # 设计系统原语
├── lib/
│   ├── agent/                    # AI 写作管线 Agent
│   ├── auth/                     # 会话、所有权、限流
│   ├── editor/                   # 章节工具函数
│   ├── export/                   # 阅读稿和整部作品的导出
│   ├── llm/                      # LLM 客户端、Embedding、Prompt、用量
│   ├── moderation/               # 内容审核 & 流式守护
│   ├── validation/               # Zod Schema
│   └── ...                       # hooks / http / jobs / metrics / stream 等
├── prisma/
│   ├── schema.prisma             # 作品、记忆、任务和评审模型
│   └── migrations/
├── tests/e2e/                    # Playwright E2E
└── docs/                         # 状态、路线图、合约、阶段决策
```

---

## 🗄 数据模型

主要模型及其在写作流程中的用途如下。完整字段和迁移记录见 [Prisma schema](prisma/schema.prisma) 和[迁移目录](prisma/migrations)。

| 模型 | 用途 |
|------|------|
| `User` / `Account` / `Session` / `VerificationToken` | Auth.js 本地认证 |
| `OnboardingSession` | 五步向导状态 |
| `Novel` | 小说项目（用户所有）|
| `BibleDraft` | 作品设定内容（与 Novel 1:1）|
| `ChapterDraft` | 章节内容 + 乐观锁 |
| `ChapterVersion` | 版本历史快照 |
| `ChapterSummary` / `VolumeSummary` / `NovelSummary` | 分层摘要（RAG）|
| `MemoryChunk` | Embedding 存储（pgvector 1024 维）|
| `LlmModel` / `EmbeddingModel` | 数据库配置的 AI 模型端点 |
| `LlmUsage` | 逐调用审计日志（Token、费用、延迟）|
| `UserRole` | 数据库驱动的权限授予 |
| `ModerationAudit` | 内容审核决策 + 复核状态 |
| `NovelGenerationRun` / `NovelGenerationAlert` | 连载进度、预算、暂停原因及运行提醒 |
| `StoryMemoryRecord` / `StoryMemoryCheckpoint` | 事实的有效章节、来源正文与记忆进度 |
| `NovelOutlineChapter` / `NovelVolumePlan` | 分章大纲、卷目标与线索回收期限 |
| `JudgeSnapshot` | 某一次审稿实际看到的输入、评分和模拟拦截结果 |
| `BackgroundJob` | 后台任务队列 |
| `DraftSession` | 可续传 SSE 起草会话 |

---

## 🔌 API 概览

以下路径以 `/api` 为前缀。`:id` 等标记代表实际 ID。业务 JSON 接口使用 `ok` 标记成功或失败；流式起草使用 SSE，导出接口直接返回文件。

| 分类 | 常用端点 |
|------|------|
| 认证 | `POST /auth/signup`、`POST /auth/password-reset`、`POST /auth/password`、`POST /auth/logout` |
| 作品 | `GET /novels`、`GET /novels/:id`、`PATCH /novels/:id` |
| 章节 | `POST /novels/:id/chapters`、`PATCH /chapters/:id`、`DELETE /chapters/:id` |
| AI 写作 | `POST /novels/:id/chapters/draft`（SSE）、`POST /novels/:id/chapters/critic`、`POST /novels/:id/chapters/outline` |
| 连载与记忆 | `POST /novels/:id/auto-generate` 启动，`GET /novels/:id/auto-generate` 查看状态，`GET /novels/:id/story-memory` 查看剧情事实 |
| 版本 | `GET /chapters/:id/versions`、`POST /chapters/:id/versions/:vid/restore` |
| 导出 | `GET /novels/:id/export?format=markdown`。也可指定 `txt`、`docx`、`epub`、`json` 或 `zip` |
| 向导 | `POST /onboarding/sessions` 创建会话，再向 `/onboarding/sessions/:id/` 下的 `loglines`、`questions`、`bible` 或 `finalize` 发送 POST |
| 管理与审核 | `GET /admin/users`、`POST /admin/users/:id/roles`、`DELETE /admin/users/:id/roles/:role`、`GET /admin/moderation-audits`、`PATCH /admin/moderation-audits/:id` |
| 模型 | `/llm-models`、`/embedding-models` 及其单条记录端点 |
| 可观测与定时任务 | `GET /healthz`、`GET /healthz/llm`、`GET /metrics`、`GET /cron/draft-sessions/cleanup`、`GET /cron/moderation-audits/cleanup` |

章节 PATCH 与版本恢复 POST 必须传 `expected_version`；冲突返回 409。自动生成的检查点、草稿复核与预算行为见 [接口契约补充](docs/contracts.md#2026-10-01-补充章节写入与自动生成)。

---

## 🧪 测试

```bash
npm run verify         # lint、类型检查、Vitest、生产构建、文档和质量基线检查
npm run test:coverage  # 单独运行 Vitest 并检查覆盖率门槛
```

浏览器测试会创建账号和作品。先在本地 PostgreSQL 中创建独立的 `ai_novel_e2e` 数据库，并使用与开发服务不同的空闲端口。以下命令在仓库根目录用 Bash 执行：

```bash
export E2E_DATABASE_URL='postgresql://postgres:postgres@127.0.0.1:5432/ai_novel_e2e'
DATABASE_URL="$E2E_DATABASE_URL" DIRECT_URL="$E2E_DATABASE_URL" npx prisma migrate deploy
npx playwright install chromium
PORT=3100 NEXT_PUBLIC_APP_URL=http://localhost:3100 npm run test:e2e
```

Playwright 会用该测试库启动服务并启用模拟模型。当前测试统计和覆盖率见[项目状态](docs/STATUS.md)。

---

## 🚢 部署

### 用同一镜像部署 Web 和 worker

准备可从容器访问的 PostgreSQL 16+ 与 pgvector。为生产环境单独创建 `.env.production`，配置如下。

| 用途 | 配置 |
|------|------|
| 数据库 | `DATABASE_URL` 填应用连接地址，`DIRECT_URL` 填迁移直连地址。容器里的 `127.0.0.1` 指向容器自身。 |
| 登录与密钥 | `AUTH_URL` 和 `NEXT_PUBLIC_APP_URL` 填站点的公开 HTTPS 地址。分别生成 `AUTH_SECRET` 和 `MODEL_KEY_ENCRYPTION_SECRET`，后者需妥善保留以解密已保存的模型 Key。 |
| 模型与管理员 | 设置 `LLM_MOCK=0`，并提供 `DEEPSEEK_API_KEY` 或由管理员在 `/models` 配置服务。用 `ADMIN_EMAILS` 或 `ADMIN_USER_IDS` 指定初始管理员。 |
| 配额、审核与运维 | `QUOTA_FAILURE_MODE=block` 和 `MODERATION_FAILURE_MODE=block` 可在对应检查异常时拦截请求。使用定时清理时设置 `CRON_SECRET`，接入 Prometheus 时设置 `METRICS_TOKEN`。[可观测指南](docs/OBSERVABILITY.md) |

Dockerfile 会在镜像内完成构建。首次部署或升级时，先用新镜像执行迁移，再启动对应版本的 Web 与 worker。以下为首次启动示例。

```bash
docker build -t ai-novel .
docker run --rm --env-file .env.production ai-novel npm run db:deploy
docker run -d --name ai-novel-web --restart unless-stopped --env-file .env.production -p 127.0.0.1:3000:3000 ai-novel
docker run -d --name ai-novel-worker --restart unless-stopped --env-file .env.production ai-novel npm run jobs:worker
```

让 HTTPS 反向代理转发到本机 3000 端口。`GET /api/healthz` 会检查数据库、pgvector 和登录密钥，可用于确认 Web 已就绪。仓库的 `docker-compose.yml` 面向本地开发，提供绑定到本机的 3000 和 5432 端口。

### 在 Vercel 托管网页

`vercel.json` 安排了起草会话和审核记录的清理任务。自动连载另需在支持常驻进程的环境运行 `npm run jobs:worker`，与 Vercel 使用相同的数据库、模型及加密配置。发布新版本前照常执行数据库迁移。

---

## 📚 文档

| 文档 | 说明 |
|------|------|
| [项目状态](docs/STATUS.md) | 已交付能力、实测基线与已知边界 |
| [审稿快照与阈值校准](docs/evals/judge-calibration.md) | 提取盲评稿件、绑定人工标签、比较误拦和漏判 |
| [连载实测](docs/evals/serial-valid4-2026-10.md) | 四轮 30 章的结果、干预和验证限制 |
| [健康报告](docs/HEALTH.md) | 项目体检报告 |
| [战略路线图](docs/ROADMAP_2_4_8_WEEKS.md) | 2/4/8 周路线图 |
| [任务分解](docs/IMPLEMENTATION_TASKS.md) | 页面/接口级任务单 |
| [API 合约](docs/contracts.md) | 冻结的 API/Schema 合约 |
| [可观测指南](docs/OBSERVABILITY.md) | Sentry/Grafana 集成 |
| [生产审阅](docs/PROJECT_REVIEW_REPORT.md) | 生产标准审查 |
| [阶段决策](docs/phases/) | Phase A / B / P0-8 决策记录 |

---

## 🤝 参与贡献

欢迎贡献代码、报告问题或提出建议：

- [贡献指南](CONTRIBUTING.md) — 开发环境搭建、提交流程、质量门禁
- [安全策略](SECURITY.md) — 漏洞上报渠道与部署安全注意事项
- [行为准则](CODE_OF_CONDUCT.md) — 社区行为规范

---

## 📄 许可证

本项目基于 [Apache License 2.0](LICENSE) 开源。

你可以自由地使用、修改和分发本项目（包括商用），但需保留版权与许可声明，并对修改过的文件作出标注。Apache-2.0 额外提供明确的**专利授权**与专利反诉终止条款，详见 [LICENSE](LICENSE) 全文。

```
Copyright 2026 YunDanFengQing

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0
```
