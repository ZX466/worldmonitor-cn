# 任务 B 报告：安全 & XSS 审计

审查者：Qwen（只读审查，未修改任何源码）
范围：`src/utils/sanitize.ts`、全部 `innerHTML` 注入点、`middleware.ts` / `vercel.json` CSP、`api/_cors.js`、`api/_api-key.js`、`api/_rate-limit.js`、渲染远端数据的组件。

前置事实（用于判定严重度）：
- 本项目是纯 TypeScript，无 React，因此不存在 `dangerouslySetInnerHTML`。真实攻击面是 167 处 `innerHTML =` 字符串赋值。
- `escapeHtml()` 只做 HTML 实体转义，**不做协议白名单校验**；`sanitizeUrl()` 才做协议校验。二者混用是本项目最主要的漏洞模式。
- `docs/CODE_REVIEW_REPORT.md`（第 21、154-170、402 行）已记录 CSP `'unsafe-inline'` 问题，下文 B-04 补充的是「为何当前无法直接移除」与两份 CSP 不同步的新信息。

---

## [api/_api-key.js:10] 浏览器可信来源正则漏掉 `-elie-` 段，导致 API Key 完全绕过

**类型：** 逻辑 Bug

**问题描述：**
`_api-key.js:10` 的可信浏览器来源模式为：

```js
/^https:\/\/worldmonitor-[a-z0-9-]+\.vercel\.app$/
```

而 `api/_cors.js` 中对应的 Vercel 预览域模式要求包含账户段：

```js
/^https:\/\/worldmonitor-[a-z0-9-]+-elie-[a-z0-9]+\.vercel\.app$/
```

两者不一致，且 `_api-key.js` 的版本明显更宽松。任何人都可以在自己的 Vercel 账户下创建一个名为 `worldmonitor-xxx` 的项目，得到 `https://worldmonitor-xxx.vercel.app` 这样的合法 HTTPS 来源。该来源命中 `isTrustedBrowserOrigin()`（第 20-22 行），于是 `validateApiKey()` 在第 48-56 行直接返回 `{ valid: true, required: false }` —— 不需要任何 API Key 即通过鉴权。

放大风险的第二点：第 36-37 行在没有 `Origin` 头时回退到 `Referer` 推导来源。`Referer` 对非浏览器客户端（curl / 脚本）是完全可伪造的，因此攻击者甚至不需要真实部署，直接发送 `Referer: https://worldmonitor-x.vercel.app/` 即可。这使得所有依赖 `validateApiKey` 的路由（如 `api/rss-proxy.js`）的配额与鉴权保护失效。

**修复提示词：**
请修复 `api/_api-key.js:10` 中的可信来源正则过宽导致 API Key 绕过问题。在 `BROWSER_ORIGIN_PATTERNS` 中，将 `/^https:\/\/worldmonitor-[a-z0-9-]+\.vercel\.app$/` 改为与 `api/_cors.js` 完全一致的 `/^https:\/\/worldmonitor-[a-z0-9-]+-elie-[a-z0-9]+\.vercel\.app$/`；更进一步，把这组来源模式抽取到单一共享模块（如 `api/_origins.js`）由 `_cors.js` 与 `_api-key.js` 共同导入，避免两份正则再次漂移。同时在 `validateApiKey` 中收紧 `Referer` 回退路径：仅当请求同时具备 `Sec-Fetch-Site: same-origin` 等浏览器专有头时才允许用 `Referer` 推导来源，否则视为无来源并要求 API Key。

---

## [src/utils/dom-utils.ts:84] safeHtml 白名单消毒器存在解包绕过，可注入 onerror 执行任意脚本

**类型：** 逻辑 Bug

**问题描述：**
`safeHtml()`（第 76 行）的 `walk()` 在第 79 行先对子节点做了快照：

```ts
const children = Array.from(parent.childNodes)
for (const node of children) { ... }
```

当遇到不在 `SAFE_TAGS` 中的元素时，第 84-87 行执行「解包」——把该元素的子节点插入父节点后删除自身，然后 `continue`：

```ts
while (el.firstChild) parent.insertBefore(el.firstChild, el)
parent.removeChild(el)
continue
```

