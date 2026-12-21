# Picoco Harness 架构与实施蓝图（Architecture Specification）

> **文档状态**：方案定稿待审阅（Phase 1 尚未开工）  
> **文档路径**：`F:\项目\PicocoHarness\docs\ARCHITECTURE.md`  
> **上游基座**：`https://github.com/deepseek-ai/deepseek-harness`（当前基准 Tag：`dsh-v0.3.0-rc.4`，MIT License）  
> **对接主平台**：皮可 AI（`E:\projects\PicccAI-CC`，国内站 `https://picccai.cn` / 国际站 `https://piccc.ai`）  
> **更新日期**：2026-12-21

---

## 1. 文档元信息与项目概览

**Picoco Harness** 是面向创作者、电商运营与普通用户的桌面端 AI 创作与效率工作台。它基于开源 Agent 运行时 **DeepSeek Harness（DSH）** 构建，深度集成 **皮可 AI（Piccc AI）** 全模态创作能力与开放 API 生态，同时保留对社区 DSH 插件的完整兼容。

### 1.1 核心建设目标

1. **零环境依赖安装**：下载安装包双击即用，内置锁版本 `Node.js`、`pnpm`、`ripgrep` 及皮可全套组件；用户电脑无需安装或配置 Node.js、npm、Python 或环境变量。
2. **一键登录即全链路打通**：通过浏览器一键授权登录皮可 AI，无需复制 API Key、无需填写 Base URL，一次授权同步激活 **8 折 DeepSeek 及全站开放文本模型**、**联网搜索/抓取/OCR/ASR/TTS**、**全模态生图/修图/视频/音频与 5 大图像工具** 以及 **托管 MCP**。
3. **小白化交互体验**：重构 DSH 面向开发者的晦涩概念（5 套 Preset 模式、强制选工作区、底层命令权限弹窗、英文报错），让普通用户打开就能聊、能画图、能批量干活，同时通过隐藏式「开发者模式」完整保留 DSH 原生能力。
4. **100% 兼容 DSH 插件生态**：严守 Cordis 内核、公共 Service 契约与 UI Slot 不变，确保社区 `dsh-plugin` 可直接安装运行。
5. **可持续低冲突跟随上游**：采用「薄分叉壳层 + 独立 `@picoco/dsh-*` Bundle 套件 + 双轨版本号」设计，只跟进上游正式 Release / 稳定 RC Tag。

### 1.2 品牌与开源协议合规约束

- 上游 `deepseek-ai/deepseek-harness` 采用 **MIT License**，允许商用与二次分发。
- 严格遵循上游 `BRAND_GUIDELINES.zh.md` 规范：
  - 产品命名 **Picoco Harness**，**不使用完整的「DeepSeek Harness」注册商标作为产品名**；
  - 在官网介绍、README 与客户端「关于」弹窗中如实注明：**「基于 DeepSeek Harness 构建，兼容 DSH 插件」**；
  - 不使用官方 DeepSeek 品牌图标或素材制造官方背书误解，统一使用皮可 AI / Picoco 品牌视觉。

### 1.3 统一工程标识规范

| 项目 | 约定值 | 说明 |
|---|---|---|
| **产品名称** | `Picoco Harness` | 桌面端展示名、安装包标题、菜单栏与托盘标题 |
| **仓库目录** | `F:\项目\PicocoHarness` | 独立 Git 仓，`upstream` 远程追踪 `deepseek-ai/deepseek-harness` |
| **自有包命名空间** | `@picoco/dsh-*` | `account` / `llm` / `web-tools` / `studio` / `ux-simple` / `profile` |
| **开放 API `client_id`** | `picoco-harness` | 复用 `db/core/0055_api_key_limits_and_client_auth_reuse.sql` 同客户端加密 Key 复用机制 |
| **深链协议与主回调** | `picoco://auth/callback` | 浏览器授权完成自动唤起桌面端 |
| **本地回环兜底回调** | `http://127.0.0.1:<port>/picoco/auth/callback` | 兼容精简系统或深链注册异常环境，搭配 Device Auth `notifyPort` |
| **应用唯一 ID** | `cn.picccai.picoco-harness` | Windows `AppUserModelID` 与 macOS `CFBundleIdentifier` |
| **独立用户数据目录** | `~/.picoco-harness`（环境变量 `PICOCO_HOME`） | 与官方 `~/.dsh` 完全隔离，避免冲突；首次启动可选导入已有 DSH 配置/插件 |
| **默认安全工作区** | `~/Documents/PicocoWorkspace` | 「智能干活」模式未选目录时的默认沙箱根目录 |

### 1.4 已锁定的关键产品决策

| 决策项 | 确认结论 |
|---|---|
| **首发平台优先级** | **Windows x64 先行打通**，随后补齐 macOS（`arm64` + `x64`），Linux 作为后续可选 |
| **安装包体积策略** | **默认精简版（约 150 MB）**：强内置 Electron + Node.js + pnpm + `ripgrep` + `@picoco/*`；Python + Office 运行时在首次后台静默预热或按需从皮可国内 CDN 加速下载（SHA-256 校验）。**可选全量离线版（约 350 MB）**：打包完整 `dsh-primary-runtime` |
| **一期（MVP）功能范围** | 一键登录 + 8 折 DeepSeek 及全站文本模型 + `/v1/tools/*`（联网/OCR/语音） + 升级并内置 `apps/dsh-piccc`（全模态/电商图/5 大图像工具） + 小白模式重构；拼豆/2.5D 闪卡/模特试穿/视频复刻/漫剧/画布/建站放在二期 |

