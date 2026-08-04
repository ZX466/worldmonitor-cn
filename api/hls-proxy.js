// 生产环境 HLS 代理（Vercel Edge）。
// 从 vite.config.ts 的 hlsProxyPlugin 移植：白名单 + m3u8 重写 + 15s 超时。
// 与 dev 版差异：
//   1. 重定向逐跳校验（redirect:'manual' + 每跳 Location 必须命中白名单），
//      防止源站 3xx 跳到任意主机造成 SSRF（dev 版 redirect:'follow' 存在此洞）。
//   2. 不接 validateApiKey/checkRateLimit —— <video>/hls.js 媒体请求无法携带
//      Authorization 头，接入鉴权会直接掐断播放；安全边界由 ALLOWED_HOSTS 承担。
import { getCorsHeaders, isDisallowedOrigin } from './_cors.js'

export const config = { runtime: 'edge' }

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

function isAllowed(host) {
  // 审查 S-3: 不再放行任意 IPv4:port (原 IPV4_PORT_RE 可 SSRF 内网)
  return ALLOWED_HOSTS.includes(host)
}

const UPSTREAM_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
}

// 逐跳校验重定向目标；最多 5 跳，任何一跳逃逸白名单即拒绝。
async function fetchWithRedirectCheck(target, rangeHeader, timeoutMs = 15000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    let current = target
    for (let hop = 0; hop < 5; hop += 1) {
      const upstream = new URL(current)
      if (!isAllowed(upstream.host)) {
        throw new Error(`Host not allowed: ${upstream.host}`)
      }
      const headers = { ...UPSTREAM_HEADERS }
      if (rangeHeader) headers.Range = rangeHeader
      const res = await fetch(current, {
        signal: controller.signal,
        headers,
        redirect: 'manual',
      })
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location')
        if (!location) return res
        const next = new URL(location, current)
        if (!isAllowed(next.host)) {
          res.body?.cancel?.()
          throw new Error(`Redirect to disallowed host: ${next.host}`)
        }
        res.body?.cancel?.()
        current = next.toString()
        continue
      }
      return res
    }
    throw new Error('Too many redirects')
  } finally {
    clearTimeout(timer)
  }
}

export default async function handler(req) {
  const corsHeaders = getCorsHeaders(req, 'GET, OPTIONS')

  if (isDisallowedOrigin(req)) {
    return new Response(JSON.stringify({ error: 'Origin not allowed' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    })
  }

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders })
  }
  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    })
  }

  const requestUrl = new URL(req.url)
  const target = requestUrl.searchParams.get('url')
  if (!target) {
    return new Response(JSON.stringify({ error: 'Missing url parameter' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    })
  }

  let upstream
  try {
    upstream = new URL(target)
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid url' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    })
  }
  if (!isAllowed(upstream.host)) {
    return new Response(JSON.stringify({ error: `Host not allowed: ${upstream.host}` }), {
      status: 403,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    })
  }

  try {
    const range = req.headers.get('range')
    const upstreamRes = await fetchWithRedirectCheck(target, range)

    if (!upstreamRes.ok && upstreamRes.status !== 206) {
      return new Response(null, {
        status: upstreamRes.status,
        headers: { ...corsHeaders },
      })
    }

    const contentType = (
      upstreamRes.headers.get('content-type') || 'application/x-mpegURL'
    ).toLowerCase()
    const headers = new Headers(corsHeaders)
    headers.set('Access-Control-Allow-Origin', '*')
    headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range')
    const cl = upstreamRes.headers.get('content-length')
    if (cl) headers.set('Content-Length', cl)
    const cr = upstreamRes.headers.get('content-range')
    if (cr) headers.set('Content-Range', cr)
    const ar = upstreamRes.headers.get('accept-ranges')
    if (ar) headers.set('Accept-Ranges', ar)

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
      headers.set('Content-Type', 'application/vnd.apple.mpegurl')
      headers.delete('Content-Length')
      return new Response(rewritten, { status: upstreamRes.status, headers })
    }

    headers.set('Content-Type', contentType)
    return new Response(upstreamRes.body, { status: upstreamRes.status, headers })
  } catch (error) {
    const isTimeout = error.name === 'AbortError'
    console.error('[hls-proxy]', target, error.message)
    return new Response(
      JSON.stringify({
        error: isTimeout ? 'Stream timeout' : 'Failed to fetch stream',
      }),
      {
        status: isTimeout ? 504 : 502,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      },
    )
  }
}