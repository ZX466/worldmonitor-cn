# 天下观(World Monitor) — 全局代码健康检查修复提示词合集

> 生成时间：2026-08-03  
> 审查范围：全项目（src/ server/ api/ config/ 层）  
> 审查方式：只读审查，未修改任何代码  
> 用途：直接交给 Claude Code 逐项修复

---

## 目录

1. [🔴 严重 — 优先修复](#1-严重--优先修复)
2. [🟠 高危 — 第二优先级](#2-高危--第二优先级)
3. [🟡 中危 — 第三优先级](#3-中危--第三优先级)
4. [🟢 轻微 — 批量清理](#4-轻微--批量清理)
5. [⛔ 已核实为安全（不要误修）](#5-已核实为安全不要误修)
6. [⚠️ 覆盖缺口](#6-覆盖缺口)

---

# 1. 🔴 严重 — 优先修复

## S-1: API Key 认证完全绕过

**文件：** `api/_api-key.js:10`

**问题：**
可信浏览器来源正则 `/^https:\/\/worldmonitor-[a-z0-9-]+\.vercel\.app$/` 缺少 `_cors.js` 要求的 `-elie-` 账户段，任意 Vercel 用户创建 `worldmonitor-xxx` 项目即可绕过。无 Origin 时回退 Referer，curl 可伪造。

项目内有三份互不一致的可信 Vercel 域正则（`middleware.ts` / `_cors.js` / `_api-key.js`）。

**修复提示词：**
请修复 `api/_api-key.js:10` 中的可信来源正则过宽导致 API Key 绕过问题：
1. 把 `BROWSER_ORIGIN_PATTERNS` 改为与 `api/_cors.js` 一致的带 `-elie-` 账户段版本
2. 把来源正则抽取到单一共享模块（如 `api/_origins.js`），`_cors.js` 与 `_api-key.js` 共同导入
3. 收紧 Referer 回退：仅当请求同时具备 `Sec-Fetch-Site: same-origin` 等浏览器专有头时才允许用 Referer 推导来源，否则视为无来源并要求 API Key

---

## S-2: safeHtml 消毒器存在解包绕过

**文件：** `src/utils/dom-utils.ts:84`

**问题：**
`walk()` 先 `Array.from` 快照子节点（第 79 行），解包非白名单元素时（第 84-87 行），被提升的子节点不在快照中，永不遍历、属性永不剥离。载荷 `<form><img src=x onerror=alert(1)></form>` 直接穿过。

**修复提示词：**
请修复 `src/utils/dom-utils.ts:84` 的 `safeHtml` 解包绕过：
1. 解包分支改为先调用 `walk(el)` 再提升节点，或改用 `parent.firstChild` 游标推进遍历
2. 从 `SAFE_ATTRS` 中移除 `style`
3. 考虑直接用项目已引入的 DOMPurify（参考 `DeductionPanel.ts:156`）替换自研消毒器

---

## S-3: Vite dev 代理存在路径穿越 + 开放代理（SSRF）

**文件：** `vite.config.ts:785-787`（天地图样式）、`vite.config.ts:1062-1112`（地图瓦片代理）、`vite.config.ts:922`（HLS 代理任意 IPv4）

**问题：**
天地图样式路径可目录穿越读取任意文件；地图瓦片代理接受任意 URL 无域名白名单；HLS 代理允许任意 IPv4:port 绕过域名白名单。

**修复提示词：**
请修复 `vite.config.ts` 中 dev 代理的 SSRF/穿越面：
1. 天地图样式插件（785-787）：解析后校验 `resolved.startsWith(publicDir + sep)`，拒绝白名单外路径
2. 地图瓦片代理（1062-1112）：增加域名白名单（osm/cartodb/esri），解析后拒绝私网/环回/链路本地 IP
3. HLS 代理（922）：删除任意 IPv4 放行，仅允许 `ALLOWED_HOSTS` 列表中的域名
4. RSS 代理（683）：`redirect: 'follow'` 改为 `redirect: 'manual'`，对 `Location` 重新做白名单校验
5. YouTube Live 插件（729）：校验 `channel` 参数 `^[A-Za-z0-9_@.-]{1,64}$`，fetch 添加超时

---

## S-4: 模拟假数据写入生产缓存 2h

**文件：** `server/worldmonitor/aviation/v1/list-airport-delays.ts:97-108` & `_shared.ts:533-596`

**问题：**
API key 缺失时生成模拟延误数据，标记为真实来源（`FLIGHT_DELAY_SOURCE_COMPUTED`），写入共享缓存 TTL 2h。上游恢复后最长 2h 内用户仍看到伪造数据。

**修复提示词：**
请修复模拟数据污染问题：
1. 模拟数据写入时绕过共享缓存层（TTL ≤ 60s 或不走缓存）
2. 添加显式标记字段（如 `simulated: true`）
3. 无 key 时应返回带 `upstreamUnavailable` 语义的空响应而非伪造事件

---

## S-5: i18n `escapeValue: false` 全局默认关闭

**文件：** `src/services/i18n.ts:101`

**问题：**
`initI18n()` 全局关闭插值转义 `interpolation: { escapeValue: false }`，`t()` 返回值进入约 100 处 `innerHTML`。可远端起点的链路：`cross-module-integration.ts:188` — `t('alerts.infraAlert', { name: cascade.source.name })`，`cascade.source.name` 来自远端。

**修复提示词：**
请修复 `src/services/i18n.ts:101` 的 `escapeValue: false` 问题：
1. 把 `escapeValue` 改为 `true`
2. 逐个排查因双重转义而显示异常的调用点
3. 对需要输出 HTML 的键，改用 i18next 的 `{{- var}}` 非转义插值语法显式标注
4. 优先检查 `cross-module-integration.ts:188`、以及 UcdpEventsPanel 和 ClimateAnomalyPanel 中来自远端 API 的插值点

---

## S-6: 大值缓存通过 URL 写入，静默失败

**文件：** `server/_shared/redis.ts:143`

**问题：**
`setCachedJson` 把序列化 JSON 拼进 Upstash REST URL（`/set/<key>/<value>/EX/<ttl>`），大响应（displacement 汇总、market quotes 等数十 KB）触发 HTTP 414，写入仅 `console.warn`。

**修复提示词：**
请修复 `server/_shared/redis.ts:143` 的大值缓存写入问题：
1. 改用 Upstash POST/pipeline 接口（body 传参）或 `POST /` 命令数组形式
2. 写入失败增加指标/日志级别区分而非静默降级
3. 超大 payload（>64KB）考虑分片或仅依赖内存缓存 + 明确 TTL 策略

---

## S-7: 上游瞬时错误被负缓存 24h

**文件：** `server/worldmonitor/military/v1/get-aircraft-details-batch.ts:85-91`

**问题：**
5xx/超时返回 null 触发 24h 负缓存哨兵。一次瞬时故障把该航空器条目"不存在"缓存一整天。

**修复提示词：**
请修复负缓存污染问题：
1. 仅对明确 404 返回 null（负缓存）
2. 5xx/超时抛出错误，让调用方走 stale-while-error 或短 TTL（默认 120s）
3. 审计所有向 `cachedFetchJson` 返回 null 的 handler，确保同类问题

---

# 2. 🟠 高危 — 第二优先级

## H-1: middleware.ts 是死代码，生产从未执行

**文件：** `middleware.ts`（根目录）

**问题：**
`middleware.ts`（Next.js 风格 `config.matcher`）在本项目（Vite SPA + Vercel 部署）中从未被引用或执行。其中的 bot UA 拦截、空/短 UA 拦截逻辑在生产与 dev 均不生效。

**修复提示词：**
请处理 `middleware.ts`：把 bot/UA 防护迁移到 `server/gateway.ts`（域 RPC 已有 `isBotUA`）或补齐到 `api/*.js` 遗留端点；若确认使用，删除该文件并说明真实防护链路。

---

## H-2: ESLint 关键规则被禁用

**文件：** `eslint.config.mjs`

**问题：**
6 项关键规则关闭：`no-unused-vars: off`、`no-explicit-any: off`、`eqeqeq: off`、`no-empty: off`、`no-console: off`、`no-undef: off`（全局）。项目 `tsconfig.json` 为 strict 模式，但 ESLint 形同虚设。

**修复提示词：**
请逐步恢复 `eslint.config.mjs` 中的规则：
1. `@typescript-eslint/no-unused-vars` → `"warn"`
2. `@typescript-eslint/no-explicit-any` → `"warn"`
3. `eqeqeq` → `["error", "always"]`
4. `no-empty` → `["error", { "allowEmptyCatch": true }]`
5. `no-undef` 保留 off 但添加注释（TS 已处理）

---

## H-3: escapeHtml 误当 sanitizeUrl 用

**文件：** `src/components/SecurityAdvisoriesPanel.ts:192`、`src/components/MapPopup.ts:2560`

**问题：**
两端以 `escapeHtml(url)` 渲染 `href`。`escapeHtml` 只转 `&<>"'`，不校验协议，`javascript:alert(1)` 原样写入。

**修复提示词：**
请修复两处 URL 协议未校验问题：
1. `SecurityAdvisoriesPanel.ts:192`：`href="${escapeHtml(a.link)}"` → `href="${sanitizeUrl(a.link)}"`
2. `MapPopup.ts:2560`：同上
3. `sanitizeUrl` 返回空串时降级为纯文本，不渲染 `<a>` 标签
4. `rel="noopener"` 补全为 `rel="noopener noreferrer"`
5. 额外修复 `MapPopup.ts:3083`：`escapeHtml(safeUrl)` 对已消毒 URL 二次转义 → 改为 `${safeUrl}`

---

## H-4: YouTube videoId 正则写错，播放功能失效

**文件：** `src/components/live-news/index.ts:433`、`src/components/live-news/index.ts:538`

**问题：**
`/^[w-]{10,12}$/` — `[w-]` 是字面字符类（只匹配 `w` 和 `-`），作者本意应为 `[\w-]`。所有真实 videoId（如 `iEpJwprxDdk`）全部匹配失败，YouTube 嵌入播放器永远无法启动。

**修复提示词：**
请修复两处 videoId 正则：
1. 将 `/^[w-]{10,12}$/` 改为 `/^[\w-]{10,12}$/`
2. 抽取为模块级常量 `const YOUTUBE_ID_RE = /^[\w-]{10,12}$/` 供两处复用

---

## H-5: 昼夜图层代码块复制，重复 id 图层推入同一数组

**文件：** `src/components/DeckGLMap.ts:1236-1253`

**问题：**
`buildLayers()` 中第 1236-1244 行与第 1245-1253 行是完全重复的两段代码。当 `dayNight` 开启时，两个 id 均为 `'day-night-layer'` 的 PolygonLayer 推入同一数组，deck.gl 警告重复 id。

**修复提示词：**
请删除 `DeckGLMap.ts:1245-1253` 那段重复的 `if (mapLayers.dayNight) { ... }` 代码块，只保留一实例。

---

## H-6: Map.ts destroy() 严重不完整，内存泄漏

**文件：** `src/components/Map.ts:277`（含 `Map.ts:247`、`DeckGLMap.ts:533`、`MapPopup.ts` 全类）

**问题：**
`destroy()` 缺失清理：
1. `Map.ts:277` — `destroy()` 未移除 `theme-changed` 匿名监听、`document mousemove/mouseup`、惯性 rAF
2. `DeckGLMap.ts:533` — `theme-changed` 未移除
3. `MapPopup.ts` — 全类无 `destroy()`，三个 `document` 级监听器在地图销毁时残留
4. `DeckGLMap.ts:4176/5028/5206` — 未追踪的 handler 与 `setTimeout`
5. `NewsPanel.ts:628` — `bindRelatedAssetEvents` 随滚动线性累积监听器

**修复提示词：**
请全面清理地图组件中的内存泄漏：
1. `Map.ts:277` `destroy()`：补全移除 `theme-changed` 监听、document 级事件、惯性 rAF（存储引用以便取消）
2. `DeckGLMap.ts:533`：添加 `theme-changed` 移除
3. `MapPopup.ts`：添加 `destroy()` 方法，移除三个 document 级监听器
4. `DeckGLMap.ts:4176/5028/5206`：为未追踪的 handler 添加清理逻辑
5. `NewsPanel.ts:628`：`bindRelatedAssetEvents` 调用前先解绑旧监听器

---

## H-7: 后端默认缓存策略过于激进 + 调试面暴露

**文件：** `server/gateway.ts:228-242`

**问题：**
未知 RPC 默认按 CDN"medium"档缓存，新增敏感端点若忘加 `X-No-Cache` 会被默认缓存；`_debug=1` 暴露 `X-Cache-Tier`；运行时环境变量可逐 RPC 改缓存档位无清单记录。

**修复提示词：**
请修复 `server/gateway.ts:228-242`：
1. 默认缓存档位改为 `no-store`
2. 白名单化可缓存 RPC（`RPC_CACHE_TIER` 显式声明才缓存）
3. `_debug` 信息仅在非生产环境输出或移除
4. 为 `CACHE_TIER_OVERRIDE_*` 增加文档与环境限制

---

## H-8: POST→GET 兼容 shim 参数覆盖与注入

**文件：** `server/gateway.ts:150-174`

**问题：**
body 标量用 `searchParams.set` 写入，可覆盖原 URL 同名查询参数；body 可注入 `_debug` 等控制参数；嵌套对象被静默丢弃。

**修复提示词：**
请修复 `server/gateway.ts:150-174`：
1. 仅当原查询不含该键时才写入（用 `append` 或存在性检查）
2. 过滤控制参数（`_debug` 等）
3. `Content-Length` 缺失/错误时拒绝转换
4. 记录被丢弃的字段（debug 日志）

---

## H-9: 客户端 RPC 重试无 jitter、无超时

**文件：** `src/services/runtime.ts:229,382-391`

**问题：**
重试为线性退避（125ms × 次数）无 jitter；本地 sidecar fetch 无默认超时；任何 `!response.ok`（含 400/404）都触发云端回退，浪费云端配额。

**修复提示词：**
请改进 `src/services/runtime.ts`：
1. 退避加随机 jitter（如 `base × 2^n × (0.5 + rand)`）
2. 为本地 fetch 增加默认 `AbortSignal.timeout(10s)`
3. 云端回退仅在 5xx/网络错误触发，4xx 直接返回

---

## H-10: 三份重复的 Origin 白名单实现

**文件：** `server/cors.ts` + `api/_cors.js` + `api/_api-key.js`

**问题：**
三份独立维护且互不一致的 Origin 白名单；三者都把"无 Origin 头"视为允许。

**修复提示词：**
请将 origin 策略收敛为单一模块（如 `server/_shared/origins.ts`），供三个文件复用；明确"无 Origin ≠ 可信"，对数据类 API 保留 key/UA 校验作为非浏览器防线。

---

## H-11: 限流失败 fail-open + IP 回退链可伪造

**文件：** `server/_shared/rate-limit.ts:53-55`、`api/_rate-limit.js`

**问题：**
Redis 不可用时返回 null（放行）；`getClientIp` 信任可伪造的 `x-forwarded-for`；全部缺失时所有匿名流量共享 `0.0.0.0` 单一桶。

**修复提示词：**
请修复限流 fail-open：Redis 不可用时用进程内令牌桶降级限流而非完全放行；`getClientIp` 按部署环境声明可信代理（Vercel 上仅信 `x-real-ip`）。

---

## H-12: 免费 GeoIP 服务无 key 且无限制调用

**文件：** `server/worldmonitor/cyber/v1/_shared.ts:45,364-410`

**问题：**
`fetchGeoIp` 用 ipinfo.io 免费档（~1000 req/day）+ freeipapi 回退，`GEO_MAX_UNRESOLVED=250` → 最多 500 次外部调用/冷启动。失败全部静默。

**修复提示词：**
请为 GeoIP 调用：
1. 添加持久化 IP→geo 缓存（Redis 长 TTL）避免重复解析
2. 为 ipinfo 配置 token 环境变量
3. 失败采样日志（每 N 次记一条）
4. 评估 `GEO_MAX_UNRESOLVED` 降到 50-100

---

## H-13: CSP 两份漂移 + middleware.ts 无 CSP

**文件：** `vercel.json:14` vs `index.html:6` vs `middleware.ts`（无）

**问题：**
`vercel.json` 配置的 CSP 包含 `'unsafe-inline'` + `'unsafe-eval'`；`index.html` 的 meta CSP 缺 `frame-ancestors / base-uri / object-src / form-action`；`middleware.ts` 完全不设 CSP，无法按请求生成 nonce。

**修复提示词：**
请统一 CSP 策略：
1. 将 CSP 下发点从 `vercel.json` 迁到 `middleware.ts`，支持按请求生成 nonce
2. 用 `strict-dynamic` + nonce 替代 `'unsafe-inline'`
3. 评估 `'unsafe-eval'` 是否必需（WASM 加载器）
4. 删除 `index.html` meta CSP 防止覆盖
5. `style-src` 的 `'unsafe-inline'` 因 deck.gl/maplibre 运行时注样式建议保留并加注释

---

## H-14: src-tauri/ 目录完全缺失

**文件：** `src-tauri/`（不存在）、`scripts/sync-desktop-version.mjs` / `build-sidecar-sebuf.mjs` / `desktop-package.mjs`（均不存在）

**问题：**
6 个 `desktop:*` 命令、3 个 `desktop:build:*`、sidecar 测试全部硬编码引用这些缺失文件，不可执行。

**修复提示词：**
请处理桌面构建缺失问题：要么创建完整的 Tauri v2 支持（`src-tauri/` + `scripts/`），要么从 `package.json` 中删除所有失效的 `desktop:*` / `build:desktop` / `version:*` / `test:sidecar` 脚本及相关依赖。

---

## H-15: README.md 完全缺失

**文件：** `README.md`（不存在）

**问题：**
根目录只有 `README.zh.md` 无英文版，且 `README.zh.md` 的 `[English](README.md)` 链接 404。

**修复提示词：**
请创建 `README.md`（英文版，与 `README.zh.md` 内容对称），核对所有相对链接有效。

---

## H-16: i18n 不对称 — en.json 多 45 key

**文件：** `src/locales/en.json`（1738 keys）、`src/locales/zh.json`（1695 keys，缺 45）

**问题：**
缺的 key 集中在 `countryBrief.*`（39 个：militaryActivity、economicIndicators 等）、`header.downloadApp`、`components.map.showMap`、`components.map.hideMap`。

**修复提示词：**
请在 `zh.json` 中补齐 45 个缺失 key，给出准确中文翻译，与 en 的 key 完全对称。若需一并检查其他语言文件。

---

## H-17: vercel.json CSP 头包含 unsafe-inline 和 unsafe-eval

**文件：** `vercel.json:14`

**问题：**
与 H-13 重复但侧重部署层 CSP 配置。

**修复提示词：**
见 H-13。

---

## H-18: `api/youtube/live.js` ReferenceError + 无校验

**文件：** `api/youtube/live.js:157`

**问题：**
`JSON.stringify(..., isLive, ...)` — `isLive` 从未声明（严格模式 → ReferenceError）；`channel` 参数未校验即拼入 YouTube URL；fetch 无超时。

**修复提示词：**
请修复 `api/youtube/live.js:157`：
1. 将 148-149 行的结果赋给 `const isLive = Boolean(liveMatch)`
2. 对 `channel` 参数校验 `^[A-Za-z0-9_@.-]{1,64}$`
3. 添加 `AbortSignal.timeout(10s)`

---

# 3. 🟡 中危 — 第三优先级

## M-1: 500 兜底错误响应体与其他错误不一致

**文件：** `server/gateway.ts:199`

**问题：**
顶层 catch 返回 `{ message: '...' }`，其他错误路径使用 `{ error: '...' }`。

**修复提示词：**
统一 `server/gateway.ts:199` 与 `server/error-mapper.ts` 的错误信封为 `{ error: string, details?: string }`。

---

## M-2: 4xx 消息可能携带内部细节

**文件：** `server/error-mapper.ts:39-40`

**问题：**
`instanceof Error ? error.message : String(error)` — handler 抛出内部错误消息（含上游 URL、token 缺失提示）可能返回给客户端。

**修复提示词：**
引入 `HttpError(message, status, { expose })` 约定，仅 `expose:true` 的 message 对客户端可见，其余映射为通用文案。

---

## M-3: 输入验证工具已定义但全代码库零使用

**文件：** `server/_shared/validate.ts:40-104`

**问题：**
`validateQueryParams` / `validateString` / `validateNumber` 等完全实现但无任何调用点。所有 RPC 参数从 query 裸解析。

**修复提示词：**
在请求管线接入验证工具：为 `symbols`（数量上限）、`query/country/category`（长度+字符白名单）、`days`（范围）、`limit/pageSize`（上限）提供约束。

---

## M-4: 无界用户输入直接拼 Redis 缓存键

**文件：** `server/worldmonitor/prediction/v1/list-prediction-markets.ts:107`

**问题：**
缓存键含未清洗、无长度限制的 `req.query`，可无限生成缓存条目（Redis 内存耗尽）。

**修复提示词：**
对 query/category 做长度截断（≤64）与字符白名单后入键，或改为规范参数 hash 作为键后缀。

---

## M-5: symbols 无上限导致无界并发上游请求

**文件：** `server/worldmonitor/market/v1/list-market-quotes.ts:56-65`

**问题：**
`req.symbols` 由 `params.getAll("symbols")` 无限制收集，handler 对其做 `Promise.all` 无界并发 Finnhub 请求。

**修复提示词：**
增加 symbols 数量上限（如 20-50，超限 400），引入并发限制（分批 5-8 并发）。

---

## M-6: 模块级回退缓存无过期且无陈旧标记

**文件：** `server/worldmonitor/infrastructure/v1/list-internet-outages.ts:16,313-318`

**问题：**
`fallbackOutagesCache` 为模块级可变状态，上游长期故障时无限期返回陈旧数据。无陈旧标记。

**修复提示词：**
为回退缓存增加最大陈旧时限（如 24h），响应中标记 `stale: true`；`country` 过滤改为精确匹配。

---

## M-7: 多个 handler 中上游错误被吞掉

**文件：** 多处
- `server/worldmonitor/seismology/v1/list-earthquakes.ts:67-70`
- `server/worldmonitor/economic/v1/get-fred-series.ts:44-46`
- `server/_shared/acled.ts`（无 token → `[]`）
- `server/worldmonitor/infrastructure/v1/list-internet-outages.ts:259-266`
- `server/worldmonitor/cyber/v1/_shared.ts`

**修复提示词：**
建立统一错误语义：在响应中加入 `upstreamUnavailable` / `sourceError` / `notConfigured` 状态字段，配置缺失返回 503 或显式标记，不可静默 200 + 空数据。

---

## M-8: 多 Page UNHCR 抓取无超时

**文件：** `server/worldmonitor/displacement/v1/get-displacement-summary.ts:88-91`

**修复提示词：**
为分页 fetch 添加 `AbortSignal.timeout`（单页 10-15s），总体 deadline 到达时返回已抓取部分 + stale 标记。

---

## M-9: ICS/RSS 并行抓取无超时 + 信息泄露

**文件：** `server/worldmonitor/research/v1/list-tech-events.ts:310-317`、`454`

**修复提示词：**
为每个 fetch 添加 `AbortSignal.timeout(10s)`；第 454 行内部 `error.message` 改为通用消息；对 `req.days`/`req.limit` 增加上限。

---

## M-10: api/*.js 遗留端点无认证/限流/预检

**文件：** 多个
- `api/opensky.js:62,85` — 内部 relay 参数透传、错误消息泄露
- `api/telegram-feed.js` — 无鉴权无限流，topic/channel 未校验
- `api/register-interest.js:45` — 限流键取 `x-forwarded-for`（可伪造）

**修复提示词：**
统一整改 `api/*.js`：转发 relay 前白名单化查询参数；错误仅返回通用消息；接入 `_rate-limit.js` 与 key/origin 策略；OPTIONS 统一走 `handleCorsPreflight`。

---

## M-11: 客户端直连外部 fetch 普遍无超时

**文件：** `src/services/eonet.ts:117`、`weather.ts`、`live-news.ts`、`military-flights.ts`、`tianditu-api.ts`、`oref-alerts.ts`、`telegram-intel.ts`、`gdacs.ts`、`maritime/index.ts`、`prediction/index.ts:214`

**修复提示词：**
在 `circuit-breaker.ts` 的 `run()` 内统一包裹请求级超时（默认 10s，可按 fn 配置）；`prediction/index.ts:214` 最终回退不要重复同一已失败的 URL。

---

## M-12: `server/env.d.ts` — 环境变量无具名声明

**文件：** `server/env.d.ts`

**修复提示词：**
为所有使用到的环境变量提供具名类型声明与集中访问函数（如 `env.CLOUDFLARE_API_TOKEN`），启动时对必需变量缺失打 warn。

---

## M-13: 上游 JSON 无运行时形状校验

**文件：** 多个 handler（economic/get-fred-series.ts、cyber、news/_feeds 等）

**修复提示词：**
为外部响应增加最小运行时校验，校验失败记 warn（含来源 URL）并返回带 `sourceError` 标记的响应。

---

## M-14: vite.config.ts manualChunks 过于细碎

**文件：** `vite.config.ts`（manualChunks 配置）

**修复提示词：**
合并低流量包（topojson → d3）；评估 locale-* 分包策略；设置合理 chunk 大小阈值。

---

## M-15: vitest 排除模式与 sidecar 脚本存在维护风险

**文件：** `vitest.config.ts` + `package.json`（`test:sidecar`）

**修复提示词：**
考虑统一测试配置：方案 A — 将 `node:test` 文件改为 `.test.ts` 让 Vitest 统一执行；方案 B — 在配置中添加注释明确说明分工。

---

## M-16: `test:e2e` 脚本链过长，串行执行

**文件：** `package.json`（`test:e2e` 脚本）

**修复提示词：**
确认 Playwright `webServer` 配置；考虑 `--grep` / `--project` 实现并行；添加 `test:e2e:ci` 专用 CI 脚本。

---

## M-17: 缺少 `test:coverage` 脚本

**文件：** `package.json`

**修复提示词：**
添加 `"test:coverage": "vitest run --coverage && npm run test:sidecar"` 脚本。

---

## M-18: `tsconfig.json` — `noUncheckedIndexedAccess` 与 `skipLibCheck` 的张力

**文件：** `tsconfig.json`

**修复提示词：**
评估将 `skipLibCheck` 改为 `false` 运行类型检查；如必需保留则加注释说明原因。

---

## M-19: `.npmrc` 镜像潜在可用性风险

**文件：** `.npmrc`

**修复提示词：**
确认 CI 环境正确使用镜像；考虑环境变量控制（`NPM_REGISTRY`）；定期验证包版本同步状态。

---

## M-20: NewsPanel 渲染竞态

**文件：** `src/components/NewsPanel.ts:393,454,628`

**问题：**
`Panel.setContent` 的 150ms 防抖会在聚类渲染完成后覆盖聚类视图；小列表分支在防抖内容落地前就 bind 事件丢失；滚动重复绑定事件。

**修复提示词：**
见 M-21 根因修复建议（Panel.ts 写入契约改造）。

---

## M-21: Panel.ts 写入契约不完善（根因）

**文件：** `src/app/Panel.ts:709,733,806`

**问题：**
`innerHTML` diff 渲染是全部面板共用写入点，也是 NewsPanel 三处渲染竞态的共同根因。`Panel.ts:806` 提供 `protected get signal(): AbortSignal` 但多数面板未使用。

**修复提示词：**
建议先改造 Panel.ts 的内容写入契约：提供取消机制 + 写入完成回调，再逐个面板修复，比逐个打补丁更根本。

**注意：** `Panel.ts:825-827` 的 `tooltipCloseHandler` 已在 `destroy()` 中正确移除，**不要误修**。

---

## M-22: PlaybackControl 滑块并发无序号守卫

**文件：** `src/components/PlaybackControl.ts:58`

**修复提示词：**
为滑块 `input` 的 `loadSnapshot` 添加序号守卫（`let requestSeq = 0`），只有最新请求的结果落地。

---

## M-23: deck.gl 多处类型安全 ! 断言

**文件：** `DeckGLMap.ts:1019/1077/1121/1167` — 聚类下标越界 `!` 断言

**修复提示词：**
改为可选链 `.at(idx)` 或添加有效下标守卫后再解引用。

---

## M-24: MarketPanel.ts 对 null price 做 ! 断言

**文件：** `MarketPanel.ts:29,133`

**问题：**
`price: number | null` 做 `!` 断言，null 是真实可达状态（`market/index.ts:47-48,126`），异常被 `market-loader.ts:111` 空 catch 吞掉。

**修复提示词：**
改为 `if (price !== null)` 守卫，修复 `market-loader.ts:111` 空 catch 问题。

---

## M-25: 地震坐标缺失 ?? 0

**文件：** `DeckGLMap.ts:1889`

**修复提示词：**
添加 `latitude ?? 0`、`longitude ?? 0` 防止渲染到几内亚湾。

---

## M-26: 中文关键词 \b 词边界不匹配

**文件：** `src/components/MonitorPanel.ts:130`

**修复提示词：**
`\b` 只匹配英文词边界，中文关键词永不匹配。改为 `(^|[^\p{L}])` + `u` flag 或统一改为 `.includes()`。

---

## M-27: 后台永久拉流

**文件：** `src/components/live-news/index.ts:208`

**问题：**
标签页隐藏时只清定时器不暂停播放，后台永久拉流，与 `IDLE_PAUSE_MS` 意图相反。

**修复提示词：**
标签页隐藏时暂停播放，可见时恢复。

---

## M-28: loadYouTubeApi 两条路径可能永不 settle

**文件：** `src/services/youtube-api.ts:58`

**修复提示词：**
为 `loadYouTubeApi` 添加 `Promise.race` 超时（15s），超时后重试或抛错。

---

## M-29: Map.ts 缩放阈值静默覆写用户手动图层开关

**文件：** `Map.ts:703`

**修复提示词：**
自动缩放阈值逻辑不应覆盖用户显式手动设置的图层开关，添加 `userOverride` 标记。

---

## M-30: `player-renderer.ts` 多处缺陷

**文件：** `src/components/player-renderer.ts:99/159/73`

**修复提示词：**
修复：1) `volumechange/pause/play` 处理器每次都第一行 `return`（逻辑失效）；2) render token 守卫恒真；3) HLS 错误恢复用陈旧 `activeChannel` 判断当前频道。

---

## M-31: 容错 404 响应无 CORS 头

**文件：** `api/[domain]/v1/[rpc].ts:34-36`

**修复提示词：**
为 catch-all 404/405 响应添加与 `server/cors.ts` 一致的 CORS 头。

---

## M-32: server CORS + 中间件问题

**文件：** `server/gateway.ts:150-174` / `server/cors.ts` / `server/error-mapper.ts` / `server/env.d.ts`

**问题：**
POST→GET 兼容 shim (150-174)：body 标量用 `searchParams.set` 写入，可覆盖原 URL 同名参数；body 可注入 `_debug` 等控制参数。

**修复提示词：**
仅当原查询不含该键时才写入（用 `append` 或存在性检查）；过滤控制参数（`_debug` 等）；`Content-Length` 缺失或错误时拒绝转换；记录被丢弃的字段（debug 日志）。

---

# 4. 🟢 轻微 — 批量清理

### 文档 / DX / 配置
- `README.zh.md:106-123` 安装指南补充变体 VITE_VARIANT 说明、.env.example 与 .env.china.example 区分
- `CONTRIBUTING.md:65-75` 补充桌面端构建依赖前提说明
- `LICENSE` 合规（AGPL-3.0），建议在 `npm run tauri` 安装后复核 `@tauri-apps/cli` 许可证
- `src/config/variants/` 四种变体配置完整，已验证
- `npm run dev` 可用，但应补充 `.env.example` 使用说明

### 安全已确认（不要误修）
见第 5 节。

---

# 5. ⛔ 已核实为安全（不要误修）

以下位置经审查确认使用正确，**不要修改**：

- `DeductionPanel.ts:156` — DOMPurify 用法正确
- `CountryDeepDivePanel.ts:1034` — `formatBrief` 中使用 `decodeEntities`，配合 `textContent` 使用，不会反转转义
- `urlState.ts:66` — `parseMapUrlState` 全项目校验最严谨（枚举白名单 + clamp + 正则）
- `meta-tags.ts:130-137`、`TradePolicyPanel.ts:284`、`CountryIntelModal.ts:264` — 正确使用 `sanitizeUrl`
- `cache-purge.js` — `timingSafeEqual` 使用正确
- 约 20 个已正确使用 `sanitizeUrl` 的组件（详见 Qwen 报告附件）
- `Panel.ts:825-827` — `tooltipCloseHandler` 在 `destroy()` 中已正确移除，无泄漏

---

# 6. ⚠️ 覆盖缺口

以下范围因上下文限制**未完成扫描**，建议补充：

1. **`src/app/` 目录整体** — 核心应用管线、路由、事件分派
2. **`Panel.ts`** — 全部面板的基类写入契约（已知 M-21 需改造但未深入扫描）
3. **`VirtualList.ts`** — 虚拟滚动列表

已知线索（来自交叉引用）：
- `Panel.ts:709/733` 的 `innerHTML` diff 渲染是全部面板共用写入点，也是 M-20 三项渲染竞态的共同根因
- `Panel.ts:806` 提供 `protected get signal(): AbortSignal` 但多数面板未使用

---

## 修复顺序建议

| 批次 | 范围 | 估计风险降低 |
|------|------|------------|
| **第 1 批 (S-1~S-7)** | 安全屏障 — API Key、XSS sanitizer、SSRF 代理、CSP、i18n 转义 | 最高 |
| **第 2 批 (H-1~H-18)** | 正确性 + 内存泄漏 + 缓存污染 + CI/构建 | 高 |
| **第 3 批 (M-1~M-32)** | 错误处理、类型安全、限流、竞态条件、配置优化 | 中 |
| **第 4 批 (🟢)** | 文档、i18n 补齐、DX 改进 | 低 |
| **补充扫描** | `src/app/`、`Panel.ts`、`VirtualList.ts` | 待定 |