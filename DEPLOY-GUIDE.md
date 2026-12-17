# AI 起名平台 · 零基础部署三步（先看我）

> 这份指南面向“第一次把项目跑上公网”的同学。完整技术说明见 `README.md`，实验原理与四道思考题答案见《AI起名平台-实验报告.docx》。

## 你将得到

- 一个托管在 GitHub 上的代码仓库（老师可直接查看）
- 一个可公开访问的 Vercel 网址（电脑、手机都能打开）
- 起名历史自动保存到 Supabase 数据库

## 第 0 步：准备账号与密钥

需要以下免费账号（都用邮箱即可注册）：

| 平台 | 用途 | 入口 |
|---|---|---|
| GitHub | 托管代码 | https://github.com |
| Vercel | 部署网站（可用 GitHub 一键登录） | https://vercel.com |
| Supabase | 起名历史数据库（可用 GitHub 登录） | https://supabase.com |
| 大模型平台（任选其一） | 提供 AI 起名能力 | 豆包火山方舟 / DeepSeek / 阿里云百炼 / Kimi 开放平台 |

至少准备**一个**大模型 API Key（用哪个模型就申请哪个，四个模型的代码都已写好）。

---

## 第 1 步：把代码放到 GitHub（二选一）

> ✅ **本项目已由豆包协助推送到 GitHub，无需再做下面的推送操作。**
> 仓库地址（公开，可直接查看 / 导入 Vercel）：<https://github.com/ljh11-04/ai-naming-platform>
> 分支 `main`，最新提交 `b05d45a`，共 17 个文件。若以后本地改了代码，可再用下面的「方式 B」或让豆包帮忙更新。

### 方式 A：让豆包帮你推（最省事，推荐）

**不需要安装 Git，也不需要把云电脑浏览器交给豆包接管。**

1. 在对话里回复豆包：**开始授权**。
2. 豆包会立刻发你一个 **15 分钟内有效**的一次性验证码和授权链接。
3. 用**你自己的手机或电脑浏览器**打开 <https://github.com/login/device>，输入验证码，登录你的 GitHub 账号，点 **Authorize** 授权。
4. 回到对话回复豆包“好了”，豆包会自动创建公开仓库并把代码推送上去。

> 原理：GitHub 设备授权码可以在任意设备的浏览器里输入，授权后豆包这边的程序会自动拿到凭证完成推送。你在自己设备上操作即可，不用接管云电脑。

### 方式 B：自己在电脑上推送（双击脚本）

1. 解压本压缩包，进入 `ai-naming-platform` 文件夹。
2. 先在 <https://github.com/new> 新建一个**空**的公开仓库：
   - Repository name 填 `ai-naming-platform`
   - 选择 **Public**
   - **不要**勾选 Add a README file / .gitignore / license（保持空仓库，否则首次推送会冲突）
   - 点绿色 **Create repository**
3. 双击文件夹里的 **`push-to-github.bat`**，按提示粘贴刚建好的仓库地址（形如 `https://github.com/你的用户名/ai-naming-platform.git`），回车。
4. 弹出 GitHub 登录窗口时完成登录授权，看到“推送成功”即完成。

> 若提示“缺少 Git”：按脚本里的链接安装 Git for Windows（一路 Next），装完重新双击脚本。
>
> **不想装 Git？** 可用 GitHub 网页直接上传：新建仓库后点 “uploading an existing file”，把本文件夹内的**全部内容**拖进去（包含 `.gitignore`、`.env.example` 这类点开头的文件；可在资源管理器“查看”选项卡里勾选“隐藏的项目”让它们显示），然后点 **Commit changes**。

---

## 第 2 步：Supabase 建表（约 3 分钟）

1. 登录 <https://supabase.com> → **New project**：名字随意（如 `naming`），设置并保存数据库密码，区域选离你近的（如 Northeast Asia / Singapore），等待约 1 分钟初始化完成。
2. 左侧 **SQL Editor → New query**，用记事本/VS Code 打开本项目的 `sql/schema.sql`，全选复制，粘贴到 SQL 编辑器，点 **Run**（或按 `Ctrl+Enter`），看到 **Success** 即建表成功。
3. 左侧 **Project Settings → API**，复制以下两项：
   - **Project URL**（形如 `https://xxxxxxxx.supabase.co`）
   - **Project API keys** 中的 **`anon public`** 密钥
