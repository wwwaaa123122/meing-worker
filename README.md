# Meting-API Worker

把 [metowolf/Meting-API](https://github.com/metowolf/Meting-API) 重写为可在 **Cloudflare Workers** 上原生运行的单文件服务。

- 运行时：Workers（workerd），**零 Node.js 内置模块依赖**，不需要 `nodejs_compat`
- 框架：Hono 4
- 加密：纯 TypeScript 实现的 MD5 / AES-128-ECB / AES-128-CBC + WebCrypto HMAC-SHA1
- 缓存：isolate 内存 LRU（默认），可选 Workers KV 二级缓存
- 产物：约 **32 KiB gzip**

## 当前实例

- 地址：<https://netease.182030.xyz>
- 鉴权：**已关闭**（未设置 `METING_TOKEN`，`url`/`lrc`/`pic` 可直接访问）
- 网易云 Cookie：已通过 `wrangler secret` 写入 `METING_COOKIE_NETEASE`
- 自定义域名配置见 `wrangler.toml` 的 `routes`

> ⚠️ 关闭鉴权 + 配置账号 Cookie = 任何知道地址的人都能用这个账号取播放地址。需要收回时，执行 `npx wrangler secret put METING_TOKEN` 设置密钥，返回体里的链接会自动带上 `auth` 参数。

---

## 一、结论：能不能跑？

**能，而且已经跑通。** 但需要先澄清两点：

1. **原仓库 master 已经不是 PHP 版了。** 现在它是 Bun + ES Module 的 JS 服务，核心逻辑在 npm 包 `@meting/core` 里（PHP 版是另一个仓库 [metowolf/Meting](https://github.com/metowolf/Meting)）。所以这次工作不是“PHP 转 JS”，而是“Node/Bun 服务转 Workers 运行时”。
2. **真正的门槛不是 Workers，而是上游音乐平台的地区/IP 限制。** 代码层面全部可移植；能不能拿到数据，取决于 Cloudflare 出口 IP 是否被网易云/QQ 音乐接受。

### 移植时必须解决的 4 个 Workers 限制

| 原实现 | Workers 上的问题 | 本项目的处理 |
| --- | --- | --- |
| `node:crypto` 的 `createCipheriv('aes-128-ecb')` | WebCrypto 不支持 ECB；`node:crypto` 也不提供 `createCipheriv` | 自带 AES-128 实现（ECB/CBC） |
| `crypto.createHash('md5')` | WebCrypto 没有 MD5 | 自带 MD5（含 base64/hex 输出） |
| `Buffer.from(...)` | Workers 无 `Buffer`（除非开 `nodejs_compat`） | 全部改为 `Uint8Array` + 自带 base64/UTF-8 编解码 |
| `node:fs` 读 `cookie/`、`Bun.serve`、`lru-cache`、`pino` | 无文件系统 / 无 Bun / 无 Node 流 | Cookie 改 Secret 环境变量；Hono 路由；内存 LRU + 可选 KV；`console.log(JSON)` |

网络层原本就是 `fetch`，这一层几乎零改动。

### 实测结果（2026-12-12，本机 workerd + 非中国大陆出口 IP）

| 平台 | search | lyric | pic | url | 说明 |
| --- | --- | --- | --- | --- | --- |
| 网易云 `netease` | ✅ | ✅ | ✅ | ⚠️ 空 | 搜索/歌词/封面正常；播放地址需登录 Cookie 或大陆 IP |
| 酷狗 `kugou` | ✅ | ✅ | ✅ | ⚠️ 空 | 搜索/歌词/封面正常；`url` 新版接口需要登录 Cookie |
| QQ 音乐 `tencent` | ⚠️ 空数组 | — | — | — | 接口 200 但返回空列表，典型的地区限制 |
| 酷我 `kuwo` | ❌ | — | — | — | 返回 `The request is illegal!`，匿名 token 已失效 |
| 百度 `baidu` | ❌ | — | — | — | `musicapi.taihe.com` 已无法解析，上游本身下线 |

> 这张表是“当前网络环境下”的结果，不是 Workers 的问题：同样的代码在 Node 里跑 `@meting/core` 结果完全一致（见 `test/core-parity.test.ts`）。Cloudflare 的出口 IP 同样在境外，所以 QQ 音乐/酷我大概率也需要 Cookie 或中转才能用。

---

## 二、快速开始

### 本地开发

```bash
npm install
cp .dev.vars.example .dev.vars   # 按需填写
npm run dev                      # http://127.0.0.1:8787
```

```bash
curl "http://127.0.0.1:8787/api?server=netease&type=search&id=周杰伦"
curl "http://127.0.0.1:8787/demo"
```

### 部署到 Cloudflare

```bash
npx wrangler login

# 需要鉴权时再设置；不设置则 url/lrc/pic 直接开放
npx wrangler secret put METING_TOKEN

# 可选：让返回体里的链接使用固定域名（不设置则自动用请求 origin）
# 在 wrangler.toml 的 [vars] 里设置 METING_URL，或：
# npx wrangler secret put METING_URL

npm run deploy
```

部署完成后访问：

```
https://<worker-name>.<subdomain>.workers.dev/api?server=netease&type=search&id=周杰伦
```

### 可选：启用 KV 二级缓存

内存缓存只在单个 isolate 内有效，冷启动/多实例会重复回源。需要跨实例缓存时：

```bash
npx wrangler kv namespace create METING_KV
```

把输出的 `id` 填进 `wrangler.toml`：

```toml
[[kv_namespaces]]
binding = "METING_KV"
id = "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
```

代码会自动检测 `METING_KV`，没有该绑定时自动降级为纯内存缓存。

---

## 三、配置

| 变量 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `METING_TOKEN` | Secret | 空 | HMAC-SHA1 签名密钥；**留空表示关闭 `url`/`lrc`/`pic` 鉴权** |
| `METING_URL` | Var/Secret | 请求 origin | 拼接返回体中 `url`/`pic`/`lrc` 的绝对地址 |
| `PATH_PREFIX` | Var | 空 | 路由前缀，如 `/music` |
| `METING_COOKIE_ALLOW_HOSTS` | Var | 空（不限制） | 允许携带 Cookie 的 referer 域名，逗号分隔 |
| `METING_COOKIE_NETEASE` | Secret | 空 | 网易云 Cookie（如 `MUSIC_U=...`） |
| `METING_COOKIE_TENCENT` | Secret | 空 | QQ 音乐 Cookie（含 `uin=...`） |
| `METING_COOKIE_KUGOU` | Secret | 空 | 酷狗 Cookie（含 `t=`、`KugooID=`） |
| `METING_COOKIE_BAIDU` | Secret | 空 | 百度 Cookie |
| `METING_COOKIE_KUWO` | Secret | 空 | 酷我 Cookie |
| `CACHE_TTL_URL` | Var | `600` | `url` 类型缓存秒数 |
| `CACHE_TTL_DEFAULT` | Var | `3600` | 其他类型缓存秒数 |

示例：

```bash
npx wrangler secret put METING_COOKIE_NETEASE
# 粘贴：MUSIC_U=xxxx; __csrf=yyyy
```

> Cookie 只从环境变量读取，不再支持原项目的 `cookie/` 目录（Workers 没有文件系统）。修改后需要重新部署/更新 secret 才生效。
>
> ⚠️ `MUSIC_U` 等同于账号登录态：拿到它的人可以用你的账号调用接口。不要提交到 Git，不要写进 `wrangler.toml`；公开部署且关闭 token 时，任何知道 Worker 地址的人都能间接使用这个账号。

---

## 四、API

与上游保持一致：

```
GET /api?server=<server>&type=<type>&id=<id>&auth=<token>
```

| 参数 | 说明 |
| --- | --- |
| `server` | `netease` / `tencent` / `kugou` / `baidu` / `kuwo` |
| `type` | `search` / `song` / `album` / `artist` / `playlist` / `lrc` / `url` / `pic` |
| `id` | 资源 ID；`search` 时是关键词 |
| `token` / `auth` | 仅 `lrc`、`url`、`pic` 需要 |

响应：

- 列表类：JSON 数组，每项 `{ title, author, url, pic, lrc }`
- `lrc`：`text/plain`，原文与翻译按时间轴合并
- `url` / `pic`：`302` 跳转到真实地址；无结果返回 `404`
- 错误：`400/401/500`，错误信息在 `x-error-message`（URL 编码）
- 缓存命中/未命中带 `x-cache: hit|miss`（同 isolate 并发未命中会合并为一次上游请求）
- 列表/歌词/播放地址响应带 `Cache-Control: public, max-age=<缓存 TTL>`，可被浏览器/边缘缓存复用

### 生成 token

```js
// Node.js
const crypto = require('node:crypto')
const token = crypto.createHmac('sha1', process.env.METING_TOKEN)
  .update(`${server}${type}${id}`)
  .digest('hex')
```

```python
# Python
import hmac, hashlib
token = hmac.new(secret.encode(), f"{server}{type}{id}".encode(), hashlib.sha1).hexdigest()
```

---

## 五、与上游实现的差异

| 项目 | 上游（Bun） | 本项目（Workers） |
| --- | --- | --- |
| 路由 | `Bun.serve` + 手写 if-else | Hono |
| HTTPS | 自带证书/端口配置 | 由 Cloudflare 边缘终止，无需配置 |
| Cookie 存储 | 环境变量 + `cookie/` 文件监听 | 仅环境变量/Secret |
| 缓存 | `lru-cache`，进程内 | 内存 LRU + 可选 KV |
| 日志 | pino JSON（含 pino-pretty） | `console.log(JSON.stringify(...))`，Workers 日志可直接检索 |
| 加密 | `node:crypto` | 纯 TS MD5/AES + WebCrypto HMAC |
| 空结果缓存 | 会缓存空结果 | 空结果不写缓存，避免故障被放大 |
| 部署 | Docker / Koyeb | `wrangler deploy` |

接口路径、参数、响应结构、鉴权算法、URL 改写规则（网易云 `m7c→m7`、QQ `ws.stream→dl.stream`、百度 CDN 替换）均保持一致。

---

## 六、开发与测试

```bash
npm test          # 21 个测试：加密向量、与 node:crypto 交叉验证、与 @meting/core 逐请求对齐、缓存与回源单飞
npm run typecheck
npm run build     # wrangler deploy --dry-run，检查打包
```

其中 `test/core-parity.test.ts` 会直接调用 `@meting/core` 作为“标准答案”，逐个平台比对 `search/song/album/artist/playlist/url/lyric` 的请求构造，以及网易云 eapi 加密后的密文，确保移植没有走样。

目录：

```
src/
  index.ts              Worker 入口、CORS、日志、错误处理
  config.ts             环境变量解析
  core/
    crypto.ts           MD5 / AES-128-ECB / AES-128-CBC / Base64
    meting.ts           统一入口（与 @meting/core 的 Meting 对齐）
    base.ts             provider 基类
    types.ts
    providers/          netease / tencent / kugou / baidu / kuwo
  service/
    api.ts              /api 业务逻辑
    demo.ts             /demo 播放器页面
    lyric.ts            LRC 合并
  utils/
    auth.ts             HMAC-SHA1 token
    cache.ts            内存 LRU + KV
    cookie.ts           Cookie / referer 白名单
test/                   单元测试 + 与上游的对照测试
```

---

## 七、已知限制

1. **地区限制是最大的不确定性。** Cloudflare 的出口 IP 在境外，网易云/QQ 音乐可能限制部分接口或音质；播放地址通常需要登录 Cookie。需要稳定可用的 `url` 时，建议在 Worker 前面挂一个大陆中转，或直接跑在原项目支持的 Docker 环境。
2. **免费计划 CPU 限制 10ms/请求。** 本项目的加解密是微秒级，正常请求远低于限制；但重试 3 次、20s 超时的极端情况会拉长请求时间（等待 I/O 不计 CPU）。
3. **KV 最终一致**，刚写入的缓存可能在其他边缘节点读不到；对实时性要求高的场景可以只用内存缓存。
4. **没有内置限流**。公开部署建议在 Cloudflare 控制台给 `/api` 配 Rate Limiting 规则，避免被刷。
5. **不设置 `METING_TOKEN` 时没有鉴权**：`url`/`lrc`/`pic` 对所有人开放。如果同时配置了 `MUSIC_U`，等于把账号的播放权限公开，务必自行评估风险。
6. 上游 `@meting/core` 更新后，需要手动同步 `src/core/providers/`（本项目已锁定 1.6.2 的行为）。

---

## License

MIT。核心协议实现移植自 [metowolf/Meting-API](https://github.com/metowolf/Meting-API) 与 [@meting/core](https://www.npmjs.com/package/@meting/core)，版权归原作者所有。
