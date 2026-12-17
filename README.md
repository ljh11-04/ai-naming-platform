# AI 起名平台（多模型流式版）

输入起名需求，AI **流式**生成 3 组名字与寓意；支持在 **豆包 / DeepSeek / 通义千问 / Kimi** 四个模型间一键切换；起名历史自动保存到 **Supabase**；可一键部署到 **Vercel**。

> 本项目按《实验操作文档：AI 起名平台（豆包项目模式）》完成，已实现文档要求的全部基础功能，并额外实现了「风格选择」「历史记录查询」「配置自检接口」「本地端到端测试」。

---

## 一、功能特性

- **流式输出（SSE）**：名字和寓意逐字显示，不用等整段生成完。
- **多模型切换**：`modelConfigMap` 集中管理 4 家模型配置，后端只有一套统一调用代码。
- **3 组名字方案**：每组含读音、寓意、出处/解释、适合场景，Markdown 排版。
- **风格选择（拓展任务·拔高）**：国风古典 / 现代简约 / 英文名字 / 不限风格。
- **历史记录**：每次生成自动写入 Supabase `name_history` 表，页面可查看最近 20 条。
- **密钥安全**：所有密钥只从环境变量读取，`.env` 已被 `.gitignore` 忽略，不会上传 GitHub。
- **优雅降级**：未配置密钥 / 未配置数据库时，页面和接口给出明确提示而不是崩溃。
- **本地自检**：`npm test` 用 mock 上游验证完整链路，无需真实密钥。

## 二、技术栈与目录结构

- 前端：原生 HTML + CSS + JavaScript（无外部 CDN 依赖，Vercel 静态托管）
- 后端：Vercel Serverless Functions（Node.js，`api/*.js`），原生 `fetch` 调用 OpenAI 兼容接口
- 数据库：Supabase（PostgreSQL），`@supabase/supabase-js`
- 部署：Vercel；代码托管：GitHub

```
ai-naming-platform/
├── index.html              # 前端页面（模型下拉、需求输入、流式结果、历史记录）
├── package.json            # 依赖与脚本
├── vercel.json             # Vercel 函数超时配置
├── .gitignore              # 忽略 .env / node_modules / .vercel
├── .env.example            # 环境变量模板（复制为 .env 后填写）
├── api/
│   ├── name.js             # 核心：modelConfigMap + 统一流式调用 + Supabase 落库
│   ├── history.js          # GET 历史记录
│   └── config.js           # GET 前端配置（模型/风格/密钥是否已配置，不返回密钥）
├── sql/
│   └── schema.sql          # 建表 + 索引 + RLS 策略（调试版/正式版）
├── scripts/
│   └── local-dev-server.js # 零依赖本地预览服务器（不用装 Vercel CLI 也能跑）
└── test/
    └── run-tests.js        # 端到端自检（npm test，24 项断言）
```

## 三、本地运行（3 步）

```bash
# 1. 安装依赖
npm install

# 2. 复制环境变量模板并填入至少一个模型的密钥（详见第四节）
cp .env.example .env

# 3. 启动本地服务
npm run dev
```

浏览器打开 <http://localhost:3000> 即可。

> 也可以用 Vercel 官方 CLI 本地开发（会自动识别 `api/` 目录）：`npx vercel dev`。
> 运行自检：`npm test`（不依赖真实密钥，会启动 mock 上游验证 SSE 全链路）。

## 四、配置模型密钥

复制模型平台文档里的 **curl 示例**，从中提取 `baseURL`、`model`、`Authorization` 后的密钥，填入 `.env`。**最可靠的方式永远是以你自己控制台 / curl 示例里的值为准。**

| 模型 | baseURL（OpenAI 兼容网关） | 默认 model（可被环境变量覆盖） | 密钥环境变量 |
|---|---|---|---|
| 豆包·火山方舟 | `https://ark.cn-beijing.volces.com/api/v1` | `doubao-seed-2-2-turbo-261215`（也可填 `ep-xxxx` 接入点 ID） | `DOUBAO_API_KEY` |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-v4-flash` | `DEEPSEEK_API_KEY` |
| 通义千问 DashScope | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` | `QWEN_API_KEY` |
| Kimi·月之暗面 | `https://api.moonshot.cn/v1` | `moonshot-v1-8k` | `KIMI_API_KEY` |

说明：

1. **豆包 baseURL**：实验文档给的是 `/api/v1`（实测当前仍可用）；火山官方新文档示例为 `/api/v3`，若调用返回 404，把 `DOUBAO_BASE_URL` 改成 `https://ark.cn-beijing.volces.com/api/v3` 即可。豆包的 `model` 可直接填模型名，也可在控制台创建「推理接入点」后填 `ep-2024xxxx-xxxxx`。
2. **DeepSeek**：旧模型名 `deepseek-chat` 已计划停用，新模型名为 `deepseek-v4-flash` / `deepseek-v4-pro`；若你的账号仍可用旧名，可把 `DEEPSEEK_MODEL` 改成 `deepseek-chat`。
3. **通义千问必须用 `compatible-mode/v1` 地址**，普通地址不兼容 OpenAI 协议。
4. **Kimi**：经典模型名 `moonshot-v1-8k` 稳定可用；若控制台已提供 `kimi-k2` / `kimi-k3` 系列，把 `KIMI_MODEL` 改成对应名称。
5. 四个平台都提供 OpenAI 兼容网关，请求路径统一为 `{baseURL}/chat/completions`，鉴权头统一为 `Authorization: Bearer <密钥>`，所以后端只需一套调用代码。

