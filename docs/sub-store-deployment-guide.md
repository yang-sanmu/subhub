# 自建全平台聚合订阅服务（Sub-Store + Caddy）分阶段实施文档

> **适用场景**：在自有 AWS EC2 / VPS 上通过 Docker 部署 **Sub-Store + Caddy（自动 HTTPS）**，将 **自建 AWS / DigitalOcean 节点 + FSCloud + ssrsub** 整合为可实时联动刷新的统一订阅服务，同时服务 **电脑（Clash Verge Rev / Mihomo）**、**安卓（ClashMi）** 与 **iOS（Shadowrocket 小火箭）** 三端。
>
> **防失忆用法**：本文档拆分为 **阶段 0 ~ 阶段 5**，每个阶段独立闭环、耗时约 5~15 分钟。在任意新对话窗口继续时，打开本仓库工作空间（如 `E:\subhub`），将本文件（`docs/sub-store-deployment-guide.md`）、本地台账（`state.local.md`）与对应阶段的「跨窗口交接提示词」发给 AI，即可零损耗续接。

---

## 一、总体架构与核心设计

```mermaid
flowchart LR
    subgraph Sources["三路节点来源"]
        S1["MyVPS (本地静态池: AWS / DO)"]
        S2["FSCloud (远程订阅)"]
        S3["SSRSub (远程订阅)"]
    end

    subgraph Server["AWS EC2 / VPS (/opt/sub-store)"]
        SS["Sub-Store 容器 (127.0.0.1:3001)"]
        Caddy["Caddy 容器 (80/443 自动 HTTPS)"]
        SSH["SSH 本地端口转发 (仅管理时开启)"]
    end

    subgraph Clients["三端客户端"]
        C1["电脑 Clash Verge Rev (Mihomo)"]
        C2["安卓 ClashMi (Mihomo)"]
        C3["iOS 小火箭 (Shadowrocket)"]
    end

    S1 --> SS
    S2 --> SS
    S3 --> SS
    SS --- Caddy
    SSH -. "管理后台 (零公网暴露)" .-> SS
    Caddy -- "/<SECRET>/api/file/MihomoAll" --> C1
    Caddy -- "/<SECRET>/api/file/MihomoAll" --> C2
    Caddy -- "/<SECRET>/download/collection/AllNodes?target=Shadowrocket" --> C3
```

### 核心设计决策
1. **自动 HTTPS（零手工证书）**：通过 Caddy 监听 `80/443` 自动申请并续期 Let's Encrypt 免费 TLS 证书。
2. **后台零公网暴露**：Sub-Store 管理界面不暴露在公网域名下；Caddy 仅白名单放行订阅拉取路径，访问域名首页直接返回 `404`；平时增删节点通过 `ssh -L` 隧道进后台。
3. **一次刷新全链路联动**：
   * 电脑 Clash 与安卓 ClashMi 拉取 Sub-Store 的 **Mihomo 完整配置链接**，服务端实时拉取最新 FSCloud / ssrsub 节点并与 `MyVPS` 合并注入 `proxies`，客户端点一次“刷新订阅”即同步更新全部节点与规则；
   * iOS 小火箭拉取同一组合订阅的 `target=Shadowrocket` 输出，节点自动同步，分流由小火箭本地配置规则接管。
4. **不与同机 Hysteria2 冲突**：Caddy 容器默认仅映射 `TCP 80` 与 `TCP 443`，不映射 `UDP 443`，避免和同机 `UDP 443`（如 Hysteria2）冲突。
5. **严格手动刷新 + 防机场限流**：服务端与三端客户端均**关闭定时自动刷新**，避免触碰机场每日刷新上限；同时在组合订阅脚本中内置 **10 分钟防连点冷却**，依次刷新电脑 / 安卓 / iOS 三端仅消耗每家机场 **1 次** 额度。
6. **单源失败保留上次快照 + 顶部可见提示**：若 `FSCloud` 或 `SSRSub` 刷新失败（超时 / 403 / 502 / 空节点），自动保留该源上次成功拉取的节点快照不丢失，并在三端节点列表顶部插入醒目的 `⚠️ [来源] 刷新失败-沿用MM-DD HH:mm缓存` 提示项（该提示项自动排除出延迟测速与故障转移组）。