被提升上来的子节点**不在第 79 行的快照数组里**，因此本轮循环永远不会遍历到它们，`walk(el)`（第 102 行）也不会被调用。结果是：这些节点既不会被标签白名单过滤，也不会被属性剥离。

可用载荷：

```html
<form><img src=x onerror=alert(document.domain)></form>
```

`form` 不在白名单 → 被解包 → `img` 被插入父节点但从未被遍历 → `onerror` 属性完整保留 → 插入文档后立即执行。等价地 `<table><img src=x onerror=...></table>`、任意层数嵌套均可绕过。

次要问题：`SAFE_ATTRS`（第 73 行）包含 `style`，允许 `position:fixed;top:0;left:0;width:100vw;height:100vh;opacity:0` 这类 CSS 注入，可做点击劫持覆盖层。

当前唯一消费者是 `src/components/Panel.ts:222` 的 `tooltip.appendChild(safeHtml(options.infoTooltip))`，21 处调用点传入的都是 `t('...')` 的 i18n 字符串（见 B-03，i18n 插值未转义），因此该绕过是可被 B-03 触及的真实链路，而非纯理论缺陷。

**修复提示词：**
请修复 `src/utils/dom-utils.ts:84` 中 `safeHtml` 的解包绕过问题。在函数 `safeHtml` 的 `walk` 内部，将解包分支改为「先递归清洗再提升」：在 `while (el.firstChild) parent.insertBefore(...)` 之前先对 `el` 调用 `walk(el)`，或改为不再使用预先快照、而以 `parent.firstChild` 游标向前推进的遍历方式，确保任何被提升到父层的节点都必定经过一次标签与属性清洗。同时从 `SAFE_ATTRS` 中移除 `style`（改为仅允许 `class`），以消除 CSS 注入与点击劫持覆盖层的可能。若可行，直接改用项目已引入的 DOMPurify（参见 `src/components/DeductionPanel.ts:156` 的用法）替换这个自研消毒器。

---

## [src/services/i18n.ts:101] i18next 配置 escapeValue:false，t() 插值未转义且输出直接进入 innerHTML

**类型：** 逻辑 Bug

**问题描述：**
`initI18n()` 在第 101-103 行显式关闭了 i18next 的插值转义：

```ts
interpolation: {
  escapeValue: false, // not needed for these simple strings
},
```

而 `t()`（第 122-124 行）的返回值在项目中约 100 处被原样拼进 `innerHTML` 模板字符串，且是 `Panel.ts:222` `safeHtml(options.infoTooltip)` 的唯一数据来源。这意味着任何传入 `t(key, options)` 的插值变量都是未经转义的 HTML 注入点。

已确认的可达链路：`src/services/cross-module-integration.ts:188`

```ts
title: t('alerts.infraAlert', { name: cascade.source.name }),
```

`cascade.source.name` 来自基础设施级联数据（远端数据源），未做任何转义即被插入译文；该 `title` 随后进入告警渲染路径的 `innerHTML`。同一文件第 189-192 行的 `t('alerts.countriesAffected', { impact: highestImpact })` 同理。

缓解因素（据此定为高危而非严重）：locale JSON（`src/locales/*.json`）是通过 `import.meta.glob` 在构建期打进 bundle 的本地资源（第 34-37 行），译文模板本身不可被攻击者控制；因此风险集中在**插值变量**取自远端数据的那些调用点，而非译文键本身。但 `escapeValue: false` 是全局默认关闭，任何后续新增的 `t(key, { remoteValue })` 调用都会静默成为注入点，属于危险默认值。

**修复提示词：**
请修复 `src/services/i18n.ts:101` 中 `escapeValue: false` 造成的插值注入风险。在 `initI18n` 的 `interpolation` 配置中把 `escapeValue` 改为 `true`，然后逐一排查因双重转义而显示异常的调用点：对那些确实需要输出 HTML 片段的键，改用 i18next 的 `{{- var}}` 非转义插值语法显式标注，而不是全局关闭转义。特别检查 `src/services/cross-module-integration.ts:188` 的 `t('alerts.infraAlert', { name: cascade.source.name })`，确认远端来源的 `cascade.source.name` 在开启转义后被正确处理。

---

