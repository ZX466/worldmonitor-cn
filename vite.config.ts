import { defineConfig, type Plugin, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { resolve, dirname, extname, relative, isAbsolute } from 'path'
import { mkdir, readFile, writeFile } from 'fs/promises'
import { brotliCompress } from 'zlib'
import { promisify } from 'util'
import pkg from './package.json'
import { VARIANT_META } from './src/config/variant-meta'

// 环境变量配置
const isE2E = process.env.VITE_E2E === '1'
const isDesktopBuild = process.env.VITE_DESKTOP_RUNTIME === '1'
const isProduction = process.env.NODE_ENV === 'production'
const enableBrotli = process.env.ENABLE_BROTLI !== 'false'
const serverPort = parseInt(process.env.VITE_SERVER_PORT || '4921', 10)

// 加载环境变量并注入 process.env（服务端代码需要）
const env = loadEnv('', process.cwd(), '')
for (const [key, val] of Object.entries(env)) {
  if (!(key in process.env)) process.env[key] = val
}

// 代理支持：本地开发让 server 端 fetch 走代理（如 Clash http://127.0.0.1:7897）
// 仅当设置了 HTTPS_PROXY/HTTP_PROXY/ALL_PROXY 时启用；生产不设即不生效
// 自动探测代理端口：Clash 未开则直连，避免所有 fetch 走死端口
const proxyUrl = process.env.HTTPS_PROXY || process.env.HTTP_PROXY || process.env.ALL_PROXY
if (proxyUrl) {
  const probeProxy = async (url: string): Promise<boolean> => {
    const { createConnection } = await import('node:net')
    let u: URL
    try { u = new URL(url) } catch { return false }
    return new Promise((resolve) => {
      const sock = createConnection(
        { host: u.hostname, port: Number(u.port) || 80 },
        () => { sock.destroy(); resolve(true) },
      )
      sock.setTimeout(300)
      sock.on('timeout', () => { sock.destroy(); resolve(false) })
      sock.on('error', () => { sock.destroy(); resolve(false) })
    })
  }
  probeProxy(proxyUrl).then(async (reachable) => {
    if (!reachable) {
      console.warn(`[proxy] ${proxyUrl} 不可达（Clash 未开？），fetch 改为直连`)
      return
    }
    try {
      const { ProxyAgent, setGlobalDispatcher } = await import('undici')
      setGlobalDispatcher(new ProxyAgent(proxyUrl))
      console.log(`[proxy] Global fetch dispatcher -> ${proxyUrl}`)
    } catch {
      console.warn(`[proxy] HTTPS_PROXY=${proxyUrl} 但 undici 未安装，请运行 \`npm install undici\``)
    }
  })
}

const brotliCompressAsync = promisify(brotliCompress)
const BROTLI_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.css',
  '.html',
  '.svg',
  '.json',
  '.txt',
  '.xml',
  '.wasm',
])

// 优化后的Brotli预压缩插件：只在生产环境且启用时执行
function brotliPrecompressPlugin(): Plugin {
  return {
    name: 'brotli-precompress',
    apply: isProduction && enableBrotli ? 'build' : undefined, // 只在生产环境启用
    async writeBundle(outputOptions, bundle) {
      const outDir = outputOptions.dir
      if (!outDir) return

      await Promise.all(
        Object.keys(bundle).map(async (fileName) => {
          const extension = extname(fileName).toLowerCase()
          if (!BROTLI_EXTENSIONS.has(extension)) return

          const sourcePath = resolve(outDir, fileName)
          const compressedPath = `${sourcePath}.br`
          const sourceBuffer = await readFile(sourcePath)
          if (sourceBuffer.length < 1024) return // 小文件不压缩

          const compressedBuffer = await brotliCompressAsync(sourceBuffer)
          await mkdir(dirname(compressedPath), { recursive: true })
          await writeFile(compressedPath, compressedBuffer)
        }),
      )
    },
  }
}

const activeVariant = process.env.VITE_VARIANT || 'full'
const activeMeta = VARIANT_META[activeVariant] || VARIANT_META.full