---

## 二、全局状态台账与仓库配套文件

> **安全红线**：本仓库为公开开源库，切勿将你的真实 IP、域名、机场订阅链接、完整 `SECRET_PATH`、SSH 私钥、UUID 或 Reality PrivateKey 写入任何会被 Git 追踪的文件！
>
> 请将 [`../state.example.md`](../state.example.md) 复制为 **`state.local.md`**（已被 `.gitignore` 忽略），仅在本地维护个人环境信息与阶段勾选进度。

### 本仓库配套文件速查
* 编排与反代：[`../deploy/docker-compose.yml`](../deploy/docker-compose.yml)、[`../deploy/Caddyfile`](../deploy/Caddyfile)、[`../deploy/.env.example`](../deploy/.env.example)
* 分流模板与脚本：[`../templates/mihomo-template.yaml`](../templates/mihomo-template.yaml)、[`../templates/substore-safe-collection.js`](../templates/substore-safe-collection.js)、[`../templates/substore-inject-nodes.js`](../templates/substore-inject-nodes.js)
* 本地台账模板：[`../state.example.md`](../state.example.md)（本地副本为 `state.local.md`）

### 阶段总进度总览
- [ ] **阶段 0**：选机验通（拉双机场测试）、安全组放行与 DNS 解析
- [ ] **阶段 1**：EC2 / VPS 容器化部署（Docker + Sub-Store + Caddy 自动 HTTPS）
- [ ] **阶段 2**：Sub-Store 三路节点源与组合订阅 `AllNodes` 搭建
- [ ] **阶段 3**：分流规则与完整 Mihomo 配置 `MihomoAll` 组装
- [ ] **阶段 4**：三端客户端导入（电脑 Clash + 安卓 ClashMi + iOS 小火箭）与全链路验收
- [ ] **阶段 5**：日常增删节点演练与数据备份配置

---

## 阶段 0：选机验通、端口规划与 DNS 解析（Pre-flight）

### 本阶段目标
选出一台 **能稳定拉通 FSCloud 与 ssrsub**、内存充裕、端口无冲突的机器，并把域名 `A` 记录解析到位。

### 前置条件
* 手头已有可 SSH 登录的 AWS EC2 或其他 VPS；
* 手头已有 `FSCloud` 与 `ssrsub` 的原始订阅链接；
* 拥有目标域名的 DNS 解析修改权限。

### 执行步骤

#### 0.1 测试目标机器拉取两家机场的连通性（关键防坑）
登录候选机器，分别用标准客户端 UA 测试两家机场是否返回有效节点（防止机场 Cloudflare 拦截机房 IP 返回 403 / 盾页面）：
```bash
# 测试 FSCloud（替换为真实链接；Bash 下命令前加空格可避免写入 ~/.bash_history）
 curl -iL --max-time 12 -A "clash-verge/v2.2.3" "<FSCLOUD_SUB_URL>" | head -n 25

# 测试 ssrsub
 curl -iL --max-time 12 -A "clash-verge/v2.2.3" "<SSRSUB_SUB_URL>" | head -n 25
```
* **通过标准**：状态码 `HTTP/2 200`（或 `HTTP/1.1 200`），且正文为 YAML（含 `proxies:`）或 Base64 节点串，而非 Cloudflare HTML 拦截页。
* **若某台机器被拦**：直接换你手头的另一台 VPS 重测；纯订阅服务每次刷新仅几十 KB，对 EC2 流量费用几乎为零。

#### 0.2 检查机器资源与 `80 / 443` 端口占用
```bash
free -h                          # 建议可用内存 >= 512MB（512MB 机型建议有 >= 1GB Swap）
sudo ss -tulnp | grep -E ':80 |:443 '
```
* **关键检查**：`TCP 80` 和 `TCP 443` 必须空闲（如果同机在 `UDP 443` 跑了 Hysteria2，只要 **`TCP 443` 空闲** 即可共存）。

#### 0.3 云控制台放行入站端口
在 AWS Security Group（或对应 VPS 防火墙 / `ufw`）放行：
* `TCP 80`（来源 `0.0.0.0/0`，Caddy 自动签发/续期证书必需）
* `TCP 443`（来源 `0.0.0.0/0`，HTTPS 订阅下载必需）
* **不要**对公网放行 `3000` 或 `3001` 端口！

