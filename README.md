# 研镜 CS-Baoyan-Copilot

面向计算机专业保研复试的 AI 模拟面试官。当前版本是一个零依赖静态 Web MVP，聚焦脱敏简历输入、面试策略生成、强/弱 COM 模拟追问和复盘报告闭环。

## 已完成能力

- 脱敏简历输入与虚构样例简历。
- 强 COM 基础面、弱 COM 导师面、混合压力面三种模式。
- 简历亮点、风险点、备考精力分配和预计追问生成。
- 连续追问式模拟面试，支持轮次、倒计时和结束复盘。
- 五维评分、逐题点评、高分回答方向和下一轮训练计划。
- 复盘报告 Markdown 导出。
- 本地静态服务与烟测脚本。

## 在线访问

```text
http://152.136.100.178
```

服务器部署记录见 `DEPLOYMENT_RESULT.md`。

## 本地运行

无需安装依赖，直接用 Node 内置模块启动：

```bash
node server.js
```

启动后访问：

```text
http://localhost:4173
```

如果只是本地查看，也可以直接用浏览器打开 `app/index.html`。

## LLM 配置

不配置 API key 时，应用会自动使用本地规则兜底，闭环仍可完整演示。要启用后端 LLM 代理，请设置：

```bash
YANJING_API_KEY=你的令牌
YANJING_API_BASE_URL=https://ai.space.cx/v1
YANJING_MODEL=gpt-5.4
YANJING_REASONING_EFFORT=medium
YANJING_API_TIMEOUT_MS=30000
```

后端会优先调用 `/v1/responses`，并设置 `store: false`，失败时回退到兼容的 `/v1/chat/completions`。为保证 Demo 响应速度，服务端会把前端状态压缩为必要的目标配置、策略摘要、最近几轮问答和本地评分底稿，再发送给模型。

服务器部署时可将真实 key 写入 `/etc/yanjing-cs-baoyan.env`：

```bash
YANJING_API_KEY=你的令牌
```

## 闭环测试

```bash
node scripts/smoke-test.js
```

烟测会验证：

- 样例简历可以生成策略。
- 空泛回答会触发追问。
- 面试记录可以生成复盘报告。

静态服务链路测试：

```bash
node scripts/server-smoke-test.js
```

## 文件结构

```text
app/
  index.html
  styles.css
  data.js
  app.js
scripts/
  smoke-test.js
  server-smoke-test.js
server.js
netlify.toml
vercel.json
DEPLOYMENT_TODO.md
CS保研AI模拟面试官_16小时项目完成方案.md
```

## 隐私说明

请勿在 Demo、仓库或公网环境中输入真实姓名、手机号、邮箱、身份证号、未公开论文细节或其他敏感信息。当前版本默认使用虚构样例简历，不做数据库持久化。

## 技术说明

当前版本刻意选择零依赖实现，原因是挑战时间有限且本地 npm 执行策略受限。这样可以确保在没有 API key、没有依赖安装、没有网络权限时仍能演示完整产品闭环。

后续如要升级为 Next.js，可复用当前 `data.js` 和 `app.js` 中的业务逻辑，并把现有 `/api/strategy`、`/api/interview`、`/api/report` 迁移为框架内 API route。