function htmlVariantPlugin(): Plugin {
  return {
    name: 'html-variant',
    transformIndexHtml(html) {
      let result = html
        .replace(/<title>.*?<\/title>/, `<title>${activeMeta.title}</title>`)
        .replace(
          /<meta name="title" content=".*?" \/>/,
          `<meta name="title" content="${activeMeta.title}" />`,
        )
        .replace(
          /<meta name="description" content=".*?" \/>/,
          `<meta name="description" content="${activeMeta.description}" />`,
        )
        .replace(
          /<meta name="keywords" content=".*?" \/>/,
          `<meta name="keywords" content="${activeMeta.keywords}"`,
        )
        .replace(
          /<link rel="canonical" href=".*?" \/>/,
          `<link rel="canonical" href="${activeMeta.url}" />`,
        )
        .replace(
          /<meta name="application-name" content=".*?" \/>/,
          `<meta name="application-name" content="${activeMeta.siteName}" />`,
        )
        .replace(
          /<meta property="og:url" content=".*?" \/>/,
          `<meta property="og:url" content="${activeMeta.url}" />`,
        )
        .replace(
          /<meta property="og:title" content=".*?" \/>/,
          `<meta property="og:title" content="${activeMeta.title}" />`,
        )
        .replace(
          /<meta property="og:description" content=".*?" \/>/,
          `<meta property="og:description" content="${activeMeta.description}" />`,
        )
        .replace(
          /<meta property="og:site_name" content=".*?" \/>/,
          `<meta property="og:site_name" content="${activeMeta.siteName}" />`,
        )
        .replace(
          /<meta name="subject" content=".*?" \/>/,
          `<meta name="subject" content="${activeMeta.subject}" />`,
        )
        .replace(
          /<meta name="classification" content=".*?" \/>/,
          `<meta name="classification" content="${activeMeta.classification}" />`,
        )
        .replace(
          /<meta name="twitter:url" content=".*?" \/>/,
          `<meta name="twitter:url" content="${activeMeta.url}" />`,
        )
        .replace(
          /<meta name="twitter:title" content=".*?" \/>/,
          `<meta name="twitter:title" content="${activeMeta.title}" />`,
        )
        .replace(
          /<meta name="twitter:description" content=".*?" \/>/,
          `<meta name="twitter:description" content="${activeMeta.description}" />`,
        )
        .replace(/"name": "World Monitor"/, `"name": "${activeMeta.siteName}"`)
        .replace(
          /"alternateName": "WorldMonitor"/,
          `"alternateName": "${activeMeta.siteName.replace(' ', '')}"`,
        )
        .replace(/"url": "https:\/\/worldmonitor\.app\/"/, `"url": "${activeMeta.url}"`)
        .replace(
          /"description": "Real-time global intelligence dashboard with live news, markets, military tracking, infrastructure monitoring, and geopolitical data."/,
          `"description": "${activeMeta.description}"`,
        )
        .replace(
          /"featureList": \[[\s\S]*?\]/,
          `"featureList": ${JSON.stringify(activeMeta.features, null, 8).replace(/\n/g, '\n      ')}`,
        )

      // Theme-color meta — warm cream for happy variant
      if (activeVariant === 'happy') {
        result = result.replace(
          /<meta name="theme-color" content=".*?" \/>/,
          '<meta name="theme-color" content="#FAFAF5" />',
        )
      }

      // Desktop builds: inject build-time variant into inline script so data-variant is set
      // before CSS loads. Web builds always use 'full' — runtime hostname detection handles variants.
      if (activeVariant !== 'full') {
        result = result.replace(
          /if\(v\)document\.documentElement\.dataset\.variant=v;/,
          `v='${activeVariant}';document.documentElement.dataset.variant=v;`,
        )
      }

      // Desktop CSP: inject localhost wildcard for dynamic sidecar port.
      // Web builds intentionally exclude localhost to avoid exposing attack surface.
      if (isDesktopBuild) {
        result = result
          .replace(
            /connect-src 'self' https: http:\/\/localhost:5173/,
            "connect-src 'self' https: http://localhost:5173 http://127.0.0.1:*",
          )
          .replace(/frame-src 'self'/, "frame-src 'self' http://127.0.0.1:*")
      }

      // Desktop builds: replace favicon paths with variant-specific subdirectory.
      // Web builds use 'full' favicons in HTML; runtime JS swaps them per hostname.
      if (activeVariant !== 'full') {
        result = result
          .replace(/\/favico\/favicon/g, `/favico/${activeVariant}/favicon`)
          .replace(/\/favico\/apple-touch-icon/g, `/favico/${activeVariant}/apple-touch-icon`)
          .replace(/\/favico\/android-chrome/g, `/favico/${activeVariant}/android-chrome`)
          .replace(/\/favico\/og-image/g, `/favico/${activeVariant}/og-image`)
      }

      return result
    },
  }
}

function polymarketPlugin(): Plugin {
  const GAMMA_BASE = 'https://gamma-api.polymarket.com'
  const ALLOWED_ORDER = ['volume', 'liquidity', 'startDate', 'endDate', 'spread']

  return {
    name: 'polymarket-dev',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/polymarket')) return next()

        const url = new URL(req.url, 'http://localhost')
        const endpoint = url.searchParams.get('endpoint') || 'markets'
        const closed = ['true', 'false'].includes(url.searchParams.get('closed') ?? '')
          ? url.searchParams.get('closed')
          : 'false'
        const order = ALLOWED_ORDER.includes(url.searchParams.get('order') ?? '')
          ? url.searchParams.get('order')
          : 'volume'
        const ascending = ['true', 'false'].includes(url.searchParams.get('ascending') ?? '')
          ? url.searchParams.get('ascending')
          : 'false'
        const rawLimit = parseInt(url.searchParams.get('limit') ?? '', 10)
        const limit = isNaN(rawLimit) ? 50 : Math.max(1, Math.min(100, rawLimit))

        const params = new URLSearchParams({
          closed: closed!,
          order: order!,
          ascending: ascending!,
          limit: String(limit),
        })
        if (endpoint === 'events') {
          const tag = (url.searchParams.get('tag') ?? '').replace(/[^a-z0-9-]/gi, '').slice(0, 100)
          if (tag) params.set('tag_slug', tag)
        }

        const gammaUrl = `${GAMMA_BASE}/${endpoint === 'events' ? 'events' : 'markets'}?${params}`

        res.setHeader('Content-Type', 'application/json')
        try {
          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), 8000)
          const resp = await fetch(gammaUrl, {
            headers: { Accept: 'application/json' },
            signal: controller.signal,
          })
          clearTimeout(timer)
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
          const data = await resp.text()
          res.setHeader('Cache-Control', 'public, max-age=120')
          res.setHeader('X-Polymarket-Source', 'gamma')
          res.end(data)
        } catch {
          res.setHeader('Cache-Control', 'public, max-age=300')
          res.end('[]')
        }
      })
    },
  }
}

