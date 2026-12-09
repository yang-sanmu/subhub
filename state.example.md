# SubHub 本地部署状态台账（示例模板）

> 使用方式：将本文件复制为 `state.local.md`（已被 `.gitignore` 忽略，**严禁提交到公开仓库**）。
> 即使在本地 `state.local.md` 中，也建议**不要明文粘贴**真实机场订阅 Token、完整 `SECRET_PATH` 或节点私钥，只记录主机备注、域名与各阶段完成状态。

## 一、环境信息

| 项目 | 当前值 | 备注 |
| :--- | :--- | :--- |
| 部署机器备注 | `待填写（如 AWS-EC2-JP）` | |
| 机器公网 IP | `待填写` | |
| 系统 & SSH 登录用户 | `待填写（如 Debian 12 / admin）` | |
| SSH 认证方式 | `待填写（密钥路径或 SSH config 别名）` | |
| 绑定子域名 | `sub.<你的域名>` | |
| DNS 服务商 | `待填写（如 Cloudflare 灰云 / Route53）` | |
| 密钥路径存放位置 | 服务器 `/opt/sub-store/.env` -> `SECRET_PATH` | 长度 >= 40 位随机十六进制 |
| 分流规则路线 | `路线 A（干净 Mihomo .mrs 模板）` / `路线 B（复用 FSCloud 规则）` | |
| 公司内网直连域名 | `无 / 待填写` | |

## 二、阶段进度 Checklist

- [ ] **阶段 0**：选机验通（拉双机场无 403）、安全组放行 `TCP 80/443` 与 DNS `A` 记录解析
- [ ] **阶段 1**：EC2 / VPS 容器化部署（Docker + Sub-Store + Caddy 自动 HTTPS + 公网 404 隔离）
- [ ] **阶段 2**：Sub-Store 三路单条订阅（`MyVPS` / `FSCloud` / `SSRSub`）与组合订阅 `AllNodes`
- [ ] **阶段 3**：分流规则与完整 Mihomo 配置 `MihomoAll`（含脚本自动注入节点）
- [ ] **阶段 4**：三端客户端导入（电脑 Clash + 安卓 ClashMi + iOS 小火箭）与全链路验收
- [ ] **阶段 5**：日常增删节点演练与私有 Gist / 本地备份配置

## 三、变更与排错备忘

- YYYY-MM-DD：初始化仓库，准备开始阶段 0。