---

## 2. 总体架构：薄分叉壳层 + 独立 Cordis Bundle 套件

采用三层解耦架构，将皮可业务、用户体验与上游 DSH 核心彻底分离，最大程度减少同步上游 Release 时的合并冲突：

```text
┌──────────────────────────────────────────────────────────────────────────┐
│  Layer 3: 桌面分发壳层（Thin Fork 自 DSH apps/desktop）                   │
│  Electron 壳 · 品牌图标/窗口/托盘 · 深链 picoco:// · 自动更新 · 运行时管理 │
│  （默认精简版内置 Node/pnpm/ripgrep + 按需 Python/Office；可选全量离线版） │
├──────────────────────────────────────────────────────────────────────────┤
│  Layer 2: 皮可内置 Bundle 套件（完全独立 packages/picoco/*，零上游冲突）   │
│  ├─ @picoco/dsh-account     一键登录 / safeStorage 凭据 / 余额 / 双站切换 │
│  ├─ @picoco/dsh-llm         动态模型目录 / 8折 DeepSeek / 多协议统一路由  │
│  ├─ @picoco/dsh-web-tools   接管搜索/抓取/OCR/ASR/TTS 到 /v1/tools/*      │
│  ├─ @picoco/dsh-studio      演进自 apps/dsh-piccc（全模态/工具/商品图技能）│
│  ├─ @picoco/dsh-ux-simple   2+1 小白模式 / 场景卡 / 权限人话 / v3.1 主题  │
│  └─ @picoco/dsh-profile     顶层 cordis.patch.yml（关官方遥测与登录弹窗）  │
├──────────────────────────────────────────────────────────────────────────┤
│  Layer 1: 上游 DSH 核心基座（只读跟随官方 Release/稳定 RC，不改内核 API）  │
│  Cordis Runtime · Agent Loop · Sandbox · MCP · Plugin Manager · Web UI   │
└──────────────────────────────────────────────────────────────────────────┘
```

### 2.1 六大核心自有包职责与 Cordis 扩展点

| 包名 | 核心职责 | 主要挂载 / 消费的 Cordis Service & Slot |
|---|---|---|
| `@picoco/dsh-account` | 管理皮可 AI 一键登录（PKCE + `picoco://` + Device Auth 兜底）、Electron `safeStorage` + `credentials` 加密存储、账户余额/会员等级/每日免费额度轮询同步、CN/Global 双站切换、退出时调用 `POST /v1/auth/client/revoke-self` 吊销授权 | `ctx.credentials`、`ctx.webServer`、新增 `ctx.picocoAccount`、`settings.section` |
| `@picoco/dsh-llm` | 登录后动态拉取 `GET /v1/models` 并监听/触发 `llm/models-updated`；**8 折 DeepSeek** 复用 `@deepseek-ai/dsh-llm-deepseek` 走 `/anthropic/v1/messages`（保留深度思考、Prompt Cache、PTC、会话标题扩展、Base64 识图）；其余模型按 `chat_capabilities.preferredProtocol` 路由 `/v1/chat/completions`、`/v1/responses`、`/v1/messages`；保留原版 `llm-pi-ai` 供进阶用户自带 API Key | `ctx.llm`、`ctx.picocoAccount`、`agent-default-model` |
| `@picoco/dsh-web-tools` | 将 DSH 的网页搜索、网页抓取、文档 OCR、语音转写与语音合成统一桥接到皮可同一套 API Key 与 `/v1/tools/{search,fetch,ocr,asr,tts}`，彻底免去用户单独配置 DeepSeek 官方搜索 Key | 覆盖/注册 DSH `web_search` / `web_fetch` Provider、`ctx.tools`（OCR/ASR/TTS）、`ctx.picocoAccount` |
| `@picoco/dsh-studio` | 由 `E:\projects\PicccAI-CC\apps\dsh-piccc` 演进升级为内置核心包（**保持兼容原版 DSH，可同步发布 npm**）。提供左侧独立工作台、9 个多模态 Agent 工具、5 大图像工具、融合版电商商品图技能 `piccc-product-image`、画笔涂抹局部重绘、云端/本地双视图作品库、SSE 任务队列与 Hosted MCP（`/v1/mcp`） | `ctx.webServer`、`ctx.tools`、`ctx.skills`、`ctx.systemPrompt`、`ctx.commands`、`ctx.mcpManager`、`ctx.userApproval`、`main` / `sidebar.panellist` / `tool.call.toolview` / `conversation.chat.turnTail` / `shell.overlay` |
| `@picoco/dsh-ux-simple` | 注册小白化 `2+1` Agent Preset（`对话与创作` / `智能干活` / 隐藏 `开发者模式`）、首页场景引导卡、`run_code` 步骤折叠卡、人话权限确认卡、高积分消费阈值确认、顶栏余额胶囊与回复底栏消耗/省额提示、严格遵守皮可 `DESIGN.md` v3.1 的双主题 Token 与品牌图标覆写 | `ctx.agentPresets`、`settings.section`、`ui-theme`、`ui-brand`、`ui-permission-presets`、首页/顶栏 Slot |
| `@picoco/dsh-profile` | 顶层组合层 `cordis.patch.yml`，在官方 `dsh-base` + `dsh-web-app` 之上叠加 `@picoco/*` 套件；默认禁用上游 `session-telemetry-otel`（避免向 `dsh-otel-collector.deepseeksvc.com` 上报数据）与原版 `deepseek-account` 强制登录弹窗；注入国内插件源与默认工作区策略 | Profile 级 Loader Patch（无运行时业务代码） |