function sebufApiPlugin(): Plugin {
  let cachedRouter: Awaited<ReturnType<typeof buildRouter>> | null = null
  let cachedCorsMod: any = null

  async function buildRouter() {
    const [
      routerMod,
      corsMod,
      errorMod,
      seismologyServerMod,
      seismologyHandlerMod,
      wildfireServerMod,
      wildfireHandlerMod,
      climateServerMod,
      climateHandlerMod,
      predictionServerMod,
      predictionHandlerMod,
      displacementServerMod,
      displacementHandlerMod,
      aviationServerMod,
      aviationHandlerMod,
      researchServerMod,
      researchHandlerMod,
      unrestServerMod,
      unrestHandlerMod,
      conflictServerMod,
      conflictHandlerMod,
      maritimeServerMod,
      maritimeHandlerMod,
      cyberServerMod,
      cyberHandlerMod,
      economicServerMod,
      economicHandlerMod,
      infrastructureServerMod,
      infrastructureHandlerMod,
      marketServerMod,
      marketHandlerMod,
      newsServerMod,
      newsHandlerMod,
      intelligenceServerMod,
      intelligenceHandlerMod,
      militaryServerMod,
      militaryHandlerMod,
      positiveEventsServerMod,
      positiveEventsHandlerMod,
      givingServerMod,
      givingHandlerMod,
      tradeServerMod,
      tradeHandlerMod,
      supplyChainServerMod,
      supplyChainHandlerMod,
    ] = await Promise.all([
      import('./server/router'),
      import('./server/cors'),
      import('./server/error-mapper'),
      import('./src/generated/server/worldmonitor/seismology/v1/service_server'),
      import('./server/worldmonitor/seismology/v1/handler'),
      import('./src/generated/server/worldmonitor/wildfire/v1/service_server'),
      import('./server/worldmonitor/wildfire/v1/handler'),
      import('./src/generated/server/worldmonitor/climate/v1/service_server'),
      import('./server/worldmonitor/climate/v1/handler'),
      import('./src/generated/server/worldmonitor/prediction/v1/service_server'),
      import('./server/worldmonitor/prediction/v1/handler'),
      import('./src/generated/server/worldmonitor/displacement/v1/service_server'),
      import('./server/worldmonitor/displacement/v1/handler'),
      import('./src/generated/server/worldmonitor/aviation/v1/service_server'),
      import('./server/worldmonitor/aviation/v1/handler'),
      import('./src/generated/server/worldmonitor/research/v1/service_server'),
      // ... 其他导入保持不变
      import('./server/worldmonitor/research/v1/handler'),
      import('./src/generated/server/worldmonitor/unrest/v1/service_server'),
      import('./server/worldmonitor/unrest/v1/handler'),
      import('./src/generated/server/worldmonitor/conflict/v1/service_server'),
      import('./server/worldmonitor/conflict/v1/handler'),
      import('./src/generated/server/worldmonitor/maritime/v1/service_server'),
      import('./server/worldmonitor/maritime/v1/handler'),
      import('./src/generated/server/worldmonitor/cyber/v1/service_server'),
      import('./server/worldmonitor/cyber/v1/handler'),
      import('./src/generated/server/worldmonitor/economic/v1/service_server'),
      import('./server/worldmonitor/economic/v1/handler'),
      import('./src/generated/server/worldmonitor/infrastructure/v1/service_server'),
      import('./server/worldmonitor/infrastructure/v1/handler'),
      import('./src/generated/server/worldmonitor/market/v1/service_server'),
      import('./server/worldmonitor/market/v1/handler'),
      import('./src/generated/server/worldmonitor/news/v1/service_server'),
      import('./server/worldmonitor/news/v1/handler'),
      import('./src/generated/server/worldmonitor/intelligence/v1/service_server'),
      import('./server/worldmonitor/intelligence/v1/handler'),
      import('./src/generated/server/worldmonitor/military/v1/service_server'),
      import('./server/worldmonitor/military/v1/handler'),
      import('./src/generated/server/worldmonitor/positive_events/v1/service_server'),
      import('./server/worldmonitor/positive-events/v1/handler'),
      import('./src/generated/server/worldmonitor/giving/v1/service_server'),
      import('./server/worldmonitor/giving/v1/handler'),
      import('./src/generated/server/worldmonitor/trade/v1/service_server'),
      import('./server/worldmonitor/trade/v1/handler'),
      import('./src/generated/server/worldmonitor/supply_chain/v1/service_server'),
      import('./server/worldmonitor/supply-chain/v1/handler'),
    ])

    const serverOptions = { onError: errorMod.mapErrorToResponse }
    const allRoutes = [
      ...seismologyServerMod.createSeismologyServiceRoutes(
        seismologyHandlerMod.seismologyHandler,
        serverOptions,
      ),
      ...wildfireServerMod.createWildfireServiceRoutes(
        wildfireHandlerMod.wildfireHandler,
        serverOptions,
      ),
      ...climateServerMod.createClimateServiceRoutes(
        climateHandlerMod.climateHandler,
        serverOptions,
      ),
      ...predictionServerMod.createPredictionServiceRoutes(
        predictionHandlerMod.predictionHandler,
        serverOptions,
      ),
      ...displacementServerMod.createDisplacementServiceRoutes(
        displacementHandlerMod.displacementHandler,
        serverOptions,
      ),
      ...aviationServerMod.createAviationServiceRoutes(
        aviationHandlerMod.aviationHandler,
        serverOptions,
      ),
      ...researchServerMod.createResearchServiceRoutes(
        researchHandlerMod.researchHandler,
        serverOptions,
      ),
      ...unrestServerMod.createUnrestServiceRoutes(unrestHandlerMod.unrestHandler, serverOptions),
      ...conflictServerMod.createConflictServiceRoutes(
        conflictHandlerMod.conflictHandler,
        serverOptions,
      ),
      ...maritimeServerMod.createMaritimeServiceRoutes(
        maritimeHandlerMod.maritimeHandler,
        serverOptions,
      ),
      ...cyberServerMod.createCyberServiceRoutes(cyberHandlerMod.cyberHandler, serverOptions),
      ...economicServerMod.createEconomicServiceRoutes(
        economicHandlerMod.economicHandler,
        serverOptions,
      ),
      ...infrastructureServerMod.createInfrastructureServiceRoutes(
        infrastructureHandlerMod.infrastructureHandler,
        serverOptions,
      ),
      ...marketServerMod.createMarketServiceRoutes(marketHandlerMod.marketHandler, serverOptions),
      ...newsServerMod.createNewsServiceRoutes(newsHandlerMod.newsHandler, serverOptions),
      ...intelligenceServerMod.createIntelligenceServiceRoutes(
        intelligenceHandlerMod.intelligenceHandler,
        serverOptions,
      ),
      ...militaryServerMod.createMilitaryServiceRoutes(
        militaryHandlerMod.militaryHandler,
        serverOptions,
      ),
      ...positiveEventsServerMod.createPositiveEventsServiceRoutes(
        positiveEventsHandlerMod.positiveEventsHandler,
        serverOptions,
      ),
      ...givingServerMod.createGivingServiceRoutes(givingHandlerMod.givingHandler, serverOptions),
      ...tradeServerMod.createTradeServiceRoutes(tradeHandlerMod.tradeHandler, serverOptions),
      ...supplyChainServerMod.createSupplyChainServiceRoutes(
        supplyChainHandlerMod.supplyChainHandler,
        serverOptions,
      ),
    ]
    cachedCorsMod = corsMod
    return routerMod.createRouter(allRoutes)
  }

  return {
    name: 'sebuf-api',
    configureServer(server) {
      server.watcher.on('change', (file) => {
        if (file.includes('/server/') || file.includes('/src/generated/server/')) {
          cachedRouter = null
        }
      })

      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !/^\/api\/[a-z-]+\/v1\//.test(req.url)) {
          return next()
        }

        try {
          if (!cachedRouter) {
            cachedRouter = await buildRouter()
          }
          const router = cachedRouter
          const corsMod = cachedCorsMod

          const port = server.config.server.port || 4921
          const url = new URL(req.url, `http://localhost:${port}`)

          let body: string | undefined
          if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
            const chunks: Buffer[] = []
            for await (const chunk of req) {
              chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
            }
            body = Buffer.concat(chunks).toString()
          }

          const headers: Record<string, string> = {}
          for (const [key, value] of Object.entries(req.headers)) {
            if (typeof value === 'string') {
              headers[key] = value
            } else if (Array.isArray(value)) {
              headers[key] = value.join(', ')
            }
          }

          const webRequest = new Request(url.toString(), {
            method: req.method,
            headers,
            body: body || undefined,
          })

          const corsHeaders = corsMod.getCorsHeaders(webRequest)

          if (req.method === 'OPTIONS') {
            res.statusCode = 204
            for (const [key, value] of Object.entries(corsHeaders)) {
              res.setHeader(key, value as string | number | readonly string[])
            }
            res.end()
            return
          }

          if (corsMod.isDisallowedOrigin(webRequest)) {
            res.statusCode = 403
            res.setHeader('Content-Type', 'application/json')
            for (const [key, value] of Object.entries(corsHeaders)) {
              res.setHeader(key, value as string | number | readonly string[])
            }
            res.end(JSON.stringify({ error: 'Origin not allowed' }))
            return
          }

          const matchedHandler = router.match(webRequest)
          if (!matchedHandler) {
            const allowed = router.allowedMethods(new URL(webRequest.url).pathname)
            if (allowed.length > 0) {
              res.statusCode = 405
              res.setHeader('Content-Type', 'application/json')
              res.setHeader('Allow', allowed.join(', '))
            } else {
              res.statusCode = 404
              res.setHeader('Content-Type', 'application/json')
            }
            for (const [key, value] of Object.entries(corsHeaders)) {
              res.setHeader(key, value as string | number | readonly string[])
            }
            res.end(
              JSON.stringify({
                error: res.statusCode === 405 ? 'Method not allowed' : 'Not found',
              }),
            )
            return
          }

          const response = await matchedHandler(webRequest)

          res.statusCode = response.status
          response.headers.forEach((value, key) => {
            res.setHeader(key, value)
          })
          for (const [key, value] of Object.entries(corsHeaders)) {
            res.setHeader(key, value as string | number | readonly string[])
          }
          res.end(await response.text())
        } catch (err) {
          console.error('[sebuf-api] Error:', err)
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Internal server error' }))
        }
      })
    },
  }
}

