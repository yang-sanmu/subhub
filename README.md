# SubHub

自托管的全平台代理订阅聚合方案：基于 **Sub-Store + Caddy（自动 HTTPS）**，将自有 VPS 节点（如 AWS EC2 / DigitalOcean 的 `VLESS-Reality`、`Hysteria2`）与多个第三方机场订阅实时聚合为统一可刷新的订阅服务，同时服务 **桌面端（Clash Verge Rev / Mihomo）**、**安卓端（ClashMi）** 与 **iOS 端（Shadowrocket 小火箭）**。

## 架构概览

```mermaid
flowchart LR
    subgraph Sources["多路节点来源"]
        S1["MyVPS (自建节点池: AWS / DO)"]
        S2["Airport A (如 FSCloud)"]
        S3["Airport B (如 ssrsub)"]
    end

    subgraph Server["EC2 / VPS (/opt/sub-store)"]
        SS["Sub-Store 容器 (127.0.0.1:3001)"]
        Caddy["Caddy 容器 (80/443 自动 HTTPS)"]
        SSH["SSH 本地端口转发 (仅管理时开启)"]
    end

    subgraph Clients["多端客户端"]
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

## 核心特性

- **自动 HTTPS，零手工证书**：Caddy 自动申请并续期 Let's Encrypt TLS 证书，且默认关闭 `UDP 443`（HTTP/3），避免与同机 Hysteria2 冲突。
- **后台零公网暴露**：Sub-Store 仅绑定 `127.0.0.1:3001`，Caddy 仅白名单放行订阅拉取接口，其余路径全部返回 `404`；管理后台通过 `ssh -L` 本地隧道访问。
- **单次点击联动刷新**：Clash / ClashMi 拉取完整 Mihomo YAML，服务端实时拉取上游机场并注入自建节点，点一次「刷新订阅」即同步更新全部节点与规则。
- **防限流手动刷新 + 失败自动回退快照**：全链路关闭定时自动刷新（避免触发机场每日刷新次数限制），内置 10 分钟防多端连点冷却（三端依次刷新仅消耗机场 1 次额度）；任一机场拉取失败时自动保留其上次缓存节点，并在三端节点列表顶部插入醒目的 `⚠️` 提示项。
- **多窗口防失忆实施手册**：完整 6 阶段步骤、验收标准与跨窗口交接提示词，详见 [`docs/sub-store-deployment-guide.md`](./docs/sub-store-deployment-guide.md)。

## 目录结构

```text
subhub/
├── README.md                              # 项目说明
├── LICENSE                                # MIT 开源协议
├── .gitignore                             # 严格忽略 .env / *.local.* / 密钥 / data
├── state.example.md                       # 个人部署台账模板（复制为 state.local.md 使用，已 gitignore）
├── docs/
│   └── sub-store-deployment-guide.md      # 阶段 0 ~ 阶段 5 详细实施与交接指南
├── deploy/
│   ├── docker-compose.yml                 # Sub-Store + Caddy 生产编排文件
│   ├── Caddyfile                          # 自动 HTTPS + 白名单路径隔离配置
│   └── .env.example                       # 环境变量示例
└── templates/
    ├── mihomo-template.yaml               # 兼容桌面 Clash 与安卓 ClashMi 的 Mihomo 分流模板
    ├── substore-safe-collection.js        # 组合订阅安全聚合脚本（失败保留上次快照 + 顶部提示 + 10 分钟防连点冷却）
    └── substore-inject-nodes.js           # Sub-Store 文件管理内联节点注入脚本
```

## 快速开始

1. 复制本地台账模板（`state.local.md` 已被 `.gitignore` 忽略，不会误提交到开源仓库）：
   ```bash
   cp state.example.md state.local.md
   ```
2. 打开完整分阶段手册 [`docs/sub-store-deployment-guide.md`](./docs/sub-store-deployment-guide.md)，按 **阶段 0 → 阶段 5** 顺序推进。

## 安全提醒

- 切勿将包含真实机场订阅链接、完整 `SECRET_PATH`、SSH 私钥、UUID、Reality PrivateKey 或 `sub-store.json` 的任何文件提交到公开仓库。
- 所有运行期配置均存放于服务器 `/opt/sub-store/.env`（权限 `600`）及本机被 `.gitignore` 忽略的 `*.local.*` 文件中。