#### 0.4 配置域名 DNS 解析
在域名 DNS 控制台添加一条 `A` 记录：
* 主机记录：`sub`（最终域名为 `sub.<你的域名>`，也可自定义其他低存在感前缀）
* 记录值：选定 VPS 的公网 IPv4
* **注意**：如果使用 Cloudflare DNS，务必将代理状态设为 **「仅限 DNS（灰云）」**，确保 Caddy 可直连完成 ACME TLS 证书签发。

### 本阶段验收标准（Definition of Done）
- [ ] 目标机器实测拉取 `FSCloud` 与 `ssrsub` 均返回 `200` 且内容有效；
- [ ] `TCP 80`、`TCP 443` 空闲且已在云防火墙放行；
- [ ] 本机执行 `nslookup sub.<你的域名>` 返回目标 VPS 的公网 IP；
- [ ] 已更新本地 `state.local.md`。

#### 阶段 0 → 阶段 1 跨窗口交接提示词
```text
请阅读本工作空间的 docs/sub-store-deployment-guide.md 与 state.local.md。
我已完成【阶段 0】：
- 目标机器与 DNS 解析信息已记录在 state.local.md
- 双机场拉取测试通过，TCP 80/443 已放行且空闲。
现在请带我执行【阶段 1】（Docker + Sub-Store + Caddy 自动 HTTPS 部署）。
```

---

## 阶段 1：EC2 / VPS 部署 Sub-Store + Caddy 自动 HTTPS

### 本阶段目标
在目标机器 `/opt/sub-store` 启动 `xream/sub-store` 与 `caddy` 容器，自动签发 HTTPS 证书，实现「**公网仅放行订阅下载路径，后台管理界面零公网暴露**」。

### 前置条件
* 阶段 0 全部验收通过；
* 具备服务器 `sudo` 权限。

### 执行步骤

#### 1.1 检查并安装 Docker 与 Docker Compose 插件
```bash
docker --version && docker compose version
```
若未安装，执行官方脚本并将当前用户加入 `docker` 组：
```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
newgrp docker
```

#### 1.2 创建部署目录并上传编排文件
在服务器创建目录：
```bash
sudo mkdir -p /opt/sub-store/data
sudo chown -R "$USER":"$USER" /opt/sub-store
```
将本仓库 [`../deploy/docker-compose.yml`](../deploy/docker-compose.yml) 与 [`../deploy/Caddyfile`](../deploy/Caddyfile) 上传（`scp`）或复制到服务器 `/opt/sub-store/` 目录下。

#### 1.3 在服务器生成高熵随机路径（`.env`）
```bash
cd /opt/sub-store
SECRET_TOKEN="$(openssl rand -hex 20)"
cat > /opt/sub-store/.env <<EOF
SUB_DOMAIN=sub.<你的域名>
SECRET_PATH=/${SECRET_TOKEN}
EOF
chmod 600 /opt/sub-store/.env

# 仅在当前终端查看一次并妥善保存到你的本地密码管理器
cat /opt/sub-store/.env
```

#### 1.4 启动服务并观察证书签发
```bash
cd /opt/sub-store
docker compose up -d
docker compose logs -f caddy
```
等待日志出现 `certificate obtained successfully` 后按 `Ctrl+C` 退出日志查看。

#### 1.5 安全隔离与管理后台连通验证
1. **公网隔离验证**（在自己电脑执行）：
   ```powershell
   # 预期：HTTPS 握手成功，且返回 404 Not Found（说明证书生效且后台未暴露）
   curl.exe -i https://sub.<你的域名>/
   ```
2. **SSH 隧道打开管理后台**（在自己电脑新开一个终端窗口，保持开启）：
   ```powershell
   # 有 .pem 密钥时在 ssh 后加 -i "<KEY_PEM>"
   ssh -N -L 3001:127.0.0.1:3001 <USER>@<VPS_IP>
   ```