// RSS代理域名白名单
// 国际域名（International domains）
const RSS_PROXY_ALLOWED_DOMAINS = new Set([
  // 国际新闻源 International News Sources
  'feeds.rss.com',
  'www.theguardian.com',
  'feeds.npr.org',
  'news.google.com',
  'feeds.bbci.co.uk',
  'www.bbc.com',
  'rss.cnn.com',
  'www.cnn.com',
  'feeds.reuters.com',
  'www.reuters.com',
  'rss.nytimes.com',
  'www.nytimes.com',
  'feeds.washingtonpost.com',
  'www.washingtonpost.com',
  'feeds.foxnews.com',
  'www.foxnews.com',
  'feeds.skynews.com',
  'news.sky.com',
  'feeds.euronews.com',
  'www.euronews.com',
  'feeds.dw.com',
  'www.dw.com',
  'feeds.france24.com',
  'www.france24.com',
  'feeds.aljazeera.com',
  'www.aljazeera.com',

  // 中国新闻源（国内可直接访问） Chinese News Sources
  'www.xinhuanet.com',
  'xinhuanet.com', // 新华社
  'www.news.cn',
  'news.cn', // 新华网
  'www.chinanews.com',
  'chinanews.com', // 中国新闻网
  'www.people.com.cn',
  'people.com.cn', // 人民网
  'www.cctv.com',
  'cctv.com', // 央视网
  'news.cctv.com', // 央视新闻
  'www.china.com.cn',
  'china.com.cn', // 中国网
  'www.gmw.cn',
  'gmw.cn', // 光明网
  'www.ce.cn',
  'ce.cn', // 中国经济网
  'www.yicai.com',
  'yicai.com', // 第一财经
  'www.caixin.com',
  'caixin.com', // 财新网
  'www.jiemian.com',
  'jiemian.com', // 界面新闻
  'www.36kr.com',
  '36kr.com', // 36氪
  'www.huxiu.com',
  'huxiu.com', // 虎嗅网
  'www.guancha.cn',
  'guancha.cn', // 观察者网
  'www.thepaper.cn',
  'thepaper.cn', // 澎湃新闻
  'www.globaltimes.cn',
  'globaltimes.cn', // 环球时报
  'www.cankaoxiaoxi.com',
  'cankaoxiaoxi.com', // 参考消息
  'www.stdaily.com',
  'stdaily.com', // 科技日报
  'www.chinadaily.com.cn',
  'chinadaily.com.cn', // 中国日报
  'www.chinadaily.com',
  'chinadaily.com', // 中国日报英文

  // 科技媒体 Tech Media
  'www.leiphone.com',
  'leiphone.com', // 雷锋网
  'www.iteye.com',
  'iteye.com', // ITeye
  'www.infoq.cn',
  'infoq.cn', // InfoQ中文
  'www.oschina.net',
  'oschina.net', // 开源中国
  'www.csdn.net',
  'csdn.net', // CSDN
  'www.ithome.com',
  'ithome.com', // IT之家
  'www.pingwest.com',
  'pingwest.com', // 品玩

  // 财经媒体 Finance Media
  'finance.sina.com.cn', // 新浪财经
  'finance.qq.com', // 腾讯财经
  'finance.eastmoney.com',
  'eastmoney.com', // 东方财富
  'stock.xueqiu.com',
  'xueqiu.com', // 雪球
  'www.cnstock.com',
  'cnstock.com', // 上海证券报
  'www.cs.com.cn',
  'cs.com.cn', // 中证网

  // RSS聚合平台 RSS Aggregators
  'r.jina.ai', // Jina AI RSS Reader
  'rsshub.app',
  'rsshub.liumingye.cn', // RSSHub

  // 其他常用源 Other Common Sources
  'feeds.feedburner.com',
  'feedproxy.google.com',
  'feeds.feedblitz.com',
])

