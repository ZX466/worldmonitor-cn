/**
 * CORS header generation for server (sebuf routes).
 *
 * Origin 校验复用 api/_origins.js 单一来源 (审查 H-10: 原 server/cors.ts 与
 * api/_cors.js / api/_api-key.js 三份独立维护且互不一致, 现统一)。
 * methods 为 'GET, POST, OPTIONS' (sebuf routes 支持 GET 和 POST)。
 */

import { isAllowedOrigin } from '../api/_origins.js'

export function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || ''
  const allowOrigin = isAllowedOrigin(origin) ? origin : 'https://worldmonitor.app'
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-WorldMonitor-Key',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

export function isDisallowedOrigin(req: Request): boolean {
  const origin = req.headers.get('origin')
  if (!origin) return false
  return !isAllowedOrigin(origin)
}