3. 在本机浏览器打开（将 `<SECRET_PATH>` 替换为 `.env` 里的 `/xxxx`）：
   ```text
   http://127.0.0.1:3001/?api=http://127.0.0.1:3001<SECRET_PATH>
   ```
   能正常加载 Sub-Store 界面且无「后端连接失败」提示即成功！

### 常见排错速查
| 现象 | 原因 | 处理方式 |
| :--- | :--- | :--- |
| Caddy 报 ACME challenge failed | `TCP 80` 未放行、DNS 未生效或开了 Cloudflare 小黄云 | 核对云安全组 `TCP 80`、`nslookup` 结果与 DNS 灰云，再 `docker compose restart caddy` |
| 后台弹窗 `403 Forbidden: CORS origin not allowed` | Sub-Store 默认 CORS 白名单不含本地隧道地址 | 确认 `docker-compose.yml` 已设 `SUB_STORE_CORS_ALLOWED_ORIGINS=http://127.0.0.1:3001,http://localhost:3001` 并重建 `sub-store` 容器 |
| 浏览器提示连接后端失败 | `?api=` 里的 `<SECRET_PATH>` 少写了开头 `/` 或与 `.env` 不一致 | 核对 `/opt/sub-store/.env` 中的 `SECRET_PATH` |
| `sub-store` 启动报权限拒绝 | `./data` 目录权限不足 | 检查 `/opt/sub-store/data` 归属或权限（推荐 `chmod 700 /opt/sub-store/data`）后重启容器 |

### 本阶段验收标准（Definition of Done）
- [ ] `docker compose ps` 显示 `sub-store` 与 `sub-caddy` 均为 `Up`；
- [ ] 访问 `https://sub.<你的域名>/` 证书有效且返回 `404`；
- [ ] 通过 `ssh -L 3001:127.0.0.1:3001` 成功在本机浏览器打开 Sub-Store 管理面板并连上后端。

#### 阶段 1 → 阶段 2 跨窗口交接提示词
```text
请阅读本工作空间的 docs/sub-store-deployment-guide.md 与 state.local.md。
我已完成【阶段 1】，Caddy 自动 HTTPS 证书已签发，公网首页返回 404，本机已通过 SSH 隧道打开 Sub-Store 后台。
现在请带我执行【阶段 2】：在 Sub-Store 中配置 MyVPS、FSCloud、SSRSub 三个单条订阅和组合订阅 AllNodes，并验证输出节点字段完整性。
```

---

## 阶段 2：Sub-Store 三路节点聚合管道搭建

### 本阶段目标
在 Sub-Store 后台建好 `MyVPS`、`FSCloud`、`SSRSub` 三个单条订阅及组合订阅 `AllNodes`，完成前缀标记、垃圾节点过滤、去重、容错设置，并验证 HTTPS 订阅输出正常。

### 前置条件
* 阶段 1 验收通过；
* 本机已保持 `ssh -N -L 3001:127.0.0.1:3001 <USER>@<VPS_IP>` 连接并打开 Sub-Store 网页后台；
* 准备好你的自建 AWS/DO 节点链接（`vless://` / `hysteria2://` 或 Clash YAML 节点片段）以及 FSCloud、ssrsub 原始订阅 URL。

### 执行步骤

#### 2.1 新建 3 个「单条订阅」（订阅 → 单条订阅 → `+`）

> 在各单条订阅内部先分别打上 `[自建] `、`[FS] `、`[SSR] ` 前缀，后续 Mihomo 策略组只需按正则自动归类，无论上游机场怎么改名都不会串组。

| 字段 | 订阅 1：`MyVPS` | 订阅 2：`FSCloud` | 订阅 3：`SSRSub` |
| :--- | :--- | :--- | :--- |
| **名称（英文无空格）** | `MyVPS` | `FSCloud` | `SSRSub` |
| **显示名称** | `自建 VPS 节点` | `FSCloud` | `SSRSub` |
| **来源** | **本地** | **远程** | **远程** |
| **内容 / 链接** | 粘贴 AWS / DO 的 `vless://`、`hysteria2://` 链接（一行一条）或 Clash `proxies:` YAML | 填入 FSCloud 订阅链接 | 填入 ssrsub 订阅链接 |
| **User-Agent** | 留空 | `clash-verge/v2.2.3` | `clash-verge/v2.2.3` |
| **节点操作 1：正则过滤（剔除垃圾节点）** | 可选 | 模式选剔除，正则见下方 | 模式选剔除，正则见下方 |
| **节点操作 2：正则重命名（加前缀）** | 匹配 `^` → 替换为 `[自建] ` | 匹配 `^` → 替换为 `[FS] ` | 匹配 `^` → 替换为 `[SSR] ` |