function rssProxyPlugin(): Plugin {
  return {
    name: 'rss-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/rss-proxy')) {
          return next()
        }

        const url = new URL(req.url, 'http://localhost')
        const feedUrl = url.searchParams.get('url')
        if (!feedUrl) {
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Missing url parameter' }))
          return
        }

        try {
          const parsed = new URL(feedUrl)
          if (!RSS_PROXY_ALLOWED_DOMAINS.has(parsed.hostname)) {
            res.statusCode = 403
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: `Domain not allowed: ${parsed.hostname}` }))
            return
          }

          const controller = new AbortController()
          const timeout = feedUrl.includes('news.google.com') ? 20000 : 12000
          const timer = setTimeout(() => controller.abort(), timeout)

          const feedHeaders = {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            Accept: 'application/rss+xml, application/xml, text/xml, */*',
          }
          let response = await fetch(feedUrl, {
            signal: controller.signal,
            headers: feedHeaders,
            redirect: 'manual',
          })
          clearTimeout(timer)

          // 手动跟随重定向, 每跳重新校验目标域名在白名单 (审查 S-3: redirect:'follow' 可跳到任意域/内网)
          let hops = 0
          while ([301, 302, 303, 307, 308].includes(response.status) && hops < 5) {
            const loc = response.headers.get('location')
            if (!loc) break
            let nextUrl: URL
            try {
              nextUrl = new URL(loc, feedUrl)
            } catch {
              break
            }
            if (!RSS_PROXY_ALLOWED_DOMAINS.has(nextUrl.hostname)) {
              res.statusCode = 403
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: `Redirect domain not allowed: ${nextUrl.hostname}` }))
              return
            }
            hops++
            const rc = new AbortController()
            const rt = setTimeout(() => rc.abort(), timeout)
            response = await fetch(nextUrl, {
              signal: rc.signal,
              headers: feedHeaders,
              redirect: 'manual',
            })
            clearTimeout(rt)
          }

          const data = await response.text()
          res.statusCode = response.status
          res.setHeader('Content-Type', 'application/xml')
          res.setHeader('Cache-Control', 'public, max-age=300')
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.end(data)
        } catch (error: any) {
          console.error('[rss-proxy]', feedUrl, error.message)
          res.statusCode = error.name === 'AbortError' ? 504 : 502
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({
              error: error.name === 'AbortError' ? 'Feed timeout' : 'Failed to fetch feed',
            }),
          )
        }
      })
    },
  }
}

function youtubeLivePlugin(): Plugin {
  return {
    name: 'youtube-live',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/youtube/live')) {
          return next()
        }

        const url = new URL(req.url, 'http://localhost')
        const channel = url.searchParams.get('channel')

        if (!channel) {
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Missing channel parameter' }))
          return
        }
        // 渠道名校验 (审查 S-3): 防止注入字符拼入 YouTube URL
        if (!/^[A-Za-z0-9_@.-]{1,64}$/.test(channel)) {
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Invalid channel parameter' }))
          return
        }

        try {
          const channelHandle = channel.startsWith('@') ? channel : `@${channel}`
          const liveUrl = `https://www.youtube.com/${channelHandle}/live`

          const ytRes = await fetch(liveUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            },
            redirect: 'follow',
            signal: AbortSignal.timeout(10000),
          })

          if (!ytRes.ok) {
            res.setHeader('Content-Type', 'application/json')
            res.setHeader('Cache-Control', 'public, max-age=300')
            res.end(JSON.stringify({ videoId: null, channel }))
            return
          }

          const html = await ytRes.text()

          let videoId: string | null = null
          const detailsIdx = html.indexOf('"videoDetails"')
          if (detailsIdx !== -1) {
            const block = html.substring(detailsIdx, detailsIdx + 8000)
            const vidMatch = block.match(/"videoId":"([a-zA-Z0-9_-]{11})"/)
            const liveMatch = block.match(/"isLive"\s*:\s*true/)
            if (vidMatch && vidMatch[1] && liveMatch) {
              videoId = vidMatch[1]
            }
          }

          res.setHeader('Content-Type', 'application/json')
          res.setHeader('Cache-Control', 'public, max-age=300')
          res.end(JSON.stringify({ videoId, isLive: videoId !== null, channel }))
        } catch (error) {
          console.error(`[YouTube Live] Error:`, error)
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Failed to fetch', videoId: null }))
        }
      })
    },
  }
}