### 2.2 架构红线

- **零内核破坏**：禁止修改 Cordis 核心 API、现有 `ctx.*` Service 签名或既有 UI Slot 名称。
- **配置与数据分离**：皮可自有状态与插件配置写入 `~/.picoco-harness`，升级 DSH 内核时不破坏用户会话记录、作品库缓存与已装第三方插件。
- **单源复用**：`@picoco/dsh-studio` 与现有 `E:\projects\PicccAI-CC\apps\dsh-piccc` 演进为同一套可独立构建发布的源码，避免「插件版」和「客户端内置版」双份维护。

---

## 3. 一键登录与开放 API 文本模型深度集成

### 3.1 端到端一键登录闭环（PKCE 主流程 + Device Auth 兜底）

```text
用户打开 Picoco Harness
        │
        ▼
欢迎页主按钮「一键登录皮可 AI」
  （副文案：无需配置 API Key · DeepSeek 8 折 · 享每日免费体验额度）
  （折叠入口：跳过登录 / 使用自有 API Key）
        │
        ├── 主流程（OAuth2 Auth Code + PKCE S256）─────────────────────────┐
        │   1. 客户端生成 code_verifier / code_challenge / state           │
        │   2. 拉起系统浏览器访问 /auth/client/authorize?client_id=picoco-harness
        │      &redirect_uri=picoco://auth/callback&code_challenge=...     │
        │   3. 浏览器已登录 → 确认授权（或自动通过）；未登录 → 网页端登录后继续 │
        │   4. 浏览器重定向 picoco://auth/callback?code=...&state=...       │
        │      （若深链失败，则自动回退本地回环 127.0.0.1:<port>/picoco/auth/callback）
        │   5. 客户端调用 POST /v1/auth/client/exchange 换取受限 API Key    │
        │                                                                  │
        ├── 兜底流程（Device Auth + autoApprove + notifyPort）──────────────┤
        │   复用现有 POST /v1/device/authorization 与 /v1/device/token      │
        │   （与原 apps/dsh-piccc 流程 100% 互通）                          │
        └──────────────────────────────────────────────────────────────────┘
        │
        ▼
后端同 client_id 复用策略（0055_api_key_limits_and_client_auth_reuse.sql）
  → 重复登录复用同一条加密 API Key，不刷爆用户 Key 配额
        │
        ▼
客户端安全存储（Electron safeStorage + DSH credentials 服务）
        │
        ▼
一次授权，同步激活 4 大能力：
  ① 开放 API 文本模型（默认选中 8 折 deepseek-v4.1-flash）
  ② DSH 联网搜索 / 抓取 / OCR / ASR / TTS（走皮可 /v1/tools/*）
  ③ 全模态生图 / 修图 / 视频 / 音频 / 5 大图像工具 / 云端作品库
  ④ 托管 MCP（/v1/mcp）+ 账户余额与每日免费额度实时同步
```

**退出与切换账号**：点击「退出登录」时调用 `POST /v1/auth/client/revoke-self` 主动吊销当前端授权 Key 并清理本地凭据；支持重新登录切换其他皮可账号。

### 3.2 开放 API 文本模型与 8 折 DeepSeek 集成

不直接修改上游 `@deepseek-ai/dsh-llm-deepseek-api-key`（其在非 `https://api.deepseek.com` 域名下会跳过动态模型目录拉取），而是由 `@picoco/dsh-llm` 接管：

1. **动态模型目录同步**：
   - 登录成功及定时周期调用 `GET /v1/models`，后台新上架、下线或调价模型时，客户端 **无需发版即可实时生效**。
   - 目录更新后发射 `llm/models-updated`，已打开的会话模型选择器无刷新更新。
2. **8 折 DeepSeek 走原生最优协议**：
   - `deepseek-v4.1-flash`（含别名 `deepseek-flash`）设为 **新装默认模型**，`deepseek-v4-pro` 紧随其后；
   - 复用 DSH 的 `@deepseek-ai/dsh-llm-deepseek` Anthropic Messages + Extensions 传输层，直连皮可 `POST /anthropic/v1/messages`；
   - **完整保留 DSH 原生能力**：深度思考（Reasoning Effort）、Prompt Cache 缓存命中、PTC 代码工具调用、会话自动标题扩展、Base64 图片识图。
3. **显性特惠感知**：
   - 模型选择器顶部设置「皮可推荐」分组，对特惠模型展示 **`8折`** 角标与简洁能力标签（如 `超快 / 省钱 / 联网 / 识图`）；
   - 回复底部可展开轻量化消耗明细：输入/输出 Token、Prompt Cache 命中省额、本次实际扣除积分与 8 折标识。