* **通用垃圾节点过滤正则**：
  ```regex
  剩余流量|套餐到期|过期时间|官网|距离下次|重置|到期|流量|通知|群组|邀请|网址|失联|续费|测试|过滤掉|Traffic|Expire|Reset
  ```
* **分别点击 3 个订阅右侧的「预览」**：确认每一路都能正确解析出节点且已带前缀 `[自建] `、`[FS] `、`[SSR] `。
* **重点检查 `MyVPS` 预览**：切到 `ClashMeta` 视角确认 VLESS 节点包含 `flow: xtls-rprx-vision`、`udp: true`、`packet-encoding: xudp`、`reality-opts`；Hysteria2 节点包含 `sni`、`skip-cert-verify` 或 `fingerprint`（若 URI 转换缺失 `udp`/`xudp`，可直接在 `MyVPS` 中贴 Clash YAML 节点片段）。

#### 2.2 新建「组合订阅（Collection）」（订阅 → 组合订阅 → `+`）
* **名称**：`AllNodes`
* **显示名称**：`全平台节点合集`
* **包含的订阅**：**仅勾选 `MyVPS`**（让 `MyVPS` 作为零限流主干，而 `FSCloud` 与 `SSRSub` 交给下方安全聚合脚本受控拉取，从而实现**失败自动回退上次快照 + 顶部 `⚠️` 提示 + 10 分钟防连点冷却**）
* **添加脚本操作**：在 `AllNodes` 的节点操作中添加 **「脚本操作 → 脚本（内联代码）」**，完整粘贴本仓库 [`../templates/substore-safe-collection.js`](../templates/substore-safe-collection.js) 并保存。
  * *如需绕过 10 分钟防连点冷却强制立刻拉取上游*，临时在请求 URL 末尾加 `?noCache=true` 即可。
* **去重（可选）**：在脚本操作之后再添加一个「处理重名节点 / 节点去重」操作器。

#### 2.3 验证公网 HTTPS 订阅拉取与失败回退机制
在自己电脑终端测试两条公网接口：
```powershell
# 1. 验证 Mihomo 节点输出（应返回 200 且含 proxies: 以及 [自建]/[FS]/[SSR] 节点）
curl.exe -sS "https://sub.<你的域名><SECRET_PATH>/download/collection/AllNodes?target=ClashMeta" | Select-Object -First 40

# 2. 验证小火箭节点输出（应返回 200 且为 Shadowrocket 兼容节点列表；10 分钟内二次拉取直接命中防连点冷却，不额外消耗机场次数）
curl.exe -sS "https://sub.<你的域名><SECRET_PATH>/download/collection/AllNodes?target=Shadowrocket" | Select-Object -First 15
```
* **故障回退实测（必做）**：首次拉取成功生成快照后，临时把 `SSRSub` 的远程链接改成一个无效地址并加 `?noCache=true` 触发一次刷新，确认输出中顶部出现 `⚠️ [SSR] 刷新失败-沿用MM-DD HH:mm缓存` 且原有 `[SSR]` 节点全部保留，测完把 `SSRSub` 链接改回原样！

### 本阶段验收标准（Definition of Done）
- [ ] `MyVPS`、`FSCloud`、`SSRSub` 三路单条订阅均能在后台正常预览；
- [ ] `AllNodes` 组合订阅包含全部三类带前缀节点，且已剔除无用信息节点；
- [ ] `AllNodes` 已挂载 `substore-safe-collection.js`，并完成一次模拟失败测试（确认失败时保留上次节点并显示 `⚠️` 提示）；
- [ ] 公网 HTTPS 拉取 `?target=ClashMeta` 与 `?target=Shadowrocket` 均返回 `200` 且 VLESS-Reality / Hysteria2 参数完整。