/**
 * 动态注入天地图 API Key 到样式 JSON，让浏览器直连天地图瓦片服务。
 * 避免服务端代理被浏览器端 Key 的域名白名单限制。
 */
function tiandituStylePlugin(): Plugin {
  const key = env.VITE_TIANDITU_KEY || ''
  return {
    name: 'tianditu-style',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/map-styles/tianditu-')) return next()

        try {
          const urlPath = req.url!.split('?')[0] ?? req.url!
          const publicDir = resolve(__dirname, 'public')
          const filePath = resolve(publicDir, urlPath.slice(1))
          // 路径穿越防护 (审查 S-3): 解析后必须仍在 publicDir 内
          const rel = relative(publicDir, filePath)
          if (rel.startsWith('..') || isAbsolute(rel)) {
            res.statusCode = 403
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: 'Forbidden path' }))
            return
          }
          let content = await readFile(filePath, 'utf-8')
          if (key) {
            // Replace /api/tianditu-tile?layer=xxx with direct Tianditu URLs
            // LAYER 参数不带 _w 后缀（天地图 API 要求）
            content = content.replace(
              /\/api\/tianditu-tile\?layer=(\w+)&z=\{z\}&x=\{x\}&y=\{y\}/g,
              (_, layer) => {
                return `https://t0.tianditu.gov.cn/${layer}_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk=${key}`
              },
            )
            // Legacy proxy URL format
            content = content.replace(
              /\/api\/china-map-proxy\?provider=tianditu&style=(\w+)&z=\{z\}&x=\{x\}&y=\{y\}/g,
              () => {
                return `https://t0.tianditu.gov.cn/vec_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=vec&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk=${key}`
              },
            )
          }
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('Cache-Control', 'no-cache')
          res.end(content)
        } catch {
          next()
        }
      })
    },
  }
}

function chinaMapProxyPlugin(): Plugin {
  return {
    name: 'china-map-proxy',
    configureServer(server) {
      console.log('[china-map-proxy] Plugin registered')
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/china-map-proxy')) {
          return next()
        }
        console.log('[china-map-proxy] Request received:', req.url)

        const url = new URL(req.url, 'http://localhost')
        const provider = url.searchParams.get('provider')

        if (!provider) {
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Missing provider parameter' }))
          return
        }

        if (provider === 'tianditu') {
          const tiandituKey = env.VITE_TIANDITU_KEY || process.env.VITE_TIANDITU_KEY
          console.log('[china-map-proxy] tiandituKey:', tiandituKey ? 'found' : 'NOT FOUND')
          console.log('[china-map-proxy] env.VITE_TIANDITU_KEY:', env.VITE_TIANDITU_KEY)
          if (!tiandituKey) {
            console.error('[china-map-proxy] VITE_TIANDITU_KEY not configured')
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: 'Tianditu API key not configured' }))
            return
          }

          const z = url.searchParams.get('z')
          const x = url.searchParams.get('x')
          const y = url.searchParams.get('y')

          // 使用全球版本: vec_w (矢量底图)
          // URL 路径用 vec_w，LAYER 参数用 vec（天地图 API 要求）
          const tileUrl = `https://t0.tianditu.gov.cn/vec_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=vec&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&tk=${tiandituKey}`
          console.log('[china-map-proxy] Fetching:', tileUrl)

          fetch(tileUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
              Referer: 'https://www.tianditu.gov.cn/',
            },
          })
            .then((response) => {
              console.log('[china-map-proxy] Response status:', response.status)
              console.log(
                '[china-map-proxy] Response headers:',
                JSON.stringify(Object.fromEntries(response.headers.entries())),
              )
              if (!response.ok) {
                console.error('[china-map-proxy] Tianditu error:', response.status)
                res.statusCode = response.status
                res.end()
                return
              }
              return response.arrayBuffer()
            })
            .then((buffer) => {
              if (buffer) {
                console.log('[china-map-proxy] Sending tile, size:', buffer.byteLength)
                res.statusCode = 200
                res.setHeader('Content-Type', 'image/jpeg')
                res.setHeader('Cache-Control', 'public, max-age=86400')
                res.setHeader('Access-Control-Allow-Origin', '*')
                res.end(Buffer.from(buffer))
              }
            })
            .catch((error) => {
              console.error('[china-map-proxy] Error:', error.message)
              res.statusCode = 502
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: error.message }))
            })
          return
        }

        res.statusCode = 400
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ error: 'Unsupported provider' }))
      })
    },
  }
}