4. **全站多模型统一路由**：
   - 根据后端返回的 `chat_capabilities.preferredProtocol` 自动分流：
     - DeepSeek 系列 → `/anthropic/v1/messages`（`deepseek_anthropic`）
     - GPT / 豆包等（如 `gpt-6-luna`、`doubao-seed-evolving`）→ `/v1/chat/completions`、`openai_responses`（`/v1/responses`）或 `anthropic_messages`（`/v1/messages`）
   - 全部文本模型与多模态工具共用同一个皮可钱包积分账户。
5. **保留进阶自由度**：在「设置 → 模型」保留折叠的「自带 API Key / 自定义模型」入口（复用 DSH `llm-pi-ai`），不锁死开发者用户。

### 3.3 零上游渠道泄露红线（强制合规）

严格遵守 `E:\projects\PicccAI-CC\AGENTS.md` 第 3 节规定：

- 一切用户可见文案、模型卡片、选择器标签、报错提示、多语言词条、工具描述、System Prompt 及诊断导出日志，**严禁出现**任何上游聚合平台或云厂商通道名称（如 `EvoLink`、`APIMart`、`APIKey.fun`、`TokenPad`、`火山方舟`、`Volcengine`、`阿里云百炼`、`DashScope`、`VIAPI` 等）以及内部调度措辞（「上游路由」「多通道容灾」「高可用聚合」「优先直连」「官方通道」「特价渠道」「上游繁忙」「暂未提交上游」等）。
- 前台统一只展示 AI 模型品牌自身名称与能力特性（如 `DeepSeek V4.1 Flash · 8折`、`Nano Banana 3`、`Seedream 5.5`、`算力繁忙`、`服务异常`）。

---

## 4. 内置皮可 AI 功能规划（一期 MVP vs 二期扩展）

| 能力域 | 一期（MVP 必交付） | 二期及后续扩展 |
|---|---|---|
| **文本对话与推理** | 8 折 DeepSeek（`deepseek-v4.1-flash` / `deepseek-v4-pro`）默认直连 + 全站开放文本模型动态同步 + 思考强度/缓存命中/标题扩展 | 会话成本报表、团队/项目级默认模型策略 |
| **联网与文档/语音工具** | 原生接管 DSH 搜索、抓取、文档 OCR、语音转写与朗读，统一走皮可 `/v1/tools/{search,fetch,ocr,asr,tts}` | 本地批量录音转写纪要、PDF 整本翻译排版 |
| **9 大多模态 Agent 工具** | 完整内置升级自 `apps/dsh-piccc`：`piccc_account_and_models`、`piccc_get_model_schema`、`piccc_quote`、`piccc_generate_image`、`piccc_generate_video`、`piccc_generate_audio`、`piccc_image_tool`、`piccc_task_control`、`piccc_manage_media` | 工具链编排模板、一键保存为个人技能 |
| **5 大基础图像工具** | 智能抠图、高清放大、智能消除、图层拆解（导出 PSD/ZIP）、可编辑 SVG；支持右键/拖拽图片一键直达，免写提示词 | 本地批量文件夹队列处理（如一次抠 50 张商品图） |
| **电商商品图工作流** | 内置融合技能 `piccc-product-image`（产品精修、规范白底图、主图、详情页、灵活套图、一键导出 `790px` 详情长图），首页场景卡一键发起 | 选择本地商品图文件夹自动归档成套交付包 |
| **局部重绘与实时队列** | 对话富媒体卡片、画笔涂抹局部重绘遮罩、实时 SSE 进度条、高积分消耗确认阈值 | 历史版本滑块对比、重绘提示词预设 |
| **AI 视频 & 音频** | 视频/音频生成工具、任务队列、音色列表拉取（`/v1/audio/voices`）、首尾帧选图与本地预览导出 | 视频字幕/配音自动合成流水线 |
| **作品库与资产联动** | 云端 / 本地双视图作品库、生成结果自动归档至当前工作区或「皮可作品」目录、云端资产一键作为 Agent 上下文引用 | 跨设备收藏夹同步、标签与语义检索 |
| **技能与 MCP** | 内置托管 MCP（`/v1/mcp`）预配置鉴权 + 本地 `piccc-product-image` 技能 | 服务端动态下发官方精选技能包清单 |
| **皮可特色工坊** | 暂不纳入一期，保留左侧「更多工具」网页直达入口 | 拼豆图纸（`/v1/beads/patterns`）、2.5D 闪卡、模特换装/试穿、视频复刻、漫剧/无限画布/AI 建站轻量原生面板 + Web 深度编辑联动 |

---

## 5. DSH 小白化交互与视觉规范（遵循 `DESIGN.md` v3.1）

### 5.1 「2 + 1」极简模式重构（解决模式过多与 PTC 门槛）

将 DSH 原生 5 套 Preset（`standard`、`chat`、`ptc`、`minimal`、`cordis`）重构为面向小白清晰的 **2 个主模式 + 1 个隐藏高级开关**：

