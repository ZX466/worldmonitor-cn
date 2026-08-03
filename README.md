# World Monitor - Global Situational Awareness Platform

<div align="center">

![World Monitor Logo](public/favico/worldmonitor-icon-1024.png)

**AI-driven real-time global intelligence dashboard | Aggregating news, markets, military tracking, infrastructure monitoring, and geopolitical data**

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](LICENSE)
[![Node.js Version](https://img.shields.io/badge/Node.js-18%2B-brightgreen)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6.0-purple)](https://vitejs.dev/)

**[English](README.md)** |
**[简体中文](README.zh.md)** |
**[Quick Start](#quick-start)** |
**[Contributing](CONTRIBUTING.md)**

</div>

---

## Project Overview

World Monitor is a powerful AI-driven global situational awareness platform that provides users with a real-time, comprehensive view of global intelligence.

### Core Capabilities

- **🧠 AI Intelligence Synthesis** - Uses LLMs to intelligently analyze and aggregate multi-source intelligence
- **📰 Real-time News Aggregation** - Gathers mainstream global media and specialized information
- **📈 Market Data Tracking** - Real-time stocks, cryptocurrency, and commodity quotes
- **✈️ Military Activity Monitoring** - Military aircraft trajectories, fleet deployment dynamics
- **🚢 Vessel AIS Tracking** - Global shipping real-time position monitoring
- **🌍 Seismic & Weather Alerts** - Real-time natural disaster monitoring
- **📢 Social Event Tracking** - Real-time reporting of protests and incidents
- **⚡ Infrastructure Monitoring** - Power outages, network failures, submarine cable status
- **🏗️ Supply Chain Analysis** - Critical materials, trade routes, chokepoints monitoring

---

## Features

### 🎨 Version Variants

| Variant | Description | Command |
|---------|-------------|---------|
| **Full** | Aggregates global intelligence, suited for analysts and policymakers | `npm run dev` |
| **Tech** | Tech company dynamics, AI progress, startup funding | `npm run dev:tech` |
| **Finance** | Financial market data, macroeconomics, trade flows | `npm run dev:finance` |
| **Happy** | Positive news, environmental progress, tech breakthroughs | `npm run dev:happy` |

### 🗺️ Smart Map System

- **Multi-map source support**: OpenStreetMap, GeoQ, Tianditu (optimized for China)
- **Theme switching**: Auto dark/light mode switching
- **3D view**: Supports pitch and rotation interaction
- **Layer management**: Conflict events, military bases, economic data, weather info overlays

### 📊 Intelligence Panels

| Panel | Description |
|-------|-------------|
| Live News | Multilingual news aggregation, smart categorization |
| Military | Military aircraft trajectories, fleet positions, troop movements |
| Economic Indicators | GDP, inflation, interest rates, stock indices |
| Climate Anomalies | Temperature anomalies, extreme weather, seismic activity |
| Infrastructure | Power outages, network failures, cable status |
| Prediction Markets | Polymarket sentiment |
| Trade Tracking | Tariff policies, trade barriers, goods flows |

### 🔌 Open API

The project provides a complete REST API for secondary development and data integration:

```bash
# Get conflict events
GET /api/conflict/v1/events

# Get market data
GET /api/market/v1/quotes

# Get earthquake info
GET /api/seismology/v1/earthquakes

# RSS news proxy
GET /api/rss-proxy?url=<encoded_rss_url>
```

See [api/README.md](api/README.md) for detailed API documentation.

---

## Quick Start

### Requirements

| Requirement | Minimum | Recommended |
|-------------|---------|-------------|
| Node.js | 18.x | 20.x LTS |
| npm | 9.x | 10.x |
| OS | Windows 10 / macOS 12 / Ubuntu 20.04 | - |
| Memory | 4GB | 8GB+ |
| Network | Normal internet connection | - |

### Installation

**1. Clone the repository**

```bash
git clone https://github.com/ZX466/worldmonitor-cn.git
cd world-monitor
```

**2. Install dependencies**

```bash
# Configure China mirror (resolves sharp install issues)
npm config set sharp_binary_host "https://npmmirror.com/mirrors/sharp"
npm config set sharp_libvips_binary_host "https://npmmirror.com/mirrors/sharp-libvips"

# Install project dependencies
npm install
```

**3. Configure environment variables**

```bash
# Copy the environment variable template
cp .env.example .env.local
```

Edit `.env.local` and configure the required environment variables:

```bash
# Map service config (required - Tianditu for China users)
VITE_MAP_PROVIDER=tianditu
VITE_TIANDITU_KEY=your_tianditu_api_key

# Project variant
VITE_VARIANT=full

# China users: enable localized data sources
VITE_USE_CHINA_LIVE=true
VITE_USE_CHINA_FEEDS=true
```

> **China users note**: You must set `VITE_USE_CHINA_FEEDS=true` and `VITE_USE_CHINA_LIVE=true`, otherwise news sources and live streams will use Google News / YouTube which are inaccessible in China.

**4. Start the dev server**

```bash
npm run dev
```

**5. Open the app**

Open your browser at: **http://localhost:3000**

### Docker Deployment (Optional)

```bash
# Build the image
docker build -t worldmonitor .

# Run the container
docker run -p 3000:3000 --env-file .env.local worldmonitor
```

---

## Usage Guide

### Map Operations

| Operation | Mouse/Keyboard | Description |
|-----------|----------------|-------------|
| Pan | Drag / Arrow keys | Move the map view |
| Zoom | Scroll / +/- keys | Adjust zoom level |
| Rotate | Right-drag / Shift+drag | 3D view rotation |
| Pitch | Ctrl+drag | Adjust tilt angle |
| Reset | Double-click / Home key | Return to initial position |

### Panel Management

- **Expand/Collapse**: Click the panel title bar
- **Resize**: Drag the panel edge
- **Move**: Drag the panel title bar
- **Fullscreen**: Double-click the title bar

### Theme Switching

Click the theme icon in the top right or press `T` to toggle dark/light mode.

### Keyboard Shortcuts

| Shortcut | Function |
|----------|----------|
| `T` | Toggle theme |
| `F` | Fullscreen mode |
| `S` | Open search |
| `Esc` | Close popup / cancel |
| `?` | Show shortcut help |

---

## Configuration

### Environment Variables

#### Required

| Variable | Description | Example |
|----------|-------------|---------|
| `VITE_MAP_PROVIDER` | Map service provider | `tianditu` / `osm` / `geoq` |
| `VITE_TIANDITU_KEY` | Tianditu API key | `your_tianditu_key_here` |
| `VITE_VARIANT` | Project variant | `full` / `tech` / `finance` / `happy` |

#### Optional

| Variable | Description | Apply at |
|----------|-------------|----------|
| `GROQ_API_KEY` | AI summary generation | https://console.groq.com |
| `OPENROUTER_API_KEY` | AI model (fallback) | https://openrouter.ai |
| `UPSTASH_REDIS_*` | Cross-user caching | https://upstash.com |
| `FINNHUB_API_KEY` | Stock quotes | https://finnhub.io |
| `EIA_API_KEY` | Energy data | https://www.eia.gov/opendata |
| `FRED_API_KEY` | Macroeconomic data | https://fred.stlouisfed.org |
| `ACLED_ACCESS_TOKEN` | Conflict event data | https://acleddata.com |
| `NASA_FIRMS_API_KEY` | Fire monitoring | https://firms.modaps.eosdis.nasa.gov |

### Tianditu Configuration

Tianditu is the recommended map service for China users; an API key is required:

**1. Apply for a key**

Visit the [Tianditu Developer Platform](https://www.tianditu.gov.cn/), register an account, and create an application to get a key.

**2. Configure the key**

In `.env.local`:

```bash
VITE_MAP_PROVIDER=tianditu
VITE_TIANDITU_KEY=your_api_key
```

**3. Map styles**

The project ships with built-in Tianditu dark/light style configs:

- `public/map-styles/tianditu-dark.json`
- `public/map-styles/tianditu-light.json`

### Proxy Configuration

The project supports proxies for CORS and access restrictions:

```bash
# RSS news proxy (configured in vite.config.ts)
/api/rss-proxy?url=<encoded_url>

# Map tile proxy
/api/china-map-proxy?provider=tianditu&z={z}&x={x}&y={y}
```

---

## Project Structure

```
worldmonitor/
├── src/                          # Frontend source
│   ├── app/                      # Main app entry
│   ├── components/               # UI components
│   │   ├── DeckGLMap.ts         # Map component
│   │   ├── LiveNewsPanel.ts     # News panel
│   │   ├── MarketPanel.ts       # Market panel
│   │   └── ...
│   ├── config/                  # Configuration
│   │   ├── feeds.china.ts       # China news sources
│   │   ├── live-china.ts        # China live sources
│   │   ├── variant.ts           # Variant config
│   │   └── variants/            # Per-variant configs
│   ├── services/                # Business logic services
│   ├── locales/                 # i18n translations
│   │   ├── zh.json              # Chinese
│   │   └── en.json              # English
│   ├── styles/                  # Global styles
│   ├── types/                   # TypeScript types (split by domain)
│   └── utils/                   # Utilities
├── server/                      # Backend business logic
│   └── worldmonitor/            # API handlers
│       ├── conflict/            # Conflict events
│       ├── market/              # Market data
│       ├── seismology/          # Seismic data
│       └── ...
├── api/                         # Vercel Serverless functions
├── public/
│   ├── map-styles/             # Map style files
│   └── data/                   # Static data
├── prototype/                  # Ink-wash UI design prototype (4 screens + theme extract)
├── tests/                      # Tests
├── vite.config.ts              # Vite config
├── package.json                # Dependencies
└── tsconfig.json               # TypeScript config
```

---

## Development

### Code Standards

```bash
# Lint
npm run lint

# Auto-fix
npm run lint:fix

# Format
npm run format

# Type check
npm run typecheck
```

### Testing

```bash
# All tests
npm run test

# Unit tests
npm run test:unit

# Integration tests
npm run test:integration

# E2E tests
npm run test:e2e

# Visual regression
npm run test:e2e:visual
```

### Build

```bash
# Dev build
npm run build

# Production (full)
npm run build:full

# Production (tech)
npm run build:tech

# Production (finance)
npm run build:finance

# Production (happy)
npm run build:happy
```

---

## China Localization

The project is deeply optimized for China users:

### ✅ Completed

| Optimization | Description |
|--------------|-------------|
| Full UI Chinese localization | App name "天下观" |
| Font optimization | Google Fonts replaced with `fonts.font.im` mirror |
| Network adaptation | Blocked services replaced with accessible alternatives |
| China news sources | Set `VITE_USE_CHINA_FEEDS=true` to switch to domestic RSS |
| China live sources | Set `VITE_USE_CHINA_LIVE=true` to switch to CCTV etc. |
| China-friendly theme | Ink-wash aesthetic with ink-breathe & panel-rise animations |
| Tianditu support | Map service accessible in China |
| Security hardening | XSS protection, API key protection, .env ignored |

### 📰 China News Sources

The project integrates rich domestic news sources:

| Category | Sources |
|----------|---------|
| State agencies | Xinhua, People's Daily, CCTV, China News |
| Mainstream | The Paper, Guancha, Phoenix |
| Finance | Caixin, Yicai, Economic Observer |
| Tech | 36Kr, Huxiu, TMTPost, Synced |

See [src/config/feeds.china.ts](src/config/feeds.china.ts) for details.

---

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md).

### Commit Conventions

Follow Conventional Commits:

```
<type>(<scope>): <subject>

feat(api): add new market data endpoint
fix(map): resolve tile loading timeout
docs(readme): update installation guide
```

### Commit Types

| Type | Description |
|------|-------------|
| `feat` | New feature |
| `fix` | Bug fix |
| `docs` | Documentation |
| `style` | Formatting (no functional change) |
| `refactor` | Refactor |
| `perf` | Performance |
| `test` | Tests |
| `chore` | Build, deps, etc. |

---

## FAQ

### Q: The map doesn't display?

**A:** Check:
1. `VITE_TIANDITU_KEY` is configured correctly
2. Open browser console (F12) for errors
3. Network requests aren't blocked
4. Try refreshing or clearing cache

### Q: How to get a Tianditu API key?

**A:**
1. Visit https://www.tianditu.gov.cn/
2. Register/login as a developer
3. Create an application, get the key
4. Add the key to `VITE_TIANDITU_KEY` in `.env.local`

### Q: RSS source fails to load?

**A:**
1. Check the RSS URL is valid
2. Confirm the domain is whitelisted (see `RSS_PROXY_ALLOWED_DOMAINS` in `vite.config.ts`)
3. Check console error logs

### Q: Compile error "Cannot find module"?

**A:**
```bash
# Clear cache and reinstall
rm -rf node_modules package-lock.json
npm install
```

### Q: How to switch variants?

**A:**
```bash
# Full
npm run dev

# Tech
npm run dev:tech

# Finance
npm run dev:finance

# Happy
npm run dev:happy
```

### Q: Is mobile supported?

**A:**
The project supports responsive layout and is accessible on mobile. For the best experience, desktop is recommended.

---

## Changelog

### v2.5.24 (current)

**Security fixes**
- ✅ Fixed XSS in `html` tag function (escape interpolation by default)
- ✅ Removed leaked Tianditu API key
- ✅ `.gitignore` ignores `.env.local` and other sensitive files
- ✅ ESLint consolidated into single flat config

**China network adaptation**
- ✅ Added `feeds.china.ts` - set `VITE_USE_CHINA_FEEDS=true` for domestic RSS
- ✅ Added `live-china.ts` - set `VITE_USE_CHINA_LIVE=true` for CCTV etc.
- ✅ Google Fonts replaced with `fonts.font.im` mirror
- ✅ Removed blocked Twitter/Facebook/X.com links

**Code quality**
- ✅ Fixed `throttle` (added trailing call)
- ✅ Split `types/index.ts` into 16 domain modules
- ✅ YouTube live detection reliability (retry, SWR cache, error hints)

**Design & theme**
- ✅ Added `prototype/` - ink-wash UI design reference (4 screens + `ink-theme.css` extract)
- ✅ Applied ink-breathe (map) + panel-rise (panel) animations to `chinese-theme.css`
- ✅ Respects `prefers-reduced-motion`

[Full changelog](CHANGELOG.md)

---

## License

This project is licensed under [AGPL-3.0-only](LICENSE).

---

## Getting Help

- 📖 See the documentation above
- 💬 [GitHub Issues](https://github.com/ZX466/worldmonitor-cn/issues)
- 📧 Contact the maintainers

---

<div align="center">

**World Monitor** - Making the world more transparent

*Built with ❤️ by the World Monitor Team*

</div>
