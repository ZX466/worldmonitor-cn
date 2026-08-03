// 可信来源共享模块 - _cors.js 与 _api-key.js 共同使用
// 安全约束 (审查 S-1): Vercel 预览域名必须含 -elie- 账户段,
// 否则任意用户创建 worldmonitor-xxx 项目即可绕过来源校验。
// 历史 bug: _api-key.js 曾缺少 -elie- 段, 与 _cors.js 不一致。

const DESKTOP_ORIGIN_PATTERNS = [
  /^https?:\/\/tauri\.localhost(:\d+)?$/,
  /^https?:\/\/[a-z0-9-]+\.tauri\.localhost(:\d+)?$/i,
  /^tauri:\/\/localhost$/,
  /^asset:\/\/localhost$/,
]

const BROWSER_ORIGIN_PATTERNS = [
  /^https:\/\/(.*\.)?worldmonitor\.app$/,
  /^https:\/\/worldmonitor-[a-z0-9-]+-elie-[a-z0-9]+\.vercel\.app$/,
  ...(process.env.NODE_ENV === 'production'
    ? []
    : [/^https?:\/\/localhost(:\d+)?$/, /^https?:\/\/127\.0\.0\.1(:\d+)?$/]),
]

export function isDesktopOrigin(origin) {
  return Boolean(origin) && DESKTOP_ORIGIN_PATTERNS.some((p) => p.test(origin))
}

export function isTrustedBrowserOrigin(origin) {
  return Boolean(origin) && BROWSER_ORIGIN_PATTERNS.some((p) => p.test(origin))
}

// CORS 预检用: 桌面或可信浏览器来源
export function isAllowedOrigin(origin) {
  return isDesktopOrigin(origin) || isTrustedBrowserOrigin(origin)
}
