# 公司食堂共享菜单 H5 · 大陆免 VPN 部署手册（Sealos 国内区）

本应用已实现 **前后端一体化、单容器单端口 `8080`、本地离线中文 OCR（无需任何 API Key / 外网模型下载）、内置 SQLite 持久化**。零外部 CDN、零 Google Fonts，部署到国内节点后 **微信群内免 VPN 直接打开**。

## 方式一：Sealos 国内区（最省心，免自行 ICP 备案）

1. **构建并推送镜像**（在任意装有 Docker 的电脑执行）：
   ```bash
   docker build -t canteen-menu-h5:latest .
   # 推送到阿里云容器镜像服务（ACR）个人免费版 / 腾讯云 TCR / 或任意仓库
   docker tag canteen-menu-h5:latest <你的仓库地址>/canteen-menu-h5:latest
   docker push <你的仓库地址>/canteen-menu-h5:latest
   ```
2. **登录 Sealos 国内区**：打开 `https://cloud.sealos.run`（北京或杭州节点，支持微信扫码登录）。
3. **打开「应用管理」→「新建应用」**，按以下参数填写（免数据库、免环境变量密钥）：
   - **应用名称**：`canteen-menu-h5`
   - **镜像名**：填入第 1 步推送的镜像地址
   - **CPU / 内存**：建议 `1 Core / 1Gi–2Gi`
   - **容器端口**：`8080`，勾选 **「外网访问」**（Sealos 会自动分配大陆免 VPN 可直连的 HTTPS 二级域名）
   - **本地存储**：挂载路径 `/app/data`，容量 `2Gi`（保存数据库与上传照片，重启/发版不丢失）
   - **环境变量**（可选，默认已内置）：`APP_TIMEZONE=Asia/Shanghai`
4. 点击 **「部署应用」**，等待约 1 分钟状态变为 `Running`，点击平台生成的外网 HTTPS 链接即可直接发到公司微信群使用。

## 方式二：Docker Compose 一键运行（任意国内云主机 / 公司内网 / NAS）

```bash
docker compose up -d --build
```
访问 `http://<服务器IP或域名>:8080` 即可，数据持久化在当前目录 `./data/` 下。

## 本地开发/调试启动

```bash
# 1. 构建前端 H5
cd frontend && pnpm install && pnpm build

# 2. 启动单端口一体化服务
cd ../backend
.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8080
```
打开 `http://127.0.0.1:8080` 即可体验完整应用，健康检查接口为 `/api/health`。