| 对外模式 | 底层 DSH Preset 映射 | 工作区要求 | 核心体验设计 |
|---|---|---|---|
| **1. 对话与创作** *(默认)* | `chat` + 挂载 `@picoco/dsh-studio` 全模态工具/技能 + `@picoco/dsh-web-tools` | **免选工作区，打开即用** | 适合日常问答、写文案、搜资料、读 PDF/图片、生图/修图/做商品图/做视频；不触碰本机命令行，最轻量最安全 |
| **2. 智能干活** *(本机助手)* | **融合 `standard` + `ptc`** + 内置 Office 运行时 + 皮可全套工具 | 未选目录时自动使用 `~/Documents/PicocoWorkspace`（顶部提供轻量的「切换文件夹」胶囊） | 面向整理本机文件、批量处理 Excel/Word/PPT、批量修图改名、整理资料与编写代码 |
| **3. 极客 / 开发者模式** *(默认隐藏)* | 释放独立 `standard` / `ptc` / `minimal` / `cordis`（自改插件模式）+ 终端 + YAML Patch 编辑器 | 与原版 DSH 一致 | 位于「设置 → 偏好」一键开关；开启后无损还原全部 DSH 原生极客能力，不阉割任何高级功能 |

#### PTC（Programmatic Tool Calling）无感化策略

- **不再让小白在 `standard` 和 `ptc` 之间做选择题**：在「智能干活」模式下，系统默认针对适配模型（如 DeepSeek 系列）启用 PTC 引擎，批量多步任务可在单个脚本内完成循环与并发，显著减少轮次与 Token 开销。
- **代码过程折叠为人话步骤卡**：前端拦截 `run_code` 调用卡片，默认展示可读进度摘要（如「正在整理 18 个文档并生成汇总表…」），点击「查看详情」才展开底层 TypeScript 源码与 stdout。
- **自动平滑回退**：当用户切换至对 PTC 遵循度较低的第三方小模型时，自动无感降级为标准 Native Tool Calling。

### 5.2 权限确认人话化与安全护栏

1. **权限三档翻译**（替换原版 `read-only` / `workspace-write` / `danger-full-access`）：
   - **只读查看**：仅浏览与分析文件，不做任何修改；
   - **标准保护（推荐）**：当前工作区内读写流畅，涉及删除、覆盖、外发或高危命令弹窗用中文确认；
   - **全自动执行**：自动放行工作区内操作（开启时展示明确风险说明）。
2. **系统敏感目录默认黑名单**：在 DSH 原生沙箱之上，默认阻止访问 `C:\Windows`、`~/.ssh`、浏览器凭据目录以及 `~/.picoco-harness` 凭证文件。
3. **高积分消耗保护**：保留并强化单次/批量调用积分预估确认阈值（如预计消耗超过 20 积分时弹出预估积分卡，用户确认后再提交扣费）。

### 5.3 首页场景引导与视觉规范（对齐 `DESIGN.md` v3.1）

- **首页空白态场景卡**：新会话不展示冷冰冰的空框，提供 4–6 张一键场景卡：「8 折 DeepSeek 深度问答」「一键做电商商品套图」「智能抠图 / 消除 / 放大」「批量整理 Excel 与 PPT」「读取 PDF / 长图转文档」。
- **严格执行皮可 `DESIGN.md` v3.1（平整通透 · 轻灰轻线 · 阴影克制）**：
  - 浅色画布 `#F8F9FA` / 表面 `#FFFFFF`，深色炭黑 `#131417` / 深灰 `#1B1D22`；
  - 常规静态卡片、胶囊、按钮、侧栏一律无静止态 `box-shadow`，仅用 `1px solid var(--line-hairline)` 轻线勾勒（阴影仅留给 Modal / Popover / Drawer / Toast 等真正浮层）；
  - 左侧导航选中态、筛选胶囊与模式切换统一采用中性淡灰或素白 + 主字色 `var(--fg)`；
  - 品牌蓝（浅色 `#007CE6` / 深色 `#2B9CFF`）仅用于 Logo、单屏至多 1 个强主按钮（`.btn-primary` / 发送键）、焦点描边、进度条与悬停强调；
  - **禁止纯黑实心控件**（仅 `<video>` 底色、抠图纯黑预览色板与 `mask-image` 例外）；
  - 必须同时闭环浅色与深色模式，并保留 `prefers-reduced-motion` 支持与窄窗/移动端适配。

---

## 6. DSH 插件生态 100% 兼容方案

1. **核心机制零改动**：保留完整 `@deepseek-ai/dsh-plugin-manager`、`@deepseek-ai/dsh-mcp-manager` 及全部标准 Cordis Extension / Slot。任何来自 npm、本地目录、`.tgz` 或 Git 仓库的 `dsh-plugin` 均可直接安装加载。
2. **双源插件市场**：
   - 默认 Tab：**皮可精选插件**（经中文汉化、小白适配与安全审核的常用插件、办公/媒体技能、MCP 工具集，一键安装启用）；
   - 切换 Tab：**DSH 社区插件**（无缝检索 GitHub `dsh-plugin` 生态）。
3. **内置运行时 + 国内加速镜像**：
   - 插件管理器内部强制使用随包内置的 `node` + `pnpm`，彻底脱离用户本机环境；
   - 国内站默认使用 `https://registry.npmmirror.com` 镜像源，支持在设置中一键切换官方 `npmjs` 与跟随系统代理。
4. **中文风险审批提示**：对包含 `postinstall` 或原生编译脚本的第三方包（`allowBuilds`），用清晰中文列出包名与风险说明由用户确认，隐藏底层 pnpm 晦涩英文报错。
5. **平滑迁入**：首次启动若检测到本机存在 `~/.dsh`，提供「从现有 DSH 导入插件与历史会话」的可选向导（默认不覆盖原 `~/.dsh`）。

