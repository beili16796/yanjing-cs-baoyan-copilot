# 研镜公网部署结果

部署时间：2026-05-24 21:10:10 +08:00  
服务器：腾讯云 Ubuntu 22.04  
公网地址：http://152.136.100.178  
项目目录：`/opt/yanjing-cs-baoyan`

## 已完成

- 已将项目上传并解压到专用目录 `/opt/yanjing-cs-baoyan`。
- 已使用 systemd 启动 Node 服务，并通过服务器现有 Nginx 的默认 IP 站点反向代理。
- 已保留原有域名代理配置，不影响 `csresearchdiscovery.site` 与 `api.csresearchdiscovery.site`。
- 已创建低权限评审用户 `reviewer`。
- 已将挑战 PDF 中的 2 个评审 SSH 公钥添加到 `/home/reviewer/.ssh/authorized_keys`。
- `reviewer` 没有 sudo 权限，也没有 docker 组权限。
- 已在服务器写入部署信息：
  - `/opt/yanjing-cs-baoyan/DEPLOYED_INFO.txt`
  - `/opt/yanjing-cs-baoyan/REVIEWER_README.txt`
  - `/home/reviewer/README_REVIEW.txt`
- 已配置 LLM 代理参数：
  - Base URL：`https://ai.space.cx/v1`
  - Model：`gpt-5.4`
  - Reasoning effort：`medium`
  - Prompt mode：compact context
  - Response storage：disabled
  - 当前服务器已写入 API key，`/api/health` 显示 `hasKey:true`。

## 验证结果

本地公网验证已通过：

```text
http://152.136.100.178
```

返回页面包含“研镜”，静态资源 `/app.js` 可访问。

2026-05-24 21:32 左右完成线上 LLM 闭环实测：

- `/api/health` 返回 `model:gpt-5.4`、`reasoningEffort:medium`、`promptMode:compact`、`hasKey:true`、`storage:disabled`。
- `/api/strategy` 成功返回针对清华计算机系 / 交叉信息院、多模态方向的策略分析。
- `/api/interview` 成功基于一条空泛回答生成连续追问。
- `/api/report` 成功生成导师视角复盘总结、评分与改进建议。

服务器验证命令：

```bash
curl -I http://127.0.0.1
curl -I http://152.136.100.178
systemctl is-active nginx
systemctl is-active yanjing-cs-baoyan
curl http://127.0.0.1/api/health
cat /opt/yanjing-cs-baoyan/DEPLOYED_INFO.txt
```

## 评审登录信息

评审可使用 PDF 中给出的私钥对应公钥，以低权限用户登录：

```bash
ssh reviewer@152.136.100.178
```

登录后可查看：

```bash
cat ~/README_REVIEW.txt
cat /opt/yanjing-cs-baoyan/DEPLOYED_INFO.txt
ls -la /opt/yanjing-cs-baoyan
curl -I http://127.0.0.1
curl http://127.0.0.1/api/health
```

## 实际部署方式说明

原计划使用 Docker + Nginx 容器占用 80 端口，但服务器上已有系统 Nginx 占用 80 端口，并且已有旧项目容器运行在 5173、8000 等端口。为了避免破坏原有服务，最终采用：

- 系统 Nginx 继续监听 80。
- Node 服务 `yanjing-cs-baoyan` 监听 `127.0.0.1:4173`。
- 默认 IP 站点 `server_name _` 反向代理到 Node 服务。
- 原有域名站点配置保持不变。

当前 Nginx 默认站点核心配置：

```nginx
server {
    listen 80 default_server;
    listen [::]:80 default_server;

    server_name _;
    location / {
        proxy_pass http://127.0.0.1:4173;
    }
}
```

## 后续更新部署

本地重新打包：

```powershell
Compress-Archive -Path .\app, .\README.md, .\DEPLOYMENT_TODO.md, .\DEPLOYMENT_RESULT.md, .\server.js, .\scripts, .\netlify.toml, .\vercel.json, .\.gitignore -DestinationPath .\yanjing-deploy.zip -Force
```

上传：

```powershell
scp .\yanjing-deploy.zip ubuntu@152.136.100.178:/tmp/yanjing-deploy.zip
```

服务器更新：

```bash
sudo rm -rf /opt/yanjing-cs-baoyan/*
sudo unzip -o /tmp/yanjing-deploy.zip -d /opt/yanjing-cs-baoyan
sudo chown -R ubuntu:ubuntu /opt/yanjing-cs-baoyan
sudo systemctl reload nginx
curl -I http://127.0.0.1
```
