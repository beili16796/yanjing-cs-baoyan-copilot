# 研镜项目完成情况与部署待办

## 我已完成

- 创建零依赖静态 Web MVP。
- 实现脱敏简历输入、样例简历、隐私格式检测。
- 实现强 COM、弱 COM、混合压力三种面试模式。
- 实现面试策略卡：亮点、风险点、训练比例、预计追问。
- 实现模拟面试：倒计时、轮次、对话流、连续追问。
- 实现复盘报告：五维评分、逐题复盘、高分回答方向、下一轮计划。
- 实现报告 Markdown 导出。
- 创建 Node 静态服务器 `server.js`。
- 创建烟测脚本 `scripts/smoke-test.js`。
- 创建静态服务烟测脚本 `scripts/server-smoke-test.js`。
- 编写 README 和本部署待办文档。
- 已实际部署到腾讯云服务器，公网地址为 `http://152.136.100.178`。
- 已创建低权限 `reviewer` 用户并添加挑战 PDF 中的两个评审 SSH 公钥。

详细部署结果见 `DEPLOYMENT_RESULT.md`。

## 你需要手动完成或确认

### 1. 公网部署

#### 推荐路径：腾讯云 Ubuntu 22.04 + Docker + Nginx 静态部署

你的服务器信息：

- 公网 IPv4：`152.136.100.178`
- 系统：Ubuntu 22.04
- 用户名：优先使用 `ubuntu`
- 推荐访问地址：`http://152.136.100.178`

下面命令分为“本地 PowerShell”和“服务器 Ubuntu 终端”两部分。

##### 1.1 在本地 PowerShell 打包项目

在本项目根目录执行：

```powershell
Compress-Archive -Path .\app, .\README.md, .\DEPLOYMENT_TODO.md, .\server.js, .\scripts, .\netlify.toml, .\vercel.json, .\.gitignore -DestinationPath .\yanjing-deploy.zip -Force
```

##### 1.2 登录服务器

如果还没有服务器登录密码，先在腾讯云控制台点击“重置密码”，用户一般是 `ubuntu`。重置后如控制台提示重启，请先重启实例。

本地 PowerShell 登录：

```powershell
ssh ubuntu@152.136.100.178
```

第一次连接时输入：

```text
yes
```

然后输入你在腾讯云设置的服务器密码。

##### 1.3 上传压缩包到服务器

另开一个本地 PowerShell 窗口，在本项目根目录执行：

```powershell
scp .\yanjing-deploy.zip ubuntu@152.136.100.178:/tmp/yanjing-deploy.zip
```

如果本机 `scp` 不可用，可以用腾讯云控制台的“文件管理”把 `yanjing-deploy.zip` 上传到 `/tmp/yanjing-deploy.zip`。

##### 1.4 在服务器解压到 `/opt/yanjing`

回到服务器 Ubuntu 终端执行：

```bash
sudo apt-get update
sudo apt-get install -y unzip
sudo mkdir -p /opt/yanjing
sudo rm -rf /opt/yanjing/*
sudo unzip -o /tmp/yanjing-deploy.zip -d /opt/yanjing
sudo chown -R ubuntu:ubuntu /opt/yanjing
ls -la /opt/yanjing
ls -la /opt/yanjing/app
```

##### 1.5 用 Docker + Nginx 启动静态站点

```bash
docker --version
sudo docker rm -f yanjing 2>/dev/null || true
sudo docker run -d --name yanjing --restart unless-stopped -p 80:80 -v /opt/yanjing/app:/usr/share/nginx/html:ro nginx:1.27-alpine
sudo docker ps --filter name=yanjing
curl -I http://127.0.0.1
```

如果 `docker --version` 报错，执行：

```bash
sudo apt-get update
sudo apt-get install -y docker.io
sudo systemctl enable --now docker
docker --version
```

然后重新执行上面的 `docker run` 命令。

##### 1.6 放通腾讯云防火墙 / 安全组

在腾讯云控制台当前实例页面：

1. 打开“防火墙”或“安全组”。
2. 添加入站规则：
   - 协议：`TCP`
   - 端口：`80`
   - 来源：`0.0.0.0/0`
   - 策略：允许
3. 确认 `22` 端口也允许你的 IP 或 `0.0.0.0/0`，否则 SSH 会连不上。

服务器内部如果启用了 UFW，再执行：

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw status
```

如果显示 `Status: inactive`，说明 UFW 没启用，不影响访问。

##### 1.7 访问验证

在本地浏览器打开：

```text
http://152.136.100.178
```

服务器上也可以验证：

```bash
curl -I http://127.0.0.1
curl -I http://152.136.100.178
sudo docker logs --tail 50 yanjing
```

##### 1.8 添加挑战方要求的 SSH 公钥

PDF 要求云服务器添加 2 个公钥，方便评审登录服务器查看环境和最后部署时间。请在服务器 Ubuntu 终端执行：

```bash
sudo mkdir -p /home/ubuntu/.ssh
sudo touch /home/ubuntu/.ssh/authorized_keys

