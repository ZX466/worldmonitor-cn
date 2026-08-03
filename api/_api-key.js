import { isDesktopOrigin, isTrustedBrowserOrigin } from './_origins.js'

function extractOriginFromReferer(referer) {
  if (!referer) return ''
  try {
    return new URL(referer).origin
  } catch {
    return ''
  }
}

// 仅当存在浏览器专有头(证明是真浏览器同源请求)时, 才允许用 Referer 回退推导 origin。
// 防止 curl 伪造 Referer 绕过 (审查 S-1)。
// 同源浏览器请求按 CORS 规范不发 Origin, 但会发 Sec-Fetch-Site: same-origin + Referer。
function resolveBrowserOrigin(req) {
  const origin = req.headers.get('Origin')
  if (origin) return origin
  const secFetchSite = req.headers.get('Sec-Fetch-Site')
  if (secFetchSite !== 'same-origin') return ''
  return extractOriginFromReferer(req.headers.get('Referer'))
}

export function validateApiKey(req) {
  const key = req.headers.get('X-WorldMonitor-Key')
  // Same-origin browser requests don't send Origin (per CORS spec).
  // Fall back to Referer only when Sec-Fetch-Site confirms a browser same-origin call.
  const origin = resolveBrowserOrigin(req)

  // Desktop app - always require API key
  if (isDesktopOrigin(origin)) {
    if (!key) return { valid: false, required: true, error: 'API key required for desktop access' }
    const validKeys = (process.env.WORLDMONITOR_VALID_KEYS || '').split(',').filter(Boolean)
    if (!validKeys.includes(key)) return { valid: false, required: true, error: 'Invalid API key' }
    return { valid: true, required: true }
  }

  // Trusted browser origin (worldmonitor.app, Vercel previews, localhost dev) - no key needed
  if (isTrustedBrowserOrigin(origin)) {
    if (key) {
      const validKeys = (process.env.WORLDMONITOR_VALID_KEYS || '').split(',').filter(Boolean)
      if (!validKeys.includes(key))
        return { valid: false, required: true, error: 'Invalid API key' }
    }
    return { valid: true, required: false }
  }

  // Explicit key provided from unknown origin - validate it
  if (key) {
    const validKeys = (process.env.WORLDMONITOR_VALID_KEYS || '').split(',').filter(Boolean)
    if (!validKeys.includes(key)) return { valid: false, required: true, error: 'Invalid API key' }
    return { valid: true, required: true }
  }

  // No origin, no key - require API key (blocks unauthenticated curl/scripts)
  return { valid: false, required: true, error: 'API key required' }
}