#### 阶段 2 → 阶段 3 跨窗口交接提示词
```text
请阅读本工作空间的 docs/sub-store-deployment-guide.md 与 state.local.md。
我已完成【阶段 2】，组合订阅 AllNodes 已能通过公网 HTTPS 正常输出 ClashMeta 与 Shadowrocket 格式的三路节点（前缀为 [自建]、[FS]、[SSR]）。
现在请带我执行【阶段 3】：在 Sub-Store 文件管理中配置完整的 Mihomo 分流模板 MihomoAll，挂载节点注入脚本并验证最终 YAML。
（我的分流路线选择：路线 A / 路线 B；公司内网域名：无 / xxx.com）
```

---

## 阶段 3：分流规则与完整 Mihomo 模板配置（电脑 Clash + 安卓 ClashMi）

### 本阶段目标
在 Sub-Store「文件管理」中创建完整 Mihomo 配置 `MihomoAll`，实现**客户端点击一次「刷新订阅」，服务端即实时拉取最新 `AllNodes`（含双机场刷新）并内嵌进完整分流配置返回**。

### 分流规则两条路线
* **路线 A（推荐・默认提供完整文件）**：直接使用本仓库 [`../templates/mihomo-template.yaml`](../templates/mihomo-template.yaml)（20 个 MetaCubeX 官方 `.mrs` 规则集，兼顾桌面 Clash Verge Rev 与安卓 ClashMi，含 AI 自建、流媒体走机场、电报、GitHub 代理优先、微软/苹果国内直连、广告拦截、全量私有内网 IP 直连及零泄露 DoH DNS）。
* **路线 B（照抄 FSCloud / ssrsub 规则）**：如希望完全沿用 FSCloud 的分流规则，可将其 `rules:` 段提取替换到模板中并对齐策略组名称，或由脚本动态拉取 FSCloud YAML 做底板再覆盖安全 DNS 与策略组。

### 执行步骤（路线 A 标准落地）

#### 3.1 在 Sub-Store 新建文件 `MihomoAll`
1. 进入 Sub-Store 后台 → 顶部 **「文件（Files）」** → 点击 **`+`**；
2. **名称**：`MihomoAll`；**显示名称**：`Mihomo 全平台聚合配置`；
3. **类型**：选择 **`通用文件`**；**来源**：选择 **`本地`**；
4. **内容**：复制粘贴本仓库 [`../templates/mihomo-template.yaml`](../templates/mihomo-template.yaml) 的全部内容，并将 `rules:` 第 0 条里的 `sub.example.com` 改为你的真实子域名（如有公司内网域名，同步取消注释填入）。

#### 3.2 添加「脚本操作」实现自动注入最新节点
在 `MihomoAll` 编辑页下方，点击 **添加操作 → 脚本操作（Script Operator） → 类型选「脚本（内联代码）」**，完整粘贴本仓库 [`../templates/substore-inject-nodes.js`](../templates/substore-inject-nodes.js) 的内容并保存。

#### 3.3 验证最终生成的完整 Mihomo YAML
1. 在 Sub-Store 后台点击 `MihomoAll` 的「预览」，确认配置头部、`proxies`（三路节点）、`proxy-groups`、`rules` 全部完整输出且无脚本报错；
2. 在本机拉取并校验：
   ```powershell
   curl.exe -fsSL "https://sub.<你的域名><SECRET_PATH>/api/file/MihomoAll" -o "$env:TEMP\test-mihomo.yaml"
   (Get-Item "$env:TEMP\test-mihomo.yaml").Length
   Get-Content "$env:TEMP\test-mihomo.yaml" -TotalCount 30
   ```
   *(若本机已装 Clash Verge Rev，建议用其内核 `verge-mihomo.exe -t -f "$env:TEMP\test-mihomo.yaml"` 做严格语法校验，测试完顺手删除临时文件 `Remove-Item "$env:TEMP\test-mihomo.yaml"`)*

### 本阶段验收标准（Definition of Done）
- [ ] `https://sub.<你的域名><SECRET_PATH>/api/file/MihomoAll` 返回 `200` 且为合法完整的 Mihomo YAML；
- [ ] 输出 YAML 中 `proxies` 同时包含 `[自建]`、`[FS]`、`[SSR]` 节点；
- [ ] 通过本机 Mihomo 内核语法校验（或测试导入无任何报错）。