4. （可选但更安全）若页面上有 **`service_role`** 密钥，也一并复制，仅在后端使用。
5. **权限说明**：
   - 课堂调试若发现历史记录写不进去，可在 SQL Editor 执行 `alter table name_history disable row level security;` 临时放开（仅调试用）。
   - 正式上线使用 `schema.sql` 中已写好的 RLS 策略（已授予 `anon` 角色插入和查询权限）；若配置了 `SUPABASE_SERVICE_ROLE_KEY`，后端写入会绕过 RLS，更安全。

---

## 第 3 步：Vercel 部署（约 3 分钟）

1. 登录 <https://vercel.com>（建议直接用 GitHub 账号登录）→ **Add New → Project**。
2. 在仓库列表找到 `ai-naming-platform`，点 **Import**。若看不到仓库，点 **Adjust GitHub App Permissions** 授权 Vercel 访问该仓库。
3. 配置页保持默认即可（Framework Preset 选 **Other**，Root Directory 保持根目录）。Vercel 会自动识别根目录的 `index.html` 作为首页、`api/*.js` 作为后端函数，无需额外构建命令。
4. 展开 **Environment Variables**，按下表逐个添加（**至少一个模型密钥 + Supabase 两项**），并勾选 Production / Preview / Development 环境：

| 变量名 | 填什么 | 从哪里获取 |
|---|---|---|
| `DOUBAO_API_KEY` | 豆包密钥（用豆包才填） | 火山方舟控制台 → API Key 管理 |
| `DEEPSEEK_API_KEY` | DeepSeek 密钥（用它才填） | platform.deepseek.com → API Keys |
| `QWEN_API_KEY` | 通义千问密钥（用它才填） | 阿里云百炼 / DashScope → API-KEY 管理 |
| `KIMI_API_KEY` | Kimi 密钥（用它才填） | platform.moonshot.cn → API Key 管理 |
| `SUPABASE_URL` | 第 2 步复制的 Project URL | Supabase → Project Settings → API |
| `SUPABASE_ANON_KEY` | 第 2 步复制的 `anon public` 密钥 | 同上 |
| `SUPABASE_SERVICE_ROLE_KEY` | 可选，`service_role` 密钥 | 同上（仅后端使用，不暴露给浏览器） |

> 模型的 `baseURL` 和 `model` 已有可用默认值（见 `.env.example`），通常**只需填 API_KEY**。若调用报 404 或“模型不存在”，再按 `.env.example` 里的注释或该模型官方 curl 示例核对 `baseURL`、`model`。

5. 点 **Deploy**，等待约 1 分钟，得到形如 `https://ai-naming-platform-xxxx.vercel.app` 的公网网址，打开即可使用。
6. 以后每次 `git push` 到 `main` 分支，Vercel 会自动重新部署。

---

## 验证是否成功

- 打开 Vercel 网址，模型下拉框能正常选择，输入需求后名字**逐字流式出现**。
- 生成一次后刷新页面，“历史记录”里能看到刚生成的内容，说明 Supabase 已连通。
- 若页面能打开但生成报错：99% 是环境变量没填或没勾选 Production 环境；补全后在 Vercel 项目里点 **Redeploy**。

## 常见问题

- **401 / Unauthorized**：模型密钥错误或变量名填错；核对密钥前后是否有多余空格、是否填到了正确的变量名。
- **404 / 模型不存在**：`baseURL` 或 `model` 名不对。豆包可尝试把 `DOUBAO_BASE_URL` 改为 `https://ark.cn-beijing.volces.com/api/v3`；通义必须使用 `compatible-mode/v1` 兼容地址。
- **历史记录为空**：先确认 `sql/schema.sql` 已执行成功，再检查 RLS 策略与 `anon` key 是否正确；调试期可临时 `disable row level security`。
- **Vercel 函数超时**：`vercel.json` 已把起名函数超时设为 60 秒；若模型响应很慢，可在 Vercel 项目 Settings → Functions 中调大超时。
- **密钥安全**：`.env` 已被 `.gitignore` 忽略，不会上传 GitHub；Vercel 环境变量只在服务端使用，不会暴露给浏览器。

## 本地运行（可选，不部署也能在自己电脑跑）

需要 Node.js 18 或以上（命令行执行 `node -v` 查看）。在本项目目录下：

```bash
npm install
copy .env.example .env
# 用记事本打开 .env，填入至少一个模型密钥和 Supabase 信息
npm run dev
```

浏览器打开 <http://localhost:3000> 即可。

---

如平台界面有更新，以各平台官网当前指引为准；实验原理与思考题答案见实验报告。
