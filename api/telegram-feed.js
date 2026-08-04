// Telegram feed proxy (web)
// Fetches Telegram Early Signals from the Railway relay (stateful MTProto lives there).

import { getCorsHeaders, isDisallowedOrigin } from './_cors.js'
import { validateApiKey } from './_api-key.js'
import { checkRateLimit } from './_rate-limit.js'

export const config = { runtime: 'edge' }

async function fetchWithTimeout(url, options, timeoutMs = 25000) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timeout)
  }
}

export default async function handler(req) {
  const cors = getCorsHeaders(req, 'GET, OPTIONS')

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors })
  }

  if (isDisallowedOrigin(req)) {
    return new Response(JSON.stringify({ error: 'Origin not allowed' }), {
      status: 403,
      headers: cors,
    })
  }

  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json', ...cors },
    })
  }

  const keyCheck = validateApiKey(req)
  if (keyCheck.required && !keyCheck.valid) {
    return new Response(JSON.stringify({ error: keyCheck.error }), {
      status: 401,
      headers: { 'Content-Type': 'application/json', ...cors },
    })
  }

  const rateLimitResponse = await checkRateLimit(req, cors)
  if (rateLimitResponse) return rateLimitResponse

  let relay = process.env.WS_RELAY_URL
  if (!relay) {
    return new Response(JSON.stringify({ error: 'WS_RELAY_URL not configured' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json', ...cors },
    })
  }

  // Guard: WS_RELAY_URL should be HTTP(S) for server-side fetches.
  // If someone accidentally sets a ws:// or wss:// URL, normalize it.
  if (relay.startsWith('wss://')) relay = relay.replace('wss://', 'https://')
  if (relay.startsWith('ws://')) relay = relay.replace('ws://', 'http://')

  const url = new URL(req.url)
  const limit = Math.max(
    1,
    Math.min(200, parseInt(url.searchParams.get('limit') || '50', 10) || 50),
  )
  const topic = (url.searchParams.get('topic') || '').trim()
  const channel = (url.searchParams.get('channel') || '').trim()

  // 审查: 参数未校验即拼入 relay URL 可注入任意查询段/路径。
  // channel 只允许 Telegram 用户名字符集；topic 只允许安全子集。
  if (channel && !/^[A-Za-z0-9_]{1,64}$/.test(channel)) {
    return new Response(JSON.stringify({ error: 'Invalid channel parameter' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...cors },
    })
  }
  if (topic && !/^[A-Za-z0-9_-]{1,32}$/.test(topic)) {
    return new Response(JSON.stringify({ error: 'Invalid topic parameter' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...cors },
    })
  }

  const relayUrl = new URL('/telegram/feed', relay)
  relayUrl.searchParams.set('limit', String(limit))
  if (topic) relayUrl.searchParams.set('topic', topic)
  if (channel) relayUrl.searchParams.set('channel', channel)

  const fetchHeaders = { Accept: 'application/json' }
  const relaySecret = process.env.RELAY_SHARED_SECRET || ''
  if (relaySecret) {
    const relayHeader = (process.env.RELAY_AUTH_HEADER || 'x-relay-key').toLowerCase()
    fetchHeaders[relayHeader] = relaySecret
    fetchHeaders.Authorization = `Bearer ${relaySecret}`
  }

  try {
    const res = await fetchWithTimeout(
      relayUrl.toString(),
      {
        headers: fetchHeaders,
      },
      25000,
    )

    const text = await res.text()
    return new Response(text, {
      status: res.status,
      headers: {
        'Content-Type': res.headers.get('content-type') || 'application/json',
        // Short cache. Telegram is near-real-time.
        'Cache-Control': 'public, max-age=10',
        ...cors,
      },
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    const isAbort = err && (err.name === 'AbortError' || /aborted/i.test(msg))
    return new Response(
      JSON.stringify({
        error: isAbort ? 'Telegram relay request timed out' : 'Telegram relay fetch failed',
      }),
      {
        status: isAbort ? 504 : 502,
        headers: { 'Content-Type': 'application/json', ...cors },
      },
    )
  }
}
