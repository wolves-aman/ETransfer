# ETransfer — 1 对 1 加密文件、聊天与屏幕共享

基于 WebRTC 的浏览器点对点传输工具，仅支持一个房间内两名参与者。聊天、图片和文件在 WebRTC DTLS 之上再使用 ECDH + AES-GCM 做应用层加密；音视频与屏幕共享使用 WebRTC 原生 DTLS。

## 核心特性

| 模块 | 能力 |
|---|---|
| 房间 | 1 对 1，最多 2 人；房间短码、可选密码、邀请链接 / 二维码；任意一方离开即结束 |
| 密钥交换 | 每次会话生成临时 ECDH P-256 密钥；公钥通过 WebRTC DataChannel 交换；HKDF-SHA256 派生 AES-256-GCM 会话密钥 |
| 信令 | 初始阶段支持 WebSocket / SSE，只交换 SDP / ICE；DataChannel 建立并完成密钥确认后关闭信令 |
| 连接后协商 | 摄像头、麦克风、屏幕共享的后续 SDP / ICE 通过加密 DataChannel 完成，不再依赖 WS/SSE |
| 聊天 | 纯文本、图片预览、撤回、搜索；文本和日志只保存在 `sessionStorage`，房间结束即清理 |
| 文件 | 接收方确认后才传输；单文件选择保存位置；文件夹选择一次父目录并保持结构；拒绝会取消整批 |
| 媒体 | 麦克风、摄像头、屏幕共享；画面使用 WebRTC DTLS |
| 统计 | 首页显示累计创建房间数，服务端持久化到 `data/stats.json` |

## 安全模型

- 私钥只在内存中生成，`extractable = false`，不写入 IndexedDB / localStorage
- 公钥在 DataChannel 内交换，信令服务器看不到公钥
- 双方从 ECDH 共享密钥与握手 transcript 派生 6 位安全码；核对一致后才允许聊天、文件和媒体
- 派生：`ECDH P-256 -> HKDF-SHA256 -> AES-256-GCM`
- 聊天、图片、文件分块、文件元数据、DataChannel 内的 SDP/ICE 都使用会话密钥加密
- 每条消息 / 每个文件分块使用独立随机 96-bit IV；文件分块的 AAD 包含 `batchId/fileId/index`
- 房间结束立即丢弃会话密钥
- 媒体本身只使用 WebRTC DTLS
- 文件路径在发送端和接收端双重校验，拒绝绝对路径、`..`、控制字符、系统保留名和重复目标；目录接收遇到同名文件时先确认是否覆盖
- 每个接收文件按 SHA-256 校验通过后才标记完成；校验失败不会下载内存回退文件
- HTTP 响应带 CSP、HSTS、COOP/CORP、Referrer-Policy、Permissions-Policy；WebSocket 校验 Origin 并按 IP 限流
- 本地聊天 / 图片不落盘；已由用户保存到磁盘的文件按用户选择保留
- 升级时清理旧版本的 IndexedDB / OPFS 数据

### 限制

- 安全码必须由双方通过可信渠道实际核对；如果用户直接点击“一致”，恶意信令服务器仍可完成中间人攻击
- 音视频 / 屏幕共享没有额外应用层加密，只依赖 WebRTC DTLS
- 当前不支持断线恢复；任意一方断开或离开后，需要重新建房、重新邀请
- 为保持一次性会话边界，不提供跨断线的文件续传；仅支持同一会话内的暂停与继续
- 应用层加密只保护传输，不保护已保存到磁盘的文件

## 架构

```text
浏览器 A ── WS/SSE ── Go + Fiber 信令 ── WS/SSE ── 浏览器 B
                │ 只转发初始 SDP/ICE
                ▼
        WebRTC DataChannel
  control / chat / file
        │
        ├── ECDH P-256 + HKDF + AES-GCM
        ├── 后续 SDP/ICE（加密）
        └── 聊天 / 文件分块

        WebRTC MediaStream（DTLS）
        └── 麦克风 / 摄像头 / 屏幕共享
```

初始连接完成后：

1. 双方在 `control` DataChannel 交换临时公钥
2. 派生会话密钥并互相确认
3. 客户端发送 `SIGNALING_DETACH` 并关闭 WS/SSE
4. 之后所有业务和后续协商都在 WebRTC 内完成

## 快速开始

要求 Node.js >= 18.17、Go >= 1.26。

```bash
go generate .
go build -trimpath -ldflags="-s -w" -o etransfer .
./etransfer
```

打开 `http://localhost:9090`。

开发模式（读取外部 `frontend/dist`）：

```bash
go run -tags dev .
```

## 信令传输

```bash
SIGNAL_TRANSPORT=both go run .   # 默认
SIGNAL_TRANSPORT=ws go run .     # 只开 WS
SIGNAL_TRANSPORT=sse go run .    # 只开 SSE
```

客户端默认 WebSocket；使用 SSE：

```js
window.SIGNAL_TRANSPORT = 'sse'
```

或：

```text
http://localhost:9090/?transport=sse
```

## 配置