## [src/components/SecurityAdvisoriesPanel.ts:192] 远端 RSS link 用 escapeHtml 而非 sanitizeUrl，javascript: 协议可执行

**类型：** 逻辑 Bug

**问题描述：**
第 192 行渲染安全公告标题链接：

```ts
<a href="${escapeHtml(a.link)}" target="_blank" rel="noopener" class="sa-title">${escapeHtml(a.title)}</a>
```

`escapeHtml()`（`src/utils/sanitize.ts:9`）只把 `& < > " '` 转成实体，**不检查 URL 协议**。字符串 `javascript:alert(document.domain)` 中没有任何需要转义的字符，因此原样写入 `href`，用户点击链接即执行脚本。

`a.link` 完全来自远端 RSS：`src/services/security-advisories.ts:258-263` 通过
`item.querySelector('link[href]')?.getAttribute('href')` 或 `item.querySelector('link')?.textContent`
读取，无协议校验。项目已有正确工具 `sanitizeUrl()`（同文件第 14 行，仅放行 `http:`/`https:`），本处属于防护遗漏。

同一渲染块中 `${levelLabel}`（第 189 行）与 `${flag}`（第 190 行）也未转义，但二者由 `getLevelLabel()` / `getSourceFlag()` 本地映射产生，风险低。

**修复提示词：**
请修复 `src/components/SecurityAdvisoriesPanel.ts:192` 中的 URL 协议未校验问题。在渲染公告条目的模板里，把 `href="${escapeHtml(a.link)}"` 改为 `href="${sanitizeUrl(a.link)}"`（`sanitizeUrl` 已从 `@/utils/sanitize` 导入或需补充导入），并在 `sanitizeUrl` 返回空串时不渲染 `<a>` 标签而降级为纯文本标题，同时把 `rel="noopener"` 补全为 `rel="noopener noreferrer"`。

---

## [src/components/MapPopup.ts:2560] 军舰弹窗 usniArticleUrl 同样用 escapeHtml 包裹 href

**类型：** 逻辑 Bug

**问题描述：**
第 2560 行：

```ts
href="${escapeHtml(vessel.usniArticleUrl)}"
```

与 B-04 完全同一缺陷模式：`escapeHtml` 不做协议白名单，`javascript:` URI 可穿透。`vessel.usniArticleUrl` 来自 USNI 远端舰船情报数据。

值得注意的是**同一文件内其他所有外链都已正确使用 `sanitizeUrl`**（如第 3033 行 `const safeUrl = sanitizeUrl(event.sourceUrl)`、`renderGdeltArticle` 中的 `sanitizeUrl(article.url)`），因此本处是孤立的防护遗漏，修复成本极低。

**修复提示词：**
请修复 `src/components/MapPopup.ts:2560` 中的 URL 净化不一致问题。在渲染军舰弹窗的函数中，把 `href="${escapeHtml(vessel.usniArticleUrl)}"` 改为 `href="${sanitizeUrl(vessel.usniArticleUrl)}"`，与该文件其余外链保持一致；并在 `sanitizeUrl` 返回空串时整体不渲染该 attribution 区块。

---

## [src/components/MapPopup.ts:3083] sanitizeUrl 结果再被 escapeHtml 包裹，造成双重转义

**类型：** 逻辑 Bug

**问题描述：**
第 3033 行已经正确净化：

```ts
const safeUrl = sanitizeUrl(event.sourceUrl)
```

但第 3083 行又套了一层：

```ts
href="${escapeHtml(safeUrl)}"
```

`sanitizeUrl()` 的返回值在 `src/utils/sanitize.ts:24`/`39` 处已经过 `escapeAttr()`（即 `escapeHtml`）处理。再转义一次会把 `&amp;` 变成 `&amp;amp;`。结果是所有带多个查询参数的来源链接（`?a=1&b=2`）跳转后参数错乱或 404。这不是安全漏洞而是正确性缺陷，但说明 `sanitizeUrl` 内部隐式转义的设计容易被误用。

**修复提示词：**
请修复 `src/components/MapPopup.ts:3083` 中的双重转义问题。把 `href="${escapeHtml(safeUrl)}"` 改为 `href="${safeUrl}"`，因为第 3033 行的 `sanitizeUrl` 已在 `src/utils/sanitize.ts` 内部通过 `escapeAttr` 完成属性转义。同时建议在 `src/utils/sanitize.ts` 的 `sanitizeUrl` 上方补一行注释，明确说明「返回值已转义，调用方不要再次 escape」，以防其他调用点重犯。

