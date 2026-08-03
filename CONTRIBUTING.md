# 贡献指南

感谢你对天下观（World Monitor）的贡献！本指南将帮助你快速上手开发。

## 快速开始

### 环境要求

- Node.js 18+
- npm 9+
- Git

### 本地开发

```bash
# 克隆仓库
git clone https://github.com/your-org/world-monitor.git
cd world-monitor/worldmonitor

# 安装依赖
npm install

# 复制环境配置
cp .env.example .env.local

# 启动开发服务器
npm run dev
```

访问 `http://localhost:5173` 查看应用。

## 开发工作流

### 代码风格

项目使用 ESLint 9 + Prettier 3 进行代码规范化：

```bash
# 检查代码风格
npm run lint

# 自动修复风格问题
npm run lint:fix

# 格式化代码
npm run format

# 检查格式
npm run format:check
```

### TypeScript

项目使用 TypeScript 5.7，目标 ES2020：

```bash
# 类型检查
npx tsc --noEmit
```

### 测试

项目包含多种测试类型：

```bash
# 运行所有测试（vitest + node --test）
npm run test

# 监视模式
npm run test:watch

# 覆盖率报告
npm run test:coverage

# 集成测试（数据处理 + API sidecar）
npm run test:integration

# E2E 测试
npm run test:e2e
```

#### 测试框架

- **Vitest**：前端单元测试（`tests/unit/**/*.test.ts`）
- **Node --test**：API 与后端测试（`api/**/*.test.mjs`、`server/**/*.test.mts`）
- **Playwright**：E2E 测试（`tests/e2e/**/*.spec.ts`）

### 构建

```bash
# 生产构建
npm run build

# 预览构建结果
npm run preview

# 按变体构建
VITE_VARIANT=tech npm run build
VITE_VARIANT=finance npm run build
VITE_VARIANT=happy npm run build
```

## 项目结构

```
worldmonitor/
├── src/                  # 前端源码
│   ├── app/             # 主应用入口
│   ├── components/      # UI 组件
│   ├── config/          # 配置常量
│   ├── data/            # 数据处理
│   ├── locales/         # 国际化翻译
│   ├── services/        # 业务逻辑
│   ├── styles/          # 全局样式
│   ├── types/           # TypeScript 类型定义
│   ├── utils/           # 工具函数
│   └── workers/         # Web Workers
├── api/                 # Vercel Serverless 函数
├── server/              # 后端业务逻辑
│   └── _shared/         # 共享工具（验证、常量等）
├── public/              # 静态资源
├── tests/               # 测试文件
├── vite.config.ts       # Vite 配置
├── tsconfig.json        # TypeScript 配置
├── package.json         # 项目元数据与脚本
└── middleware.ts        # Vercel 中间件
```

## 常见任务

### 添加新的 API 端点

1. 在 `api/` 中创建新文件或目录
2. 实现 Vercel Serverless 函数
3. 在 `server/` 中添加对应的业务逻辑
4. 使用 `server/_shared/validate.ts` 进行输入验证
5. 添加测试文件（`.test.mjs` 或 `.test.mts`）
6. 在 `api/README.md` 中文档化

示例：

```typescript
// api/example/index.ts
import { VercelRequest, VercelResponse } from '@vercel/node';
import { validateQueryParams } from '../../server/_shared/validate';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // 验证输入
  const result = validateQueryParams(req.query, {
    q: { type: 'string', required: true }
  });

  if (!result.isValid()) {
    return res.status(400).json({ errors: result.errors });
  }

  // 业务逻辑
  const data = await fetchData(req.query.q);

  // 设置缓存
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json(data);
}
```

### 添加新的前端功能

1. 在 `src/components/` 中创建组件
2. 在 `src/services/` 中添加数据获取逻辑
3. 在 `src/types/` 中定义类型
4. 在 `src/locales/` 中添加国际化文本
5. 添加单元测试（`tests/unit/**/*.test.ts`）
6. 添加 E2E 测试（`tests/e2e/**/*.spec.ts`）

### 国际化

项目使用 i18next 支持多语言：

```typescript
import { useTranslation } from 'i18next';

export function MyComponent() {
  const { t } = useTranslation();
  return <h1>{t('common.title')}</h1>;
}
```

在 `src/locales/` 中添加翻译文件。

## 提交规范

遵循 Conventional Commits 规范：

```
<type>(<scope>): <subject>

<body>

<footer>
```

类型：
- `feat`: 新功能
- `fix`: 修复 bug
- `docs`: 文档更新
- `style`: 代码风格（不影响功能）
- `refactor`: 代码重构
- `perf`: 性能优化
- `test`: 测试相关
- `chore`: 构建、依赖等

示例：

```
feat(api): add new market data endpoint

- Implement Polymarket integration
- Add input validation
- Add unit tests

Closes #123
```

## 安全性

### 输入验证

始终验证用户输入，使用 `server/_shared/validate.ts` 中的工具：

```typescript
import { validateString, validateUrl } from '../../server/_shared/validate';

const error = validateUrl(userInput, 'url');
if (error) {
  return res.status(400).json({ error });
}
```

### XSS 防护

- 使��� `src/utils/sanitize.ts` 中的 `escapeHtml()` 转义 HTML
- 使用 DOMPurify 清理用户生成的 HTML
- 避免使用 `innerHTML`，优先使用 DOM API

### 敏感信息

- 不要在代码中硬编码 API 密钥
- 使用环境变量（`.env.local`）
- 不要在 localStorage 中存储敏感信息

## 性能优化

### 代码分割

项目已配置自动代码分割，大型库（如 `@xenova/transformers`、`maplibre-gl`）单独打包。

### Web Workers

计算密集型任务应使用 Web Workers：

```typescript
// src/workers/analysis.worker.ts
self.onmessage = (event) => {
  const result = heavyComputation(event.data);
  self.postMessage(result);
};
```

### 缓存

- API 响应设置 `Cache-Control` 头
- 使用 Service Worker 进行离线缓存
- 浏览器缓存用于 ML 模型

## 调试

### 开发工具

```bash
# 启用详细日志
DEBUG=* npm run dev

# 使用 Node 调试器
node --inspect-brk node_modules/.bin/vitest run
```

### Sentry 错误追踪

生产环境自动上报错误到 Sentry。本地开发可在浏览器控制台查看。

## 发布流程

1. 创建功能分支：`git checkout -b feat/my-feature`
2. 提交更改：`git commit -m "feat: add my feature"`
3. 推送分支：`git push origin feat/my-feature`
4. 创建 Pull Request
5. 等待 CI 通过与代码审查
6. 合并到 `main` 分支

## 获取帮助

- 查看 [README.zh.md](./README.zh.md) 了解项目概况
- 查看 [api/README.md](./api/README.md) 了解 API 文档
- 查看 [TEST-GUIDE.md](./TEST-GUIDE.md) 了解测试指南
- 在 GitHub Issues 中提问

## 许可证

本项目采用 AGPL-3.0-only 许可证。详见 [LICENSE](./LICENSE)。