#### 阶段 3 → 阶段 4 跨窗口交接提示词
```text
请阅读本工作空间的 docs/sub-store-deployment-guide.md 与 state.local.md。
我已完成【阶段 3】，公网接口 /api/file/MihomoAll 已能正常输出包含三路节点与分流规则的完整 Mihomo YAML。
现在请带我执行【阶段 4】：完成电脑 Clash、安卓 ClashMi、iOS 小火箭三端导入配置，以及一键刷新联动与防泄露全链路验收。
```

---

## 阶段 4：三端客户端导入与全链路验收

### 本阶段目标
将最终订阅链接分别接入 **电脑 Clash**、**安卓 ClashMi**、**iOS 小火箭**，完成防泄露微调并跑通全链路验收。

### 最终订阅链接（单链接全端通用！）
Caddy 已在 `/<SECRET_PATH>/sub` 按客户端 `User-Agent` 自动识别分发（与主流机场体验一致）：
```text
https://sub.<你的域名><SECRET_PATH>/sub
```
* **电脑 Clash Verge Rev / 安卓 ClashMi** 请求该链接 → 自动返回完整的 `MihomoAll`（全部节点 + 13 策略组 + 20 个 `.mrs` 规则集 + 零泄露 DNS）；
* **iOS 小火箭（Shadowrocket）** 请求同一链接 → 自动识别 `Shadowrocket` UA 并返回适配小火箭的节点订阅。

*(如遇旧版小火箭不兼容 YAML 节点订阅，可单独改用显式备用链接：`https://sub.<你的域名><SECRET_PATH>/download/collection/AllNodes?target=V2Ray`)*

### 三端接入要点

#### 4.1 电脑端（Clash Verge Rev / Mihomo 客户端）
1. **导入订阅**：粘贴 `https://sub.<你的域名><SECRET_PATH>/sub` → 导入并启用；
2. **清理旧覆写**：如之前给单机场配置过全局扩展脚本（如自动向所有 `select` 分组注入自建节点的 `Script.js`），请**停用或只保留本地特殊规则/中转逻辑**，否则会把自建节点重复塞进 `☁️ FSCloud` / `📡 SSRSub` 分组；
3. **关键设置**：
   * 「设置 → Clash 设置」中**关闭「DNS 覆写」**；
   * 安装并开启 **「服务模式」** → 开启 **「TUN 模式」**（或使用系统代理）；
   * **关闭自动刷新**：右键订阅 → 编辑信息 → 「更新间隔」留空或设为 `0`（仅手动点击刷新，避免触碰机场每日刷新上限）。

#### 4.2 安卓端（ClashMi）
1. **导入配置**：配置（Profiles）→ `+` → 从 URL 导入，粘贴同一条 `https://sub.<你的域名><SECRET_PATH>/sub`；
2. **关键设置**：
   * 启用该配置并开启 VPN / TUN 开关；**关闭定时自动更新**（仅手动点击刷新）；
   * 首次启用等待 5~10 秒让内核拉取 `.mrs` 规则集缓存（如拉取慢，可临时切「全局模式」走节点拉完 `.mrs` 后切回「规则模式」）；
   * 在「代理」页确认全部策略组与三路节点显示正常、延迟测速通过。

#### 4.3 iOS 端（Shadowrocket 小火箭）
1. **导入节点订阅**：右上角 `+` → 类型选 **`Subscribe`** → URL 粘贴同一条 `https://sub.<你的域名><SECRET_PATH>/sub` → 备注填 `SubHub 全聚合` → 保存（*如较旧版本小火箭不识别 YAML 节点订阅，可改用备用链接 `.../download/collection/AllNodes?target=V2Ray`*）；
2. **关闭自动刷新**：底部「设置 → 订阅」**务必关闭「打开时更新」与「后台更新」**，日常改为手动左滑刷新（且因服务端带 10 分钟冷却，电脑刷完后顺手刷手机不额外消耗机场次数）；
3. **分流规则配置**：首页「全局路由」选 **「配置（Config）」**，配合本地 `.conf` 分流规则（建议将 AI 规则指向 `[自建]` 节点，日常流量走延迟优选或机场组）；
4. **防泄露与协议核对**：
   * 「设置 → UDP」开启 **「启用转发」**；
   * 「设置 → IPv6 / 隧道」关闭 **「包含 IPv6」**；
   * 抽查一条 `[自建]` VLESS 与 Hysteria2 节点右侧 `i`，确认流控、Reality 公钥/ShortID、Hysteria2 SNI 与证书参数完整。