---

## [vercel.json:14] CSP 含 script-src 'unsafe-inline'，且与 index.html 中第二份 CSP 不同步

**类型：** 逻辑 Bug

**问题描述：**
`vercel.json:14` 的 CSP 同时对脚本与样式放行内联：

```
script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://www.youtube.com ...
style-src 'self' 'unsafe-inline' https://fonts.googleapis.com
```

`script-src 'unsafe-inline'` 意味着 CSP 对本报告中所有 XSS 发现（B-02/B-03/B-04/B-05）**不提供任何纵深防御**：一旦注入成功，内联 `onerror` / `<script>` 会被正常执行。此问题 `docs/CODE_REVIEW_REPORT.md`（第 21、154-170、402 行）已记录。

本次审计补充两点新信息：

1. **存在两份彼此独立的 CSP。** `index.html:6` 有一份 `<meta http-equiv="Content-Security-Policy">`，其内容与 `vercel.json:14` 并不一致 —— meta 版本**缺少** `frame-ancestors`、`base-uri 'self'`、`object-src 'none'`、`form-action 'self'` 这四条指令。由于 `<meta>` CSP 与响应头 CSP 会取交集执行，两份策略长期手工维护必然继续漂移；且 `frame-ancestors` 在 meta 标签中本就无效，实际防点击劫持只依赖响应头。
2. **`middleware.ts` 没有设置任何 CSP。** 中间件只做 Bot-UA 过滤与变体子域 OG 页面返回，因此不存在「按请求动态生成 nonce」的现成位置 —— 这是当前无法直接移除 `'unsafe-inline'` 的结构性原因，需要先把 CSP 下发点迁移到中间件。

**修复提示词：**
请修复 `vercel.json:14` 与 `index.html:6` 两份 CSP 不同步、且 `script-src 'unsafe-inline'` 削弱 XSS 防护的问题。分两步：第一步，先让两份策略内容完全一致（把 `base-uri 'self'`、`object-src 'none'`、`form-action 'self'` 补进 `index.html:6` 的 meta，并在注释中标注两处必须同步修改），或直接删除 `index.html` 的 meta 版本只保留响应头这一唯一来源。第二步，把 CSP 的下发位置从 `vercel.json` 静态头迁移到 `middleware.ts`，在中间件中为每个请求生成随机 nonce、以 `script-src 'self' 'nonce-<random>' 'wasm-unsafe-eval'` 替换 `'unsafe-inline'`，并同步为 HTML 中的内联脚本注入相同 nonce；`style-src` 可暂时保留 `'unsafe-inline'`（deck.gl / maplibre 运行时注入样式），但需在配置中注释说明该例外的原因。

---

## [api/_rate-limit.js:12] Upstash 环境变量缺失时限流静默完全失效（fail-open）

**类型：** 错误处理

**问题描述：**
`getRatelimit()` 在缺少 `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` 时返回 `null`，`checkRateLimit()` 随即返回 `null`，而所有调用方都把 `null` 当作「放行」。结果是：只要环境变量未配置或配置错误，全站限流**在没有任何日志或告警的情况下彻底关闭**。

同一文件另有三个问题：
1. `getClientIp()` 依次信任 `x-real-ip` → `cf-connecting-ip` → `x-forwarded-for` 的第一段。这些头对直连客户端均可伪造，攻击者只需轮换伪造 IP 即可无限突破限流窗口。
2. Redis 调用外层是 `catch { return null }` —— Redis 抖动同样导致 fail-open，而非 fail-closed 或降级为更严格的本地阈值。
3. 限流阈值 `slidingWindow(300, '60 s')`（每分钟 300 次）对代理类接口偏宽松。

