# 天下观 - 全球态势感知平台

<div align="center">

![World Monitor Logo](public/favico/worldmonitor-icon-1024.png)

**AI 驱动的实时全球情报仪表盘 | 汇集新闻、市场、军事追踪、基础设施监控和地缘政治数据**

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](LICENSE)
[![Node.js Version](https://img.shields.io/badge/Node.js-18%2B-brightgreen)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6.0-purple)](https://vitejs.dev/)

**[English](README.md)** |
**[简体中文](README.zh.md)** |
**[快速开始](#快速开始)** |
**[文档目录](#目录)** |
**[贡献指南](CONTRIBUTING.md)**

</div>

---

## 项目简介

天下观（原 World Monitor）是一个功能强大的 AI 驱动全球态势感知平台，旨在为用户提供实时、全面的全球情报视图。

### 核心能力

- **🧠 AI 情报合成** - 利用大语言模型智能分析和聚合多源情报
- **📰 实时新闻聚合** - 汇聚全球主流媒体与专业资讯
- **📈 市场数据追踪** - 股票、加密货币、大宗商品实时行情
- **✈️ 军事活动监控** - 军用飞行器轨迹、舰队部署动态
- **🚢 船舶 AIS 追踪** - 全球航运实时位置监控
- **🌍 地震与气象警报** - 实时自然灾害监测
- **📢 社会事件追踪** - 抗议活动、突发事件实时播报
- **⚡ 基础设施监控** - 电力中断、网络故障、海底光缆状态
- **🏗️ 供应链分析** - 关键物资、贸易通道、咽喉要道监控

---

## 功能特性

### 🎨 版本变体

| 版本 | 说明 | 命令 |
|------|------|------|
| **完整版** | 聚合全球情报，适合分析师和政策制定者 | `npm run dev` |
| **科技版** | 科技公司动态、AI 进展、创业投资 | `npm run dev:tech` |
| **金融版** | 金融市场数据、宏观经济、贸易流向 | `npm run dev:finance` |
| **快乐版** | 正面新闻、环保进展、科技突破 | `npm run dev:happy` |

### 🗺️ 智能地图系统

- **多地图源支持**：OpenStreetMap、GeoQ、天地图（国内优化）
- **主题切换**：深色/浅色模式自动切换
- **3D 视角**：支持俯仰、旋转交互
- **图层管理**：冲突事件、军事基地、经济数据、气象信息等多图层叠加

### 📊 情报面板

| 面板 | 功能描述 |
|------|----------|
| 实时新闻 | 多语言新闻聚合，智能分类 |
| 军事动态 | 军机飞行轨迹、舰队位置、部队调动 |
| 经济指标 | GDP、通胀、利率、股市指数 |
| 气候异常 | 温度异常、极端天气、地震活动 |
| 基础设施 | 电力中断、网络故障、光缆状态 |
| 预测市场 | Polymarket 预测市场情绪 |
| 贸易追踪 | 关税政策、贸易壁垒、货物流向 |

### 🔌 开放 API

项目提供完整的 REST API 接口，支持二次开发和数据集成：

```bash
# 获取冲突事件
GET /api/conflict/v1/events

# 获取市场数据
GET /api/market/v1/quotes

# 获取地震信息
GET /api/seismology/v1/earthquakes

# RSS 新闻代理
GET /api/rss-proxy?url=<encoded_rss_url>
```

详细 API 文档请参考 [api/README.md](api/README.md)。

---

## 快速开始

### 环境要求

| 要求 | 最低版本 | 推荐版本 |
|------|----------|----------|
| Node.js | 18.x | 20.x LTS |
| npm | 9.x | 10.x |
| 操作系统 | Windows 10 / macOS 12 / Ubuntu 20.04 | - |
| 内存 | 4GB | 8GB+ |
| 网络 | 正常互联网连接 | - |

### 安装步骤

**1. 克隆项目**

```bash
git clone https://github.com/ZX466/worldmonitor-cn.git
cd world-monitor
```

**2. 安装依赖**

```bash
# 配置国内镜像（解决 sharp 安装问题）
npm config set sharp_binary_host "https://npmmirror.com/mirrors/sharp"
npm config set sharp_libvips_binary_host "https://npmmirror.com/mirrors/sharp-libvips"

# 安装项目依赖
npm install
```

**3. 配置环境变量**

```bash
# 复制环境变量模板
cp .env.example .env.local
```

编辑 `.env.local` 文件，配置必要的环境变量：

```bash
# 地图服务配置（必填 - 国内用户使用天地图）
VITE_MAP_PROVIDER=tianditu
VITE_TIANDITU_KEY=your_tianditu_api_key

# 项目版本
VITE_VARIANT=full

# 国内用户必填：启用中国本土化数据源
VITE_USE_CHINA_LIVE=true
VITE_USE_CHINA_FEEDS=true
```

> **国内用户注意**：必须设置 `VITE_USE_CHINA_FEEDS=true` 和 `VITE_USE_CHINA_LIVE=true`，否则新闻源和直播将使用 Google News / YouTube 等国内无法访问的服务。

**4. 启动开发服务器**

```bash
npm run dev
```

**5. 访问应用**

打开浏览器访问：**http://localhost:3000**

### Docker 部署（可选）

```bash
# 构建镜像
docker build -t worldmonitor .

# 运行容器
docker run -p 3000:3000 --env-file .env.local worldmonitor
```

---

## 使用指南

### 地图操作

| 操作 | 鼠标/键盘 | 说明 |
|------|-----------|------|
| 平移 | 拖拽 / 方向键 | 移动地图视野 |
| 缩放 | 滚轮 / +/- 键 | 调整缩放级别 |
| 旋转 | 右键拖拽 / Shift+拖拽 | 3D 视角旋转 |
| 俯仰 | Ctrl+拖拽 | 调整仰角 |
| 复位 | 双击 / Home 键 | 回到初始位置 |

### 面板管理

- **展开/收起**：点击面板标题栏
- **调整大小**：拖拽面板边缘
- **移动位置**：拖拽面板标题栏
- **全屏模式**：双击标题栏进入全屏

### 主题切换

点击右上角主题图标或使用快捷键 `T` 切换深色/浅色模式。

### 快捷键

| 快捷键 | 功能 |
|--------|------|
| `T` | 切换主题 |
| `F` | 全屏模式 |
| `S` | 打开搜索 |
| `Esc` | 关闭弹窗/取消操作 |
| `?` | 显示快捷键帮助 |

---

## 配置说明

### 环境变量

#### 必需配置

| 变量名 | 说明 | 示例 |
|--------|------|------|
| `VITE_MAP_PROVIDER` | 地图服务提供商 | `tianditu` / `osm` / `geoq` |
| `VITE_TIANDITU_KEY` | 天地图 API Key | `your_tianditu_key_here` |
| `VITE_VARIANT` | 项目版本 | `full` / `tech` / `finance` / `happy` |

#### 可选配置

| 变量名 | 说明 | 申请地址 |
|--------|------|----------|
| `GROQ_API_KEY` | AI 摘要生成 | https://console.groq.com |
| `OPENROUTER_API_KEY` | AI 模型（备用） | https://openrouter.ai |
| `UPSTASH_REDIS_*` | 跨用户缓存 | https://upstash.com |
| `FINNHUB_API_KEY` | 股票行情 | https://finnhub.io |
| `EIA_API_KEY` | 能源数据 | https://www.eia.gov/opendata |
| `FRED_API_KEY` | 宏观经济数据 | https://fred.stlouisfed.org |
| `ACLED_ACCESS_TOKEN` | 冲突事件数据 | https://acleddata.com |
| `NASA_FIRMS_API_KEY` | 火灾监测 | https://firms.modaps.eosdis.nasa.gov |

### 天地图配置

天地图是国内推荐的地图服务，需申请 API Key：

**1. 申请 Key**

访问 [天地图开发者平台](https://www.tianditu.gov.cn/)，注册账号并创建应用获取 Key。

**2. 配置 Key**

在 `.env.local` 中设置：

```bash
VITE_MAP_PROVIDER=tianditu
VITE_TIANDITU_KEY=您的API密钥
```

**3. 地图样式**

项目已内置天地图的深色/浅色样式配置文件：

- `public/map-styles/tianditu-dark.json`
- `public/map-styles/tianditu-light.json`

### 代理配置

项目支持通过代理解决跨域和访问限制问题：

```bash
# RSS 新闻代理（在 vite.config.ts 中配置）
/api/rss-proxy?url=<encoded_url>

# 地图瓦片代理
/api/china-map-proxy?provider=tianditu&z={z}&x={x}&y={y}
```

---

## 项目结构

```
worldmonitor/
├── src/                          # 前端源代码
│   ├── app/                      # 主应用入口
│   ├── components/               # React 组件
│   │   ├── DeckGLMap.ts         # 地图组件
│   │   ├── LiveNewsPanel.ts     # 新闻面板
│   │   ├── MarketPanel.ts       # 市场面板
│   │   └── ...                  # 其他面板组件
│   ├── config/                  # 配置文件
│   │   ├── feeds.china.ts       # 中国新闻源
│   │   ├── live-china.ts        # 中国直播源
│   │   ├── variant.ts           # 版本配置
│   │   └── variants/            # 各版本配置
│   ├── services/                # 业务逻辑服务
│   ├── locales/                 # 国际化翻译
│   │   ├── zh.json              # 中文翻译
│   │   └── en.json              # 英文翻译
│   ├── styles/                  # 全局样式
│   ├── types/                   # TypeScript 类型（按领域拆分）
│   │   ├── index.ts            # Barrel 导出
│   │   ├── news.ts             # 新闻/Feed 类型
│   │   ├── military.ts         # 军事类型
│   │   ├── infrastructure.ts   # 基础设施类型
│   │   └── ...                 # 共 16 个领域模块
│   └── utils/                   # 工具函数
├── server/                      # 后端业务逻辑
│   └── worldmonitor/            # API 处理器
│       ├── conflict/            # 冲突事件
│       ├── market/              # 市场数据
│       ├── seismology/          # 地震数据
│       └── ...
├── api/                         # Vercel Serverless 函数
├── public/
│   ├── map-styles/             # 地图样式文件
│   └── data/                   # 静态数据文件
├── prototype/                  # 水墨风 UI 设计原型（4 屏 + 主题提炼）
├── tests/                      # 测试文件
├── vite.config.ts              # Vite 配置
├── package.json                # 项目依赖
└── tsconfig.json               # TypeScript 配置
```

---

## 开发指南

### 代码规范

```bash
# 代码检查
npm run lint

# 自动修复
npm run lint:fix

# 格式化代码
npm run format

# 类型检查
npm run typecheck
```

### 测试

```bash
# 运行所有测试
npm run test

# 单元测试
npm run test:unit

# 集成测试
npm run test:integration

# E2E 测试
npm run test:e2e

# 视觉回归测试
npm run test:e2e:visual
```

### 构建

```bash
# 开发构建
npm run build

# 生产构建（完整版）
npm run build:full

# 生产构建（科技版）
npm run build:tech

# 生产构建（金融版）
npm run build:finance

# 生产构建（快乐版）
npm run build:happy
```

---

## 中国本土化

项目针对中国用户进行了深度优化：

### ✅ 已完成

| 优化项 | 说明 |
|--------|------|
| 全界面中文本地化 | App 名称改为"天下观" |
| 字体资源优化 | Google Fonts 替换为国内镜像 `fonts.font.im` |
| 网络环境适配 | 所有被墙服务已替换为国内可访问替代 |
| 国内新闻源 | 设置 `VITE_USE_CHINA_FEEDS=true` 自动切换国内 RSS 源 |
| 国内直播源 | 设置 `VITE_USE_CHINA_LIVE=true` 自动切换 CCTV 等国内直播 |
| 中国风主题 | 水墨呼吸感（地图 ink-breathe + 面板浮现动效） |
| 天地图支持 | 国内可访问的地图服务 |
| 安全加固 | XSS 防护、API Key 保护、.env 文件忽略 |

### 📰 国内新闻源

项目集成了丰富的国内新闻源：

| 类别 | 来源 |
|------|------|
| 国家级通讯社 | 新华社、人民日报、央视新闻、中新社 |
| 主流媒体 | 澎湃新闻、观察者网、凤凰新闻 |
| 财经媒体 | 财新网、第一财经、经济观察报 |
| 科技媒体 | 36氪、虎嗅、钛媒体、机器之心 |

详细配置请参考 [src/config/feeds.china.ts](src/config/feeds.china.ts)。

---

## 贡献指南

欢迎贡献代码！请阅读 [CONTRIBUTING.md](CONTRIBUTING.md) 了解详情。

### 提交规范

遵循 Conventional Commits 规范：

```
<type>(<scope>): <subject>

feat(api): add new market data endpoint
fix(map): resolve tile loading timeout
docs(readme): update installation guide
```

### 提交类型

| 类型 | 说明 |
|------|------|
| `feat` | 新功能 |
| `fix` | Bug 修复 |
| `docs` | 文档更新 |
| `style` | 代码格式（不影响功能） |
| `refactor` | 重构 |
| `perf` | 性能优化 |
| `test` | 测试相关 |
| `chore` | 构建、依赖等 |

---

## 常见问题

### Q: 地图不显示怎么办？

**A:** 检查以下内容：

1. 确认 `VITE_TIANDITU_KEY` 配置正确
2. 打开浏览器控制台 (F12) 查看错误信息
3. 检查网络请求是否被拦截
4. 尝试刷新页面或清除缓存

### Q: 如何申请天地图 API Key？

**A:** 
1. 访问 https://www.tianditu.gov.cn/
2. 注册/登录开发者账号
3. 创建应用，获取 Key
4. 将 Key 填入 `.env.local` 的 `VITE_TIANDITU_KEY`

### Q: RSS 源加载失败？

**A:**
1. 检查 RSS URL 是否有效
2. 确认域名在白名单中（见 `vite.config.ts` 的 `RSS_PROXY_ALLOWED_DOMAINS`）
3. 查看控制台错误日志

### Q: 编译报错 "Cannot find module"？

**A:**
```bash
# 清除缓存并重新安装
rm -rf node_modules package-lock.json
npm install
```

### Q: 如何切换版本？

**A:**
```bash
# 完整版
npm run dev

# 科技版
npm run dev:tech

# 金融版
npm run dev:finance

# 快乐版
npm run dev:happy
```

### Q: 支持移动端吗？

**A:**
项目支持响应式布局，可在移动设备上访问。但最佳体验仍建议使用桌面端。

---

## 更新日志

### v2.5.24 (当前版本)

**安全修复**
- ✅ 修复 `html` 标签函数 XSS 漏洞（默认转义插值）
- ✅ 清除泄露的天地图 API Key
- ✅ `.gitignore` 忽略 `.env.local` 等敏感文件
- ✅ ESLint 合并为单一 flat config

**中国网络适配**
- ✅ 接入 `feeds.china.ts` — 设置 `VITE_USE_CHINA_FEEDS=true` 自动使用国内 RSS 源
- ✅ 接入 `live-china.ts` — 设置 `VITE_USE_CHINA_LIVE=true` 自动使用 CCTV 等国内直播
- ✅ Google Fonts 替换为国内镜像 `fonts.font.im`
- ✅ 移除 Twitter/Facebook/X.com 等被墙链接

**代码质量**
- ✅ `throttle` 函数修复（添加尾部执行）
- ✅ `types/index.ts` 拆分为 16 个领域模块
- ✅ YouTube 直播检测可靠性改进（重试、SWR 缓存、错误提示）

**设计与主题**
- ✅ 入库 `prototype/` 水墨风设计原型（4 屏 + `ink-theme.css` 提炼）
- ✅ 应用 ink-breathe（地图）+ panel-rise（面板）动效到 `chinese-theme.css`
- ✅ 遵守 `prefers-reduced-motion` 偏好

[查看完整更新日志](CHANGELOG.md)

---

## 许可证

本项目采用 [AGPL-3.0-only](LICENSE) 许可证。

---

## 获取帮助

- 📖 查看 [文档目录](#目录)
- 💬 [GitHub Issues](https://github.com/ZX466/worldmonitor-cn/issues)
- 📧 联系维护者

---

<div align="center">

**天下观** - 让世界更透明

*Built with ❤️ by the World Monitor Team*

</div>