function hlsProxyPlugin(): Plugin {
  const ALLOWED_HOSTS = [
    'piccpndali.v.myalicdn.com',
    '0472.org',
    'english-livetx.cgtn.com',
    'russian-livews.cgtn.com',
    'espanol-liveali.cgtn.com',
    'global.cgtn.cicc.media.caton.cloud',
    'satellitepull.cnr.cn',
    'ali-m-l.cztv.com',
    'ali-m-l.cztv.com:80',
    'ali-vl.cztv.com',
    'ali-xwl.cztv.com',
    'live.xinhua.net',
    'live.xinhuanet.com',
    'php.jdshipin.com',
    'php.jdshipin.com:8880',
    'bp-resource-dfl.bestv.cn',
    // 中国 IPTV 直连源（公网 IPv4，逐字面量收录——不恢复通配 IPv4 放行）
    '112.27.235.94:8000',
    '61.136.172.236:9901',
    '124.116.183.146:9901',
    '112.46.85.60:8009',
    '36.32.174.67:60080',
    '183.11.239.36:808',
    'ls.qingting.fm',
  ]
  function isAllowed(host: string): boolean {
    // 审查 S-3: 不再放行任意 IPv4:port (原 IPV4_PORT_RE 可 SSRF 内网)
    return ALLOWED_HOSTS.includes(host)
  }

  return {
    name: 'hls-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/hls-proxy')) return next()

        const reqUrl = new URL(req.url, 'http://localhost')
        const target = reqUrl.searchParams.get('url')
        if (!target) {
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Missing url parameter' }))
          return
        }

        let upstream: URL
        try {
          upstream = new URL(target)
        } catch {
          res.statusCode = 400
          res.end(JSON.stringify({ error: 'Invalid url' }))
          return
        }
        if (!isAllowed(upstream.host)) {
          res.statusCode = 403
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: `Host not allowed: ${upstream.host}` }))
          return
        }

        try {
          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), 15000)

          const upstreamHeaders: Record<string, string> = {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          }
          const range = req.headers['range']
          if (typeof range === 'string') upstreamHeaders.Range = range

          const upstreamRes = await fetch(upstream.toString(), {
            signal: controller.signal,
            headers: upstreamHeaders,
            redirect: 'follow',
          })
          clearTimeout(timer)

          if (!upstreamRes.ok && upstreamRes.status !== 206) {
            res.statusCode = upstreamRes.status
            res.end()
            return
          }

          const contentType = (
            upstreamRes.headers.get('content-type') || 'application/x-mpegURL'
          ).toLowerCase()
          res.statusCode = upstreamRes.status
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range')
          const cl = upstreamRes.headers.get('content-length')
          if (cl) res.setHeader('Content-Length', cl)
          const cr = upstreamRes.headers.get('content-range')
          if (cr) res.setHeader('Content-Range', cr)
          const ar = upstreamRes.headers.get('accept-ranges')
          if (ar) res.setHeader('Accept-Ranges', ar)

          const isPlaylist =
            contentType.includes('mpegurl') ||
            contentType.includes('m3u8') ||
            upstream.pathname.endsWith('.m3u8')

          if (isPlaylist) {
            const text = await upstreamRes.text()
            const baseProxy = '/api/hls-proxy?url='
            const rewritten = text
              .split(/\r?\n/)
              .map((line) => {
                const trimmed = line.trim()
                if (!trimmed || trimmed.startsWith('#')) {
                  return line.replace(/URI="([^"]+)"/g, (_m, u) => {
                    const abs = new URL(u, upstream).toString()
                    return `URI="${baseProxy}${encodeURIComponent(abs)}"`
                  })
                }
                const abs = new URL(trimmed, upstream).toString()
                return `${baseProxy}${encodeURIComponent(abs)}`
              })
              .join('\n')
            res.setHeader('Content-Type', 'application/vnd.apple.mpegurl')
            res.removeHeader('Content-Length')
            res.end(rewritten)
            return
          }

          res.setHeader('Content-Type', contentType)
          if (upstreamRes.body) {
            const reader = upstreamRes.body.getReader()
            while (true) {
              const { done, value } = await reader.read()
              if (done) break
              res.write(Buffer.from(value))
            }
            res.end()
          } else {
            const buffer = await upstreamRes.arrayBuffer()
            res.end(Buffer.from(buffer))
          }
        } catch (error: any) {
          console.error('[hls-proxy]', target, error.message)
          res.statusCode = error.name === 'AbortError' ? 504 : 502
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({
              error: error.name === 'AbortError' ? 'Stream timeout' : 'Failed to fetch stream',
            }),
          )
        }
      })
    },
  }
}

