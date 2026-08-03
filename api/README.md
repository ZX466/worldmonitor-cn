# API 文档

## 概述

`api/` 目录包含 Vercel Serverless 函数，按领域分类提供数据聚合、转换与代理服务。

## 目录结构

```
api/
├── _cors.js              # CORS 策略与跨域请求处理
├── _shared/              # 共享工具与常量
├── aviation/             # 航空数据（ACARS、航班追踪）
├── climate/              # 气候数据（温度、降水、极端天气）
├── conflict/             # 冲突数据（UCDP、武装冲突）
├── cyber/                # 网络威胁（CVE、漏洞、攻击）
├── displacement/         # 流离失所数据
├── economic/             # 经济指标（GDP、失业率、通胀）
├── giving/               # 慈善捐赠数据
├── infrastructure/       # 基础设施状态
├── intelligence/         # 情报与分析
├── maritime/             # 海事数据（AIS、船舶追踪）
├── market/               # 市场数据（股票、加密货币、期货）
├── military/             # 军事数据与部队部署
├── news/                 # 新闻聚合与 RSS 代理
├── positive-events/      # 正面事件
├── prediction/           # 预测与模型
├── research/             # 研究数据与论文
├── seismology/           # 地震数据
├── supply-chain/         # 供应链数据
├── trade/                # 贸易数据
├── unrest/               # 社会动荡数据
├── wildfire/             # 野火监测
└── youtube/              # YouTube 直播与嵌入
```

## 通用规范

### 请求验证

所有 API 端点应使用 `server/_shared/validate.ts` 中的工具进行输入验证：

```typescript
import { validateString, validateNumber, validateUrl, validateQueryParams } from '../../server/_shared/validate';

// 验证查询参数
const result = validateQueryParams(req.query, {
  q: { type: 'string', required: true, options: { minLength: 1, maxLength: 100 } },
  limit: { type: 'number', options: { min: 1, max: 100 } },
  format: { type: 'enum', options: ['json', 'csv', 'xml'] }
});

if (!result.isValid()) {
  return res.status(400).json({ errors: result.errors });
}
```

### CORS 处理

所有跨域请求通过 `_cors.js` 中间件处理。允许的源包括：
- Tauri 本地应用（`tauri://localhost`）
- 本地开发环境（`http://localhost:*`）
- 生产域名（通过环境变量配置）

### 缓存策略

API 响应应设置适当的 `Cache-Control` 头：

```typescript
// 短期缓存（5 分钟）
res.setHeader('Cache-Control', 'public, max-age=300');

// 中期缓存（1 小时）
res.setHeader('Cache-Control', 'public, max-age=3600');

// 不缓存（实时数据）
res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
```

### 错误处理

统一错误响应格式：

```typescript
{
  "error": "Error message",
  "code": "ERROR_CODE",
  "status": 400
}
```

### 速率限制

使用 `@upstash/ratelimit` 进行速率限制：

```typescript
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(100, '1 h'),
});

const { success } = await ratelimit.limit(req.headers['x-forwarded-for'] || 'anonymous');
if (!success) {
  return res.status(429).json({ error: 'Rate limit exceeded' });
}
```

## 常见端点

### 新闻与 RSS

- `GET /api/news/rss-proxy?url=<url>` - RSS 源代理
- `GET /api/news/og-story?url=<url>` - 开放图谱元数据提取

### 市场数据

- `GET /api/market/polymarket?market=<id>` - Polymarket 预测市场
- `GET /api/market/crypto` - 加密货币价格

### 地理与地图

- `GET /api/map-tiles/proxy?url=<url>` - 地图瓦片代理
- `GET /api/map-tiles/china?...` - 中国地图数据

### 媒体

- `GET /api/youtube/embed?videoId=<id>` - YouTube 嵌入验证
- `GET /api/telegram-feed?channel=<id>` - Telegram 频道聚合

## 环境变量

API 依赖的关键环境变量（见 `.env.example`）：

- `GROQ_API_KEY` - Groq LLM API
- `OPENROUTER_API_KEY` - OpenRouter API
- `FINNHUB_API_KEY` - 金融数据
- `EIA_API_KEY` - 能源数据
- `FRED_API_KEY` - 经济数据
- `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` - Redis 缓存与速率限制
- `CLOUDFLARE_API_TOKEN` - Cloudflare 服务
- `NASA_FIRMS_API_KEY` - 野火监测

## 测试

运行 API 测试：

```bash
npm run test:sidecar
```

或单独运行特定测试：

```bash
node --test api/_cors.test.mjs
node --test api/youtube/embed.test.mjs
node --test api/cyber-threats.test.mjs
```

## 最佳实践

1. **输入验证**：始终验证查询参数、请求体、URL
2. **错误处理**：返回明确的错误代码与消息
3. **缓存**：为静态或低频变化的数据设置缓存
4. **速率限制**：保护 API 免受滥用
5. **日志**：使用 Sentry 记录错误与性能指标
6. **安全**：不在响应中暴露敏感信息或 API 密钥