---

## 7. 零环境依赖安装、运行时分发与构建工程

直接基于 DSH `apps/desktop`（Electron + RunAsNode Host + `electron-builder`）与 `scripts/primary-runtime` 进行定制与裁剪优化。

### 7.1 双档安装包策略（默认精简版 + 可选全量离线版）

| 安装包形态 | 预估体积 | 随包内置内容 | 适用场景 |
|---|---|---|---|
| **默认精简版（推荐主推）** | **约 150 MB** | Electron + 锁版本 `Node.js` + `pnpm` + `ripgrep` + `@picoco/*` 全套插件与前端资源 | 绝大多数普通用户：装完即聊 8 折 DeepSeek、联网/OCR/语音、生图/修图/商品图、装 DSH 插件；**Python + Office 运行时**（`numpy` / `pandas` / `python-docx` / `python-pptx` / `openpyxl` / `Pillow` / `lxml` / `XlsxWriter`）在空闲后台静默预热或首次触发办公任务时从皮可国内 CDN 加速下载，经 SHA-256 校验后原子解压到 `~/.picoco-harness/runtimes/primary-runtime` |
| **全量离线版（可选下载）** | **约 350 MB** | 上述全部内容 **+** 完整 `dsh-primary-runtime`（独立 Python + Office 科学计算包） | 企业内网、弱网或完全离线部署场景 |

### 7.2 平台分发路线与安装体验

1. **Windows x64（一期首发主力）**：
   - NSIS 图形化极简安装器：默认**当前用户免管理员权限（per-user）安装**，降低 UAC 拦截与权限故障；
   - 支持自定义安装路径、创建桌面快捷方式、系统托盘驻留、关闭窗口最小化到托盘选项与彻底卸载清理；
   - **正式发布前配置代码签名证书（推荐 EV 证书）**，避免 SmartScreen 拦截劝退普通用户。
2. **macOS（`arm64` + `x64`，随后补齐）**：
   - 标准 `.dmg` 拖拽安装，配置 Apple Developer 签名与 Notarization（公证），避免 Gatekeeper 提示「已损坏 / 无法验证开发者」。
3. **Linux（后续按需）**：`.AppImage` / `.deb`。
4. **网络自适应**：自动读取系统代理设置，并在「网络设置」提供连通性一键检测与自定义代理地址。

### 7.3 本机开发环境与中文路径避坑指南

> 以下为 `2026-12-21` 在当前开发机对 `F:\项目\PicocoHarness` 的实测记录。

1. **Node.js / pnpm 版本对齐（仅开发构建机需要，成品用户无需任何环境）**：
   - 本机当前：`Node v24.19.0`、`pnpm 10.15.1`、`Python 3.13.12`、`Rust 1.97.0`、`Git 2.50.1`；
   - 上游 DSH `0.3.0-rc.4` 要求：`Node ^24.22.3 || >=26.13.1`、`pnpm@11.28.5`；
   - 开工前需使用版本管理器（`fnm` / `nvm-windows` / `corepack`）切换至满足要求的 Node 24/26 与 pnpm 11.28.5。
2. **中文路径（`F:\项目\PicocoHarness`）打包避坑**：
   - 日常 TypeScript / Electron 开发运行通常正常，但 Windows 原生编译链（Rust/Cargo、`node-gyp`、NSIS、`electron-builder` 缓存）偶发非 ASCII 路径报错；
   - 构建脚本需显式将临时目录与缓存重定向到纯英文路径，例如：
     ```powershell
     $env:CARGO_TARGET_DIR = "$env:LOCALAPPDATA\picoco-build-cache\cargo-target"
     $env:ELECTRON_BUILDER_CACHE = "$env:LOCALAPPDATA\picoco-build-cache\electron-builder"
     $env:TEMP = "$env:LOCALAPPDATA\picoco-build-cache\tmp"
     $env:TMP = $env:TEMP
     ```
   - 后续 CI/CD 正式打包机建议直接使用纯英文工作目录（如 `C:\ci\picoco-harness`）并配置 Windows 签名缓存。

---

## 8. 双轨版本管理与上游同步机制

### 8.1 双轨版本号规范

DSH 生态中，社区插件的 `peerDependencies` / `engines` 校验以及模型能力门控（`client_requirements["deepseek-harness"].min_version`）都依赖真实的 **DSH SemVer 版本号**。因此**严禁把 DSH 内核版本号直接改成皮可自己的 `1.0.0`**，必须实行双轨制：

| 版本维度 | 格式示例 | 适用场景 |
|---|---|---|
| **Picoco 产品版本号（对外）** | `0.1.0`、`1.0.0`、`1.1.2` | 官网下载页、安装包文件名（`PicocoHarness-Setup-1.0.0-x64.exe`）、`electron-updater` 版本比较、用户更新日志 |
| **DSH 内核版本号（内部）** | `0.3.0-rc.4` → `0.3.0` → `0.4.0` | 向 `dsh-plugin-manager`、社区插件校验、模型能力门控暴露的真实基座版本 |
| **完整构建标识 / Git Tag** | `v1.0.0+dsh.0.3.0-rc.4` | Git 发布标签、「关于 Picoco Harness」展示（`Picoco Harness v1.0.0 · DSH 内核 0.3.0-rc.4`）、崩溃诊断报告 |