### 全链路验收打勾表
- [ ] **联动刷新实测**：在 Sub-Store 把 `MyVPS` 某节点临时改名加 `-TEST` 保存 → 三端分别点一次「刷新订阅」→ 三端同步看到 `-TEST`（测完改回）；
- [ ] **国内外分流实测**：`https://cip.cc` 显示国内本地 IP，`https://ip.sb` 显示代理出口 IP；
- [ ] **场景分流实测**：`https://chatgpt.com` / `https://claude.ai` 命中 `🤖 AI 专用`（出口为你 AWS/DO 自建 IP）；YouTube 命中 `🎬 流媒体与视频`（走机场节省 AWS 流量）；
- [ ] **防泄露实测**：`https://www.dnsleaktest.com/`（Extended Test）无国内运营商 DNS；`https://ipleak.net/` 无本地真实 IP / IPv6 / WebRTC 泄露；
- [ ] **故障容错实测**：`🛡️ 故障转移` 组连通正常。

#### 阶段 4 → 阶段 5 跨窗口交接提示词
```text
请阅读本工作空间的 docs/sub-store-deployment-guide.md 与 state.local.md。
我已完成【阶段 4】，电脑 Clash、安卓 ClashMi、iOS 小火箭均已导入并通过联动刷新与防泄露验收。
现在请带我执行【阶段 5】：配置 Sub-Store 私有 GitHub Gist 自动备份（或服务器定时备份）并做一次日常运维归档。
```

---

## 阶段 5：日常运维、节点增删与灾备手册（Day-2 Ops）

### 5.1 日常 1 分钟增删自建 VPS 节点
1. 电脑开隧道：`ssh -N -L 3001:127.0.0.1:3001 <USER>@<VPS_IP>`
2. 浏览器进后台：`http://127.0.0.1:3001/?api=http://127.0.0.1:3001<SECRET_PATH>`
3. 编辑单条订阅 **`MyVPS`** → 粘贴新节点链接 / 删除旧节点 → 保存 → 关掉 SSH 隧道；
4. 需要同步时，在电脑 / 安卓 / iOS 手动点一次「刷新订阅」即可（10 分钟内三端依次手动刷新仅消耗机场 1 次额度）。

### 5.2 数据备份（3 分钟换机无损恢复）
* **方式 A（推荐・Sub-Store 内置私有 Gist 同步）**：
  1. 在 GitHub 生成一个仅勾选 `gist` 权限的 Personal Access Token；
  2. 在 Sub-Store 后台「设置 → 同步配置」填入 GitHub 用户名与 Token，点击「上传」；
  3. 取消服务器 `/opt/sub-store/docker-compose.yml` 中 `SUB_STORE_BACKEND_UPLOAD_CRON=0 */12 * * *` 注释并 `docker compose up -d`。
* **方式 B（本地加密归档）**：
  定期将服务器 `/opt/sub-store/data/sub-store.json` 安全加密拷贝到本地备份。

### 5.3 常用维护与应急轮换命令速查
```bash
cd /opt/sub-store

# 1. 查看服务状态与实时日志
docker compose ps
docker compose logs -f --tail=100 sub-store caddy

# 2. 更新 Sub-Store 与 Caddy 镜像
docker compose pull && docker compose up -d

# 3. 应急密钥轮换（若订阅链接外泄，10 秒作废全部旧链接）
NEW_TOKEN="$(openssl rand -hex 20)"
sed -i "s|^SECRET_PATH=.*|SECRET_PATH=/${NEW_TOKEN}|" /opt/sub-store/.env
docker compose up -d --force-recreate
echo "新路径已生效（请更新三端订阅链接）: /${NEW_TOKEN}"
```