**修复提示词：**
请修复 `api/_rate-limit.js:12` 起的限流 fail-open 问题。在 `getRatelimit` 检测到 Upstash 环境变量缺失时，至少输出一次 `console.error` 级别的启动告警，并在生产环境（`process.env.NODE_ENV === 'production'`）下让 `checkRateLimit` 返回「拒绝」而非 `null`，避免静默关闭防护；把 Redis 异常的 `catch { return null }` 改为记录错误并回退到一个进程内的保守本地阈值。同时收紧 `getClientIp`：仅信任平台注入的 `x-vercel-forwarded-for` 或 `cf-connecting-ip`，不要信任客户端可任意设置的 `x-real-ip` 与 `x-forwarded-for` 首段。

---

## [api/story.js:47] 原始 type / ts 查询参数直接拼入 302 Location 头

**类型：** 逻辑 Bug

**问题描述：**
第 39-40 行读取查询参数后未做任何白名单校验，第 47 行直接拼进重定向目标：

```js
const type = url.searchParams.get('t') || 'ciianalysis'
const ts = url.searchParams.get('ts') || ''
...
const spaUrl = `${baseUrl}/?c=${countryCode}&t=${type}${ts ? `&ts=${ts}` : ''}`
...
res.writeHead(302, { Location: spaUrl })
```

`type` 与 `ts` 是未净化的原始字符串，被写入 `Location` 响应头 —— 属于响应头注入 / 参数污染面。相比之下，前端的 `src/services/meta-tags.ts:130-137` 对同名参数做了严格白名单（`validTypes.includes(...)`），后端却没有，两侧校验强度不一致。

第二个问题：`baseUrl` 由 `req.headers.host` 构造（第 45 行），`Host` 头由客户端控制，在 Vercel 未严格绑定域名的场景下可被用于构造指向攻击者域的 `Location`、`og:image` 与 `canonical`（第 61-98 行的 `imageUrl` / `storyUrl` 均基于它）。

第三个问题：本路由**没有任何 CORS 检查、来源检查、限流或 API Key 校验**，是完全开放的端点。

第四个问题：本地 `esc()`（第 104-110 行）只转义 `& " < >`，**不转义单引号 `'`**，与 `src/utils/sanitize.ts` 的 `escapeHtml` 不一致；虽然当前所有插值点都用双引号包裹属性，但该差异是易踩的陷阱。

**修复提示词：**
请修复 `api/story.js:47` 中原始查询参数进入 302 `Location` 头的问题。在 `handler` 中，对 `type` 复用与 `src/services/meta-tags.ts:130-137` 相同的白名单（`['ciianalysis','crisisalert','dailybrief','marketfocus']`，不匹配则回退默认值），对 `ts` 用 `/^\d{1,13}$/` 校验后再拼接，对 `countryCode` 用 `/^[A-Z]{2,3}$/` 校验；`baseUrl` 不要从 `req.headers.host` 取，改为使用固定的 `https://worldmonitor.app` 或对 `host` 做允许域名白名单校验。同时把第 104 行的 `esc()` 补上 `.replace(/'/g, '&#39;')` 以与 `src/utils/sanitize.ts` 的 `escapeHtml` 行为一致。

---

## [api/telegram-feed.js:1] 无鉴权无限流，topic / channel 参数未校验即透传至上游

**类型：** 逻辑 Bug

**问题描述：**
该路由既不调用 `validateApiKey()` 也不调用 `checkRateLimit()`，是完全开放端点。`topic` 与 `channel` 两个查询参数未做任何格式校验或白名单过滤即被透传给上游 relay 服务（仅 `limit` 被 clamp 到 1..200）。这既是一个可被滥用的免费代理，也把参数校验责任完全推给了上游 —— 若上游按 channel 名做路径拼接，则存在路径穿越 / SSRF 放大面。

对照 `api/rss-proxy.js` 的做法（`isDisallowedOrigin` + `validateApiKey` + `checkRateLimit` + 约 300 条 `ALLOWED_DOMAINS` 白名单）可见项目内已有成熟范式，本路由属于漏挂防护。

**修复提示词：**
请修复 `api/telegram-feed.js` 缺少鉴权、限流与输入校验的问题。在 handler 开头补齐与 `api/rss-proxy.js` 一致的三层防护：先 `isDisallowedOrigin(req)` 拒绝非法来源，再 `validateApiKey(req)`，再 `await checkRateLimit(req)`；随后对 `channel` 用 `/^[A-Za-z0-9_]{1,64}$/` 校验、对 `topic` 用固定枚举白名单校验，任一不匹配立即返回 400，不要把未校验的值透传给上游 relay。