### 8.2 上游同步策略（防范 Developer Preview 破坏性变更）

DSH 目前处于 Developer Preview，迭代频繁且存在不兼容改动：

1. **只追正式 Release 或关键稳定 RC Tag**，绝不盲目追随 `master` 每日提交。
2. **Minimal Core Diff 原则**：维护一份极短的 `docs/UPSTREAM_DIFF.md`，记录所有对上游文件（仅限 `apps/desktop` 壳层配置、品牌资源与极少启动参数）的改动点，确保每次同步可快速 rebase / cherry-pick。
3. **标准同步流程**：
   - 拉取上游新 Tag，创建 `sync/dsh-vX.Y.Z` 分支；
   - 解决 `apps/desktop` 薄壳层冲突，跑通 `@picoco/*` 全量类型检查与单测；
   - 执行 **升级冒烟清单**：① 一键登录与退出吊销 ② 8 折 DeepSeek 流式/深度思考/Prompt Cache ③ 联网搜索/抓取/OCR/ASR/TTS ④ 生图/局部重绘/5 大图像工具/商品图技能 ⑤ 智能干活 PTC 办公任务 ⑥ 安装 2 个社区 DSH 插件 ⑦ 旧版 `~/.picoco-harness` 会话与配置无损升级；
   - 灰度发布节奏：**Canary（内部）→ Beta（5% 灰度）→ Stable（全量）**。

---

## 9. 自动更新、成本透明、安全合规与双站多语言

### 9.1 双层更新架构

1. **桌面壳层更新**：基于 `electron-updater` 托管于皮可自有对象存储与 CDN（国内走阿里云 OSS/ESA，海外走独立加速节点），支持差分增量包、后台静默下载、重启生效、灰度放量、回滚与服务端下发的最低强制升级版本兜底。
2. **皮可业务 Bundle 独立热更新**：`@picoco/dsh-studio`、`@picoco/dsh-ux-simple` 与官方技能包支持独立小版本热更新（带签名校验与回滚机制）；当皮可新上工具或电商工作流时，用户无需重下百 MB 级别安装包。

### 9.2 成本透明与防误消耗保护

- 顶栏/底栏常驻轻量余额胶囊：展示当前可用积分、今日免费体验额度与快捷充值入口；
- 对话回复底栏展示轻量消耗气泡（Token 用量、缓存命中节省、本次扣除积分、`8折` 标识）；
- 「智能干活」模式内置单任务最大步数与单任务积分预警阈值，防止小白跑入死循环误消耗大量积分。

### 9.3 诊断支持与双站多语言

- **一键体检与脱敏日志**：内置网络/授权/运行时自检工具，一键导出脱敏诊断包（自动剥离 API Key、本地敏感路径与任何上游内部字段），并可一键跳转皮可工单/在线客服。
- **双站与多语言同步**：登录页与设置页支持站点切换——国内站 `https://picccai.cn`（默认 `zh-CN`、国内 npm 源与 CDN），国际站 `https://piccc.ai`（支持 `en` / `zh-TW` / `ja` 与国际加速源），与 `PicccAI-CC` 保持一致。

---

## 10. `PicccAI-CC` 服务端配套增量改造清单（暂不动代码）

以下改动**全部为向后兼容的增量调整**，严格遵守 `E:\projects\PicccAI-CC\AGENTS.md` 第 2、3、5 节规范，将在 Phase 1 开工时实施：

| 目标文件 / 模块 | 计划修改内容 | 兼容性保障 |
|---|---|---|
| `src/Piccc.Application/IdentityService.cs` | 在 `IsTrustedWebClientRedirectCore` 与 `IssueWebClientAuthCodeAsync` 中正式放行 `client_id = "picoco-harness"` 以及回调 `picoco://auth/callback`、`http://127.0.0.1:*/picoco/auth/callback`；复用 `0055` 同 `client_id` 加密 Key 复用逻辑并授予完整桌面端 Scopes | 保留 `piccc-chat` 原有校验逻辑不变，无破坏性变更 |
| `src/Piccc.Web/Pages/RemainingPagesModels.cs` | 更新 `ClientAuthorizeModel.OnGetAsync`，根据 `ClientId` 动态展示 `Picoco Harness` 名称、图标与授权说明文案（覆盖 `zh-CN` / `en`） | 原有 `piccc-chat` 展示完全不变 |
| `src/Piccc.Web/OpenApiEndpoints.cs` | ① 新增 `GET /v1/client/bootstrap` 下发默认推荐模型（标明 8 折标识）、推荐技能/精选插件索引、客户端更新/最低版本策略与镜像配置；② 核查 `GET /v1/models` 返回给桌面端的 `is_special_offer`、折扣标签与 `chat_capabilities` 完整且零上游泄露 | 纯新增接口与只增字段，遵循 `PublicPricingCurrencyFields` 白名单 |
| `src/Piccc.Web/Pages/`（官网下载页） | 新增 `/download` 下载引导页，自动识别 Windows / macOS 架构，提供「标准精简版」与「全量离线版」下载入口及更新元数据托管 | 独立新路由，不影响既有页面 |