| 环境变量 | 默认值 | 说明 |
|---|---|---|
| `HOST` / `PORT` | `0.0.0.0` / `9090` | 监听地址 |
| `STATIC_DIR` | `frontend/dist` | 前端构建目录 |
| `SIGNAL_TRANSPORT` | `both` | `both` / `ws` / `sse` |
| `ALLOWED_ORIGINS` | 空 | 跨域白名单，逗号分隔；为空时仅允许同源与本地开发端口 |
| `TRUSTED_PROXIES` | 空 | 可信反向代理 CIDR，逗号分隔；只有来自这些地址的 `X-Forwarded-For` 才会被信任 |
| `MAX_ROOM_ID_LENGTH` | `12` | 房间号最大长度 |
| `MAX_PAYLOAD` | `65536` | 单条消息最大字节数 |
| `STUN_URLS` | Google STUN | STUN 列表，逗号分隔 |
| `TURN_URLS` | 空 | TURN 列表，逗号分隔；配置后 `/api/ice` 下发短期凭证 |
| `TURN_SECRET` | 空 | coturn `static-auth-secret`，用于 HMAC 短期凭证；为空则不下发 TURN |
| `TURN_TTL` | `600` | TURN 短期凭证有效期，60–3600 秒 |
| `STATS_FILE` | `data/stats.json` | 房间创建计数持久化文件；留空只保存在内存 |
| `LOG_LEVEL` | `info` | `debug` / `info` / `warn` / `error` / `fatal` |

## 文件接收规则

- 发送方先发送文件元数据，不直接发送内容
- 接收方对整批文件确认一次
- 拒绝：整批取消，发送方停止
- 接受：
  - 普通多文件：每个文件选择保存位置
  - 文件夹：选择一次父目录，保持相对路径
  - 不支持 File System Access API 的单个文件：回退为浏览器下载
  - 不支持目录选择 API 的文件夹：提示不支持并取消
- 图片不写入文件系统，只在当前会话内存中预览

## 本地数据

- 聊天文本、系统消息、房间日志：`sessionStorage`
- 图片：内存 Blob / data URL，房间结束释放
- 文件：由用户选择保存位置后直接写盘
- 不使用 IndexedDB / OPFS 作为会话历史
- 房间结束或刷新页面会清空会话数据

## 日志

服务端使用 zap，JSON 输出到 stdout：

```json
{"level":"info","ts":"...","caller":"signaling/server.go:67","msg":"connection_open","transport":"ws","client_id":"...","request_id":"...","ip":"..."}
```

- 不记录密码、SDP、ICE candidate、SSE token
- 支持 `X-Request-ID`，没有则自动生成
- 跳过 `/health` 和静态资源访问日志

## PWA

- `frontend/public/manifest.webmanifest` 声明安装信息与快捷入口
- `frontend/public/sw.js` 仅缓存应用壳和静态资源
- 不再注册 Share Target，避免产生无法消费的本地分享数据

## TURN

公网或严格 NAT 环境需要 TURN。服务端配置 `TURN_URLS`、`TURN_SECRET` 后，`/api/ice` 会下发短期 HMAC 凭证，前端自动加载：

```bash
TURN_URLS='turn:turn.example.com:3478?transport=udp' \
TURN_SECRET='your-coturn-static-auth-secret' \
go run .
```

TURN 只转发加密后的 WebRTC 流量，看不到聊天/文件明文。不要把静态 TURN 密码写进前端；示例 `docker-compose.yml` 使用 coturn 的 `static-auth-secret` 模式。

## Docker

```bash
docker build -t etransfer .
docker run --rm -p 9090:9090 -e ALLOWED_ORIGINS=http://localhost:9090 etransfer
```

需要 TURN 时使用 Compose，并显式提供 `TURN_SECRET`、`TURN_URLS`、`TURN_EXTERNAL_IP`：

```bash
TURN_SECRET=... TURN_URLS='turn:your-host:3478?transport=udp' \
TURN_EXTERNAL_IP=203.0.113.10 docker compose up -d
```

`network_mode: host` 的 coturn 仅适用于 Linux；云主机需放行 3478/UDP 和 49160–49200/UDP。

## 许可证

本项目采用 MIT License，见 [LICENSE](LICENSE)。托管服务运营者还需补充 [TERMS.md](TERMS.md) 中的运营主体与管辖地。

## 目录

```text
frontend/                Vue 3 前端
internal/                Go 业务包
main.go                  单二进制入口
assets_*.go              内嵌 / 开发模式静态资源
```

## 测试

```bash
go test ./...
go build -trimpath -ldflags="-s -w" -o etransfer .
cd frontend && npm run lint && npm run build
cd .. && node scripts/e2e-smoke.mjs
```

E2E 需要本机 Chrome/Chromium；可用 `CHROME_PATH` 指定。脚本会自行启动 9097 端口的测试服务，覆盖安全码、加密聊天、文件 SHA-256 校验。

强制 TURN relay 验证（需要可用的 coturn）：

```bash
E2E_RELAY=1 E2E_TURN_URL='turn:127.0.0.1:3478?transport=tcp' \
TURN_SECRET='testsecret' node scripts/e2e-smoke.mjs
```

## Vercel Services（实验）

`vercel.json` 使用 Vercel Services 将 Go 服务作为单个 `app` service：

- `runtime: go`
- 构建时先执行前端 `npm ci && npm run build`
- 再 `go build`，前端通过 `go:embed` 进入二进制
- 所有路径 rewrite 到 `app`

该配置依赖 Vercel 账号支持 **Services + Go runtime**。如果不支持，需要改用 Railway / Fly.io / VPS 或容器部署。