---

## [api/register-interest.js:1] Edge Runtime 下用进程内 Map 限流，既无效又内存无界增长

**类型：** 内存泄漏

**问题描述：**
文件顶部声明 `const rateLimitMap = new Map()`，同时该路由配置 `runtime: 'edge'`。两个后果：

1. **限流无效**：Edge Function 是多实例、可随时冷启动的，每个实例持有独立的 `Map`，攻击者的请求被负载均衡打散到不同实例后各自计数，实际配额被放大到「实例数 × 阈值」。
2. **内存泄漏**：`Map` 只增不减 —— 代码中没有任何 TTL 清理或 `delete` 逻辑，长生命周期实例上每个新 IP 都会永久占用一个条目，内存单调增长直到实例被回收。

此外该路由信任可伪造的 `x-forwarded-for`，且未调用共享的 `validateApiKey()` / `checkRateLimit()`。

**修复提示词：**
请修复 `api/register-interest.js` 中进程内 `rateLimitMap` 的失效限流与内存泄漏问题。删除模块级的 `const rateLimitMap = new Map()`，改为调用项目共享的 `checkRateLimit(req)`（`api/_rate-limit.js`，基于 Upstash，跨实例一致），并补上 `isDisallowedOrigin(req)` 来源校验；同时不要用客户端可伪造的 `x-forwarded-for` 作为限流键，改用 `_rate-limit.js` 收紧后的 `getClientIp` 实现。

---

## [api/cache-purge.js:1] redisScan 调用在 try/catch 之外，Redis 异常导致未捕获拒绝

**类型：** 错误处理

**问题描述：**
`await redisScan(prefixedPattern, MAX_SCAN_ITERATIONS)` 位于任何 `try/catch` 之外。Redis 网络抖动、认证失败或超时都会让该 Promise 拒绝且无人捕获，在 Edge Runtime 中表现为未处理的 rejection 与裸 500，调用方拿不到任何结构化错误信息，也不会有可追踪的日志上下文。

同一文件另有一处防护不一致：该路由使用了 `getCorsHeaders(...)` 生成响应头，但**从未调用 `isDisallowedOrigin(req)` 做实际的来源拦截** —— 只是「回了正确的 CORS 头」而没有「拒绝非法来源」。Bearer token 校验本身（`timingSafeEqual` + HMAC）实现是稳妥的。

**修复提示词：**
请修复 `api/cache-purge.js` 中 `redisScan` 未被 try/catch 包裹导致未捕获 Promise 拒绝的问题。在 handler 中把 `await redisScan(prefixedPattern, MAX_SCAN_ITERATIONS)` 及后续的删除操作一并放入 `try/catch`，catch 分支记录错误并返回带 `getCorsHeaders` 的 503 结构化响应而不是裸 500；同时在该路由的鉴权之前补上 `isDisallowedOrigin(req)` 的来源拦截，与 `api/rss-proxy.js` 的防护顺序保持一致。

---

## [api/rss-proxy.js:1] 重定向目标的域名白名单校验缺少 www 归一化，与首次请求逻辑不一致

**类型：** 逻辑 Bug

**问题描述：**
本路由是全项目防护最完整的端点（来源校验 + API Key + 限流 + 约 300 条 `ALLOWED_DOMAINS` SSRF 白名单），但其重定向处理分支只做了：

```js
ALLOWED_DOMAINS.includes(redirectUrl.hostname)
```

而首次请求的 URL 校验路径额外做了 `www.` 前缀与裸域的归一化。两处逻辑不一致会导致：一个白名单中以裸域形式登记的源站，若返回 301 跳到自身的 `www.` 版本，重定向校验就会失败并把正常的 feed 判为非法。这是可用性缺陷而非安全绕过（方向是偏严），但会造成难以定位的间歇性 feed 失败。

另有信息泄露：错误响应中返回了 `details: error.message` 与 `url: feedUrl`，会把上游内部错误与完整目标 URL 暴露给调用方。