KEY1='ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIDuSpd2QiAYU0Er1upObsQitqG5JQ3senYa2imOvcDQl lbh@MacBookPro.local'
KEY2='ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAICsR0FbL2EzGpR8FytEKni4UFIznz8XiT+xHnX2puF/M di@Dis-MacBook-Air.local'

sudo grep -qxF "$KEY1" /home/ubuntu/.ssh/authorized_keys || echo "$KEY1" | sudo tee -a /home/ubuntu/.ssh/authorized_keys >/dev/null
sudo grep -qxF "$KEY2" /home/ubuntu/.ssh/authorized_keys || echo "$KEY2" | sudo tee -a /home/ubuntu/.ssh/authorized_keys >/dev/null

sudo chown -R ubuntu:ubuntu /home/ubuntu/.ssh
sudo chmod 700 /home/ubuntu/.ssh
sudo chmod 600 /home/ubuntu/.ssh/authorized_keys
sudo tail -n 5 /home/ubuntu/.ssh/authorized_keys
```

##### 1.9 更新部署时的常用命令

后续如果本地改了代码，重复执行：

本地 PowerShell：

```powershell
Compress-Archive -Path .\app, .\README.md, .\DEPLOYMENT_TODO.md, .\server.js, .\scripts, .\netlify.toml, .\vercel.json, .\.gitignore -DestinationPath .\yanjing-deploy.zip -Force
scp .\yanjing-deploy.zip ubuntu@152.136.100.178:/tmp/yanjing-deploy.zip
```

服务器 Ubuntu 终端：

```bash
sudo rm -rf /opt/yanjing/*
sudo unzip -o /tmp/yanjing-deploy.zip -d /opt/yanjing
sudo chown -R ubuntu:ubuntu /opt/yanjing
sudo docker restart yanjing
curl -I http://127.0.0.1
```

##### 1.10 常见问题排查

查看容器：

```bash
sudo docker ps -a --filter name=yanjing
```

查看日志：

```bash
sudo docker logs --tail 100 yanjing
```

查看 80 端口占用：

```bash
sudo ss -tulpn | grep ':80'
```

如果 80 端口被占用，可以先临时改用 4173 端口：

```bash
sudo docker rm -f yanjing 2>/dev/null || true
sudo docker run -d --name yanjing --restart unless-stopped -p 4173:80 -v /opt/yanjing/app:/usr/share/nginx/html:ro nginx:1.27-alpine
```

然后在腾讯云防火墙放通 `4173`，访问：

```text
http://152.136.100.178:4173
```

如果使用腾讯云、阿里云、火山云等云服务器：

1. 上传项目文件到服务器。
2. 安装 Node.js 18 或更高版本。
3. 在项目根目录运行：

```bash
node server.js
```

4. 建议用 PM2 / systemd / Docker 守护进程，而不是直接依赖交互式终端。
5. 用 Nginx 或安全组开放公网端口。
6. 如果挑战方要求登录服务器查看环境，请按 PDF 要求添加指定 SSH 公钥。

如果使用 Vercel / Netlify / Cloudflare Pages：

1. 将仓库推到 GitHub public 仓库。
2. Netlify 可以直接读取 `netlify.toml`，发布目录为 `app`。
3. Vercel 可读取 `vercel.json`，将静态文件映射到 `app` 目录。
4. Cloudflare Pages 可手动设置发布目录为 `app`，构建命令留空。

### 2. GitHub 仓库

挑战要求仓库为 public，建议：

- 初始化 git 仓库。
- 分功能多次 commit，而不是最后一次性提交。
- 不提交真实简历、API key、`.env`。

### 3. Demo 使用数据

请优先使用应用内置的“样例”按钮，不要录入真实简历。若需要展示更贴近本人经历的版本，请先脱敏：

- 姓名替换为“同学 A”。
- 学校替换为“某高校”。
- 论文题目替换为方向描述。
- 手机、邮箱、学号全部删除。

## 当前限制

- 当前版本已接入后端 LLM 代理，同时保留本地规则兜底；公网演示建议确认 `/api/health` 返回 `hasKey:true`。
- 没有账号系统和数据库。
- 没有 PDF 简历解析。
- 没有语音输入或 TTS。
- 当前工具会话中无法长期保留后台 Node 进程，但 `node server.js` 前台运行和 `scripts/server-smoke-test.js` 验证均已通过。

这些限制是有意取舍：优先保证 16 小时内完成可演示的核心训练闭环。