function mapTileProxyPlugin(): Plugin {
  const MAP_TILE_ALLOWED_DOMAINS = new Set([
    'basemaps.cartocdn.com',
    'tile.openstreetmap.org',
    'a.tile.openstreetmap.org',
    'b.tile.openstreetmap.org',
    'c.tile.openstreetmap.org',
    'server.arcgisonline.com',
    't0.tianditu.gov.cn',
    't1.tianditu.gov.cn',
    't2.tianditu.gov.cn',
    't3.tianditu.gov.cn',
  ])
  function isPrivateHost(host: string): boolean {
    const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
    if (m) {
      const [a, b] = [Number(m[1]), Number(m[2])]
      return (
        a === 10 ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        a === 127 ||
        a === 0 ||
        (a === 169 && b === 254)
      )
    }
    return host === '::1' || host === '[::1]'
  }
  return {
    name: 'map-tile-proxy',
    configureServer(server) {
      console.log('[map-tile-proxy] Plugin registered')
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/map-tiles')) {
          return next()
        }
        console.log('[map-tile-proxy] Request:', req.url)

        const url = new URL(req.url, 'http://localhost')
        const tileUrl = url.searchParams.get('url')

        if (!tileUrl) {
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Missing url parameter' }))
          return
        }

        const fullTileUrl = tileUrl.startsWith('http') ? tileUrl : `https://${tileUrl}`

        // SSRF 防护 (审查 S-3): 域名白名单 + 拒绝私网/环回/链路本地 IP
        let tileHost: string
        try {
          tileHost = new URL(fullTileUrl).hostname
        } catch {
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Invalid tile url' }))
          return
        }
        if (!MAP_TILE_ALLOWED_DOMAINS.has(tileHost) || isPrivateHost(tileHost)) {
          res.statusCode = 403
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: `Tile domain not allowed: ${tileHost}` }))
          return
        }

        try {
          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), 10000)

          const response = await fetch(fullTileUrl, {
            signal: controller.signal,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            },
          })
          clearTimeout(timer)

          if (!response.ok) {
            res.statusCode = response.status
            res.end()
            return
          }

          const contentType = response.headers.get('content-type') || 'image/png'
          const buffer = await response.arrayBuffer()

          res.statusCode = 200
          res.setHeader('Content-Type', contentType)
          res.setHeader('Cache-Control', 'public, max-age=86400')
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.end(Buffer.from(buffer))
        } catch (error: any) {
          console.error('[map-tile-proxy]', tileUrl, error.message)
          res.statusCode = error.name === 'AbortError' ? 504 : 502
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({
              error: error.name === 'AbortError' ? 'Tile timeout' : 'Failed to fetch tile',
            }),
          )
        }
      })
    },
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    htmlVariantPlugin(),
    polymarketPlugin(),
    rssProxyPlugin(),
    youtubeLivePlugin(),
    hlsProxyPlugin(),
    mapTileProxyPlugin(),
    chinaMapProxyPlugin(),
    tiandituStylePlugin(),
    sebufApiPlugin(),
    brotliPrecompressPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,

      includeAssets: [
        'favico/favicon.ico',
        'favico/apple-touch-icon.png',
        'favico/favicon-32x32.png',
      ],

      manifest: {
        name: `${activeMeta.siteName} - ${activeMeta.subject}`,
        short_name: activeMeta.shortName,
        description: activeMeta.description,
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#0a0f0a',
        background_color: '#0a0f0a',
        categories: activeMeta.categories,
        icons: [
          { src: '/favico/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/favico/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/favico/android-chrome-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },

      workbox: {
        globPatterns: ['**/*.{js,css,ico,png,svg,woff2}'],
        globIgnores: ['**/ml*.js', '**/onnx*.wasm', '**/locale-*.js'],
        navigateFallback: null,
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,

        runtimeCaching: [
          {
            urlPattern: ({ request }: { request: Request }) => request.mode === 'navigate',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'html-navigation',
              networkTimeoutSeconds: 3,
            },
          },
          {
            urlPattern: ({ url, sameOrigin }: { url: URL; sameOrigin: boolean }) =>
              sameOrigin && /^\/api\//.test(url.pathname),
            handler: 'NetworkOnly',
            method: 'GET',
          },
          {
            urlPattern: ({ url, sameOrigin }: { url: URL; sameOrigin: boolean }) =>
              sameOrigin && /^api\//.test(url.pathname),
            handler: 'NetworkOnly',
            method: 'POST',
          },
          {
            urlPattern: ({ url, sameOrigin }: { url: URL; sameOrigin: boolean }) =>
              sameOrigin && /^\/rss\//.test(url.pathname),
            handler: 'NetworkOnly',
            method: 'GET',
          },
          {
            urlPattern: /^https:\/\/api.api\.com\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'map-tiles',
              expiration: { maxEntries: 500, maxAgeSeconds: 30 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /^https:\/\/[abc]\.basemaps\.cartocdn\.com\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'carto-tiles',
              expiration: { maxEntries: 500, maxAgeSeconds: 30 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\//,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'google-fonts-css',
              expiration: { maxEntries: 10, maxAgeSeconds: 365 * 24 * 60 * 60 },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-woff',
              expiration: { maxEntries: 30, maxAgeSeconds: 365 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /\/assets\/locale-.*\.js$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'locale-files',
              expiration: { maxEntries: 20, maxAgeSeconds: 30 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp)$/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'images',
              expiration: { maxEntries: 100, maxAgeSeconds: 7 * 24 * 60 * 60 },
            },
          },
        ],
      },

      devOptions: {
        enabled: false,
      },
    }),
  ],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
      child_process: resolve(__dirname, 'src/shims/child-process.ts'),
      'node:child_process': resolve(__dirname, 'src/shims/child-process.ts'),
      '@loaders.gl/worker-utils/dist/lib/process-utils/child-process-proxy.js': resolve(
        __dirname,
        'src/shims/child-process-proxy.ts',
      ),
    },
  },
  build: {
    target: 'esnext',
    minify: 'esbuild',
    chunkSizeWarningLimit: 1200,
    cssMinify: 'esbuild',
    rollupOptions: {
      onwarn(warning, warn) {
        if (
          warning.code === 'EVAL' &&
          typeof warning.id === 'string' &&
          warning.id.includes('/onnxruntime-web/dist/ort-web.min.js')
        ) {
          return
        }
        warn(warning)
      },
      input: {
        main: resolve(__dirname, 'index.html'),
        settings: resolve(__dirname, 'settings.html'),
        liveChannels: resolve(__dirname, 'live-channels.html'),
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('/@xenova/transformers/')) {
              return 'transformers'
            }
            if (id.includes('/onnxruntime-web/')) {
              return 'onnxruntime'
            }
            if (id.includes('/maplibre-gl/')) {
              return 'maplibre'
            }
            if (
              id.includes('/@deck.gl/') ||
              id.includes('/@luma.gl/') ||
              id.includes('/@loaders.gl/') ||
              id.includes('/@math.gl/') ||
              id.includes('/h3-js/')
            ) {
              return 'deck-stack'
            }
            if (id.includes('/d3/')) {
              return 'd3'
            }
            if (id.includes('/topojson-client/')) {
              return 'topojson'
            }
            if (id.includes('/i18next')) {
              return 'i18n'
            }
            if (id.includes('/@sentry/')) {
              return 'sentry'
            }
            if (id.includes('/papaparse/')) {
              return 'papaparse'
            }
            if (id.includes('/marked/')) {
              return 'marked'
            }
            if (id.includes('/dompurify/')) {
              return 'dompurify'
            }
          }
          if (id.includes('/src/components/') && id.endsWith('Panel.ts')) {
            return 'panels'
          }
          const localeMatch = id.match(/\/locales\/(\w+)\.json$/)
          if (localeMatch && localeMatch[1] !== 'en') {
            return `locale-${localeMatch[1]}`
          }
          return undefined
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: serverPort,
    open: !isE2E,
    hmr: isE2E ? false : undefined,
    watch: {
      ignored: ['**/test-results/**', '**/dist/**', '**/node_modules/**'],
    },
  },
  preview: {
    port: serverPort,
  },
  optimizeDeps: {
    include: [
      'maplibre-gl',
      'deck.gl',
      '@deck.gl/layers',
      '@deck.gl/geo-layers',
      '@deck.gl/aggregation-layers',
      '@luma.gl/core',
      '@loaders.gl/core',
      'd3',
      'h3-js',
    ],
  },
  css: {
    devSourcemap: true,
    preprocessorOptions: {
      scss: {
        api: 'modern-compiler',
      },
    },
  },
})