**修复提示词：**
请修复 `api/rss-proxy.js` 中重定向目标域名校验与首次请求校验不一致的问题。把首次请求路径里的 `www.` / 裸域归一化逻辑抽成一个共用函数（如 `isAllowedHost(hostname)`），让初次 URL 校验与重定向校验都调用它，确保两处行为完全一致。同时把错误响应中的 `details: error.message` 与 `url: feedUrl` 移除或仅在非生产环境返回，避免上游错误信息与目标 URL 外泄。

---

## [api/og-story.js:39] 未在白名单中的 countryCode 原样进入 SVG 输出（当前已被 escapeXml 兜住）

**类型：** 逻辑 Bug

**问题描述：**
第 37-38 行读取并大写化 `c` 参数，第 42 行在 `COUNTRY_NAMES` 查表失败时回退到原始输入：

```js
const countryCode = (url.searchParams.get('c') || '').toUpperCase()
const countryName = COUNTRY_NAMES[countryCode] || countryCode || 'Global'
```

`countryCode` 未经 `/^[A-Z]{2,3}$/` 之类的格式校验。经完整通读该文件确认，两个注入点都调用了 `escapeXml()`：第 118 行 `${escapeXml(countryName.toUpperCase())}`、第 123 行 `${escapeXml(countryCode)}`，因此**当前不存在可利用的 SVG XSS**。

但仍有两处需要收紧：
1. `escapeXml()`（第 231-237 行）**不转义单引号 `'`**，一旦将来有插值点落在单引号包裹的 SVG 属性中即可逃逸；
2. `countryCode` 缺少长度上限，超长输入会被拼进 `<text>` 与状态胶囊宽度计算中，可产出畸形的巨幅 SVG（轻量 DoS / 缓存污染），且该路由没有任何 CORS、限流或 API Key 防护。

`normalizeLevel()`（第 51-54 行）用 `hasOwnProperty` 做白名单、`score` 被 clamp 到 0..100，这两处处理是正确的。

**修复提示词：**
请修复 `api/og-story.js:39` 中 `countryCode` 缺少格式校验的问题。在 `handler` 里参照 `normalizeLevel` 的白名单写法，对 `countryCode` 加上 `/^[A-Z]{2,3}$/` 校验，不匹配则回退为 `'Global'`，避免任意长度字符串进入 SVG 文本与宽度计算；同时把第 231 行的 `escapeXml` 补上 `.replace(/'/g, '&apos;')` 以覆盖单引号属性场景，并为该路由补上 `checkRateLimit(req)` 限流。

---

## [middleware.ts:1] 中间件不校验任何查询参数，且 Vercel 预览域正则过于宽松

**类型：** 逻辑 Bug

**问题描述：**
`middleware.ts` 的 `config.matcher` 覆盖 `['/', '/api/:path*', '/favico/:path*']`，是全站请求的统一入口，但它**只做 Bot-UA 过滤**（无 UA 或 `ua.length < 10` 则拦截），对查询参数不做任何校验或归一化。因此 B-09（`api/story.js` 的 `t`/`ts` 参数）这类问题在中间件层没有任何兜底，每个下游路由都必须自己重复实现校验，而实测中多个路由（`telegram-feed.js`、`story.js`、`og-story.js`）都漏掉了。

另外 `VERCEL_PREVIEW_RE = /^[a-z0-9-]+-[a-z0-9]{8,}\.vercel\.app$/` 过于宽松，任何符合该形状的第三方 Vercel 域名都能匹配；这与 B-01 中 `_api-key.js` 的问题同源 —— 项目内存在三份彼此不一致的「可信 Vercel 域」正则（`middleware.ts`、`api/_cors.js`、`api/_api-key.js`）。

变体子域的 OG HTML 来自硬编码的 `VARIANT_OG` 映射，插值安全，无问题。

**修复提示词：**
请修复 `middleware.ts` 缺少统一输入校验、以及 Vercel 预览域正则与其他模块不一致的问题。在中间件中为 `/api/:path*` 增加一层通用的查询参数卫兵：对超长参数值（如 > 512 字符）和包含 CR/LF 等控制字符的参数直接返回 400，作为下游路由的兜底防线。同时把 `VERCEL_PREVIEW_RE` 与 `api/_cors.js`、`api/_api-key.js` 中的 Vercel 域模式统一抽取到单一共享模块，三处改为导入同一常量，消除正则漂移。