## 五、配置 Supabase 历史记录

1. 登录 <https://supabase.com>，新建项目，等待数据库初始化完成。
2. 左侧 **SQL Editor → New query**，把 [`sql/schema.sql`](./sql/schema.sql) 全部内容粘贴进去并 **Run**。
3. 左侧 **Project Settings → API**，复制 `Project URL` 和 `anon public` 密钥，填入 `.env`：
   ```env
   SUPABASE_URL=https://你的项目ref.supabase.co
   SUPABASE_ANON_KEY=你的anon公钥
   ```
4. **RLS 权限（重要）**：
   - **课堂调试最快跑通**：在 SQL Editor 执行 `alter table name_history disable row level security;`（或直接用 `schema.sql` 中方案 A）。注意这会让表对匿名访问完全开放，仅限调试。
   - **正式上线**：使用 `schema.sql` 方案 B，开启 RLS 并只授予 `anon` 角色 `insert` / `select` 权限。若后端配置了 `SUPABASE_SERVICE_ROLE_KEY`（仅在后端使用，绕过 RLS），写入更安全；但前端历史列表用 anon key 读取，仍需 `select` 策略。

## 六、推送到 GitHub

```bash
git init
git add .
git commit -m "AI起名平台：多模型流式生成 + Supabase历史记录"
# 在 GitHub 新建空仓库后：
git branch -M main
git remote add origin https://github.com/<你的用户名>/ai-naming-platform.git
git push -u origin main
```

> 提交前确认 `.env`、`node_modules/`、`.vercel/` 都已被 `.gitignore` 忽略：
> `git status` 中不应出现 `.env`。

## 七、部署到 Vercel

1. 打开 <https://vercel.com>，用 GitHub 账号登录。
2. **Add New → Project**，导入刚才推送的 `ai-naming-platform` 仓库。
3. Vercel 会自动识别：根目录 `index.html` 作为静态首页，`api/*.js` 作为 Serverless 函数，无需额外构建配置（`vercel.json` 仅设置函数超时）。
4. 在 **Settings → Environment Variables** 中，把本地 `.env` 里的变量**逐个原样填入**（至少一个模型密钥 + Supabase 两项），并勾选 Production / Preview / Development 环境。
5. 点击 **Deploy**，等待约 1 分钟，拿到 `https://ai-naming-platform-xxx.vercel.app` 公网网址，外网即可访问。
6. 以后每次 `git push` 到 `main`，Vercel 会自动重新部署。

## 八、常见踩坑（对应实验文档第九节）

- **密钥写在代码里会泄露**：一律用环境变量；`.env` 绝不提交 GitHub。
- **通义千问报错**：确认用的是 `compatible-mode/v1` 兼容地址。
- **切换模型报错**：回到该模型官方 curl 文档，核对 `baseURL`、`model`、鉴权方式（`Authorization: Bearer`）。
- **看不到历史记录**：先确认 `sql/schema.sql` 已执行成功，再检查 RLS 策略 / 是否用了正确的 anon key。
- **Vercel 上能打开页面但生成报错**：99% 是环境变量没配或没勾选 Production 环境；配置后需重新 Deploy。
- **流式不逐字显示**：确认没有被反向代理缓冲（代码已设置 `X-Accel-Buffering: no` 与 `Cache-Control: no-transform`）。

## 九、拓展任务怎么加新模型

只需两步，**不用改主调用代码**：

1. 在 `api/name.js` 的 `modelConfigMap` 中增加一项（含 `baseURL`、`apiKey`、`model`、`apiKeyEnv`），并在 `.env.example` 增加对应变量；
2. 在 `index.html` 的模型下拉中增加一个 `<option>`（或由 `/api/config` 自动返回，前端已动态渲染）。

因为所有兼容 OpenAI 协议的模型都走同一套 `streamOpenAICompatible` 逻辑，新增配置即可复用。

## 十、思考题参考答案（详见实验报告）

1. **流式 vs 一次性返回**：流式是 SSE 分片、边生成边显示，首字延迟低、体验好、可中途停止；一次性返回要等整段生成完，等待时间长、无法中途看到内容。
2. **modelConfigMap 的好处**：配置与调用逻辑分离，新增/切换模型只改配置；一套统一代码适配多家兼容网关，易维护、易扩展、密钥集中管理。
3. **为什么优先选 curl**：curl 是原始 HTTP 请求，能完整看到地址、请求头、请求体和鉴权方式，便于理解底层原理和排查错误；SDK 把这些细节封装隐藏了。入门阶段用 curl 更利于学习。
4. **AI 的赋能作用**：AI 承担了代码生成、SQL 生成、接口对接、排错解释、文档撰写等工作，让零基础学生把精力放在“理解架构与业务流程”上，快速把想法变成可部署的产品。