> **说明**：若后续需要配置客户端公告、更新策略或精选插件清单的后台管理界面，届时再按递增迁移脚本（`0056_*.sql` 起）新增配置项并使用 `INSERT IGNORE`，严禁篡改已发布迁移脚本。

---

## 11. 分阶段实施路线图与验收标准

### Phase 1 · MVP 闭环（预计 2–3 周）

- **核心任务**：
  1. 开发机切换 Node 24.22.3+/26.13.1+ 与 `pnpm@11.28.5`；初始化 `F:\项目\PicocoHarness` Git 仓，接入上游 `dsh-v0.3.0-rc.4`；
  2. 完成 `PicccAI-CC` 后端 `picoco-harness` 授权白名单与 `GET /v1/client/bootstrap` 增量改造（含单元测试）；
  3. 落地 `@picoco/dsh-account`、`@picoco/dsh-llm`、`@picoco/dsh-web-tools` 与 `@picoco/dsh-profile`；
  4. 将 `apps/dsh-piccc` 演进迁入 `@picoco/dsh-studio` 并内置挂载；
  5. 跑通 **Windows x64 精简版**（内置 Node + pnpm + `ripgrep`）NSIS 打包与本地免环境验证。
- **验收标准（DoD）**：
  - 全新无 Node/npm/Python 的 Windows 虚拟机双击安装即可启动；
  - 点击「一键登录皮可 AI」→ 浏览器授权自动回跳 → 默认即用 **8 折 `deepseek-v4.1-flash`** 流畅对话（深度思考、缓存命中均正常）；
  - 对话内可直接联网搜索/抓取/OCR/语音、生图/局部重绘/5 大图像工具/电商商品图生成；
  - 可成功安装并运行至少 2 个社区 DSH 插件；
  - 全局检查确认无上游渠道泄露、未向 DeepSeek 官方遥测域名上报数据。

### Phase 2 · 小白化打磨、双主题与双平台发布（预计 2–3 周）

- **核心任务**：
  1. 完整实现 `@picoco/dsh-ux-simple`：「对话与创作 / 智能干活」双模式（自动融合 PTC 与 `run_code` 人话折叠卡）、隐藏「开发者模式」开关、默认工作区 `~/Documents/PicocoWorkspace`、三档人话权限与敏感目录黑名单；
  2. 严格按皮可 `DESIGN.md` v3.1 完成浅/深双主题视觉、首页场景卡、顶栏余额胶囊与消耗气泡；
  3. 接通精简版 Python + Office 运行时后台静默预热/按需国内 CDN 下载与全量离线版构建选项；
  4. 接通 `npmmirror` 默认镜像、中文 `allowBuilds` 提示、`~/.dsh` 可选导入向导、一键体检脱敏日志；
  5. 配置 Windows 代码签名、`electron-updater` 自动更新与皮可官网 `/download` 页，同步补齐 **macOS（`arm64` + `x64`）** 打包、签名与公证。
- **验收标准（DoD）**：
  - 非技术用户在零配置引导下完成登录、对话、出图、做商品套图与整理 Excel/PPT；
  - 浅色/深色模式下视觉符合 `DESIGN.md` v3.1（无纯黑实心控件、静止态无滥用阴影、发丝线利落）；
  - 安装包差分自动更新与回滚实测通过。

### Phase 3 · 生态深化与持续运营（持续迭代）

- **核心任务**：
  1. 接入皮可精选插件市场与业务 Bundle 独立热更新；
  2. 分期接入皮可特色工坊：拼豆图纸（`/v1/beads/patterns`）、2.5D 闪卡、模特换装/试穿、视频复刻、漫剧/无限画布/AI 建站；
  3. 补齐国际站（`piccc.ai`）与 `en / zh-TW / ja` 多语言适配；
  4. 建立基于上游 Release 的常态化 Canary → Beta → Stable 同步发布管线。

---

## 附录：关键参考路径

- **上游仓库**：`https://github.com/deepseek-ai/deepseek-harness`（`BRAND_GUIDELINES.zh.md`、`docs/architecture.md`、`apps/desktop`、`scripts/primary-runtime`）
- **皮可设计规范**：`E:\projects\PicccAI-CC\DESIGN.md`
- **皮可工程与红线规范**：`E:\projects\PicccAI-CC\AGENTS.md`
- **现有 DSH 插件资产**：`E:\projects\PicccAI-CC\apps\dsh-piccc`
- **现有认证与开放 API 资产**：
  - `E:\projects\PicccAI-CC\src\Piccc.Web\OpenApiEndpoints.cs`
  - `E:\projects\PicccAI-CC\src\Piccc.Web\Pages\ClientAuthorize.cshtml`
  - `E:\projects\PicccAI-CC\src\Piccc.Web\Pages\DeviceAuthorize.cshtml`
  - `E:\projects\PicccAI-CC\src\Piccc.Web\Pages\RemainingPagesModels.cs`
  - `E:\projects\PicccAI-CC\src\Piccc.Application\IdentityService.cs`
  - `E:\projects\PicccAI-CC\db\core\0048_deepseek_tools_pool_and_client_auth.sql`
  - `E:\projects\PicccAI-CC\db\core\0055_api_key_limits_and_client_auth_reuse.sql`