---

## 已核实为安全（无需修改，供交叉参考）

以下位置本次已逐一打开确认，防护正确，不应出现在修复清单中：

- `src/components/DeductionPanel.ts:156` — `DOMPurify.sanitize(await marked.parse(...))`，AI 生成 Markdown 的正确处理范式。
- `src/components/CountryDeepDivePanel.ts:1034` `formatBrief` — 先 `escapeHtml` 再按正则重建 `<strong>` / `<p>` / `<br>` 与引用锚点，引用序号被限制在 `1..headlineCount`。经核实 `decodeEntities()`（第 1080 行）仅在第 278 行配合 `textContent` 赋值使用（`el()` 第 1138 行走 `textContent`），**不会**反转 `formatBrief` 的转义。
- `src/components/TradePolicyPanel.ts:284` `renderSourceUrl` — 用 `new URL()` 校验协议后再 `escapeHtml`。
- `src/components/CountryIntelModal.ts:264` — `sanitizeUrl(market.url || '#') || '#'`。
- `src/utils/urlState.ts:66` `parseMapUrlState` — `view`/`timeRange` 走枚举白名单，`zoom`/`lat`/`lon` 走 `Number.parseFloat` + `clamp`，`country` 走 `/^[A-Z]{2}$/i`，`layers` 按 `LAYER_KEYS` 白名单重建。前端 URL 参数解析是全项目校验最严谨的一处。
- `src/services/meta-tags.ts:130-137` `parseStoryParams` — `countryCode` 与 `type` 均有白名单校验。
- `api/cache-purge.js` 的 `timingSafeEqual` Bearer 校验实现本身稳妥。
- 已确认正确使用 `sanitizeUrl` 的组件：`InsightsPanel.ts:785/797`、`RegulationPanel.ts:220/248`、`NewsPanel.ts:383/616`、`HeroSpotlightPanel.ts:56`、`GoodThingsDigestPanel.ts:55`、`BreakthroughsTickerPanel.ts:56`、`PositiveNewsFeedPanel.ts:159`、`GeoHubsPanel.ts:124`、`TechHubsPanel.ts:128`、`PredictionPanel.ts:36`、`CountryBriefPage.ts:552-554/598/615`。
- `src/utils/dom-utils.ts:53` `rawHtml()` 无消毒，但唯一调用点 `CIIPanel.ts:74` 传入的是静态 SVG 常量，当前不可被外部影响（仍建议加注释警示）。

## 低危：未转义但数据源为本地派生的插值点（批量清理项）

以下 `${...}` 插值未经 `escapeHtml`，经抽查其数据均来自本地计算、枚举或数值字段，当前不可利用；但它们绕过了项目的转义约定，建议在一次集中提交里统一补齐，以免后续数据源变更时静默变成注入点：

`MapPopup.ts:1137/1145/1168/2728/2750`（`changePct`、`windowHours`、`fatalities`、`category`、`magnitude`）、`UcdpEventsPanel.ts:82-85`（`latitude`、`longitude`、`date_start`、`deaths_best`、`deaths_low`、`deaths_high` —— 注意这些是远端 UCDP API 字段，优先级最高）、`ClimateAnomalyPanel.ts:50-54`（`lat`、`lon`、`severity` 进入 class 属性与 i18n 键）、`SatelliteFiresPanel.ts:50-51`、`UnifiedSettings.ts:371/380/449/451`、`HeroSpotlightPanel.ts:48`、`WorldClockPanel.ts:476/481/593`、`DisplacementPanel.ts:66-68`、`ETFFlowsPanel.ts:143`、`GivingPanel.ts:47`、`TradePolicyPanel.ts:197`、`GeoHubsPanel.ts:114-118`、`settings-main.ts:797`、`event-handlers.ts:421/424`、`SearchModal.ts:376+`。

其中 **`UcdpEventsPanel.ts:82-85` 与 `ClimateAnomalyPanel.ts:50-54` 应优先处理**：二者的插值直接来自远端 API 响应（UCDP 事件、气候异常），只是恰好落在 `data-*` 与 class 属性上且当前上游返回数值类型，一旦上游返回字符串即成为属性逃逸点。
