import type { Env } from '../config.ts'

export function getCookie(env: Env, server: string): string {
  switch (server) {
    case 'netease':
      return env.METING_COOKIE_NETEASE?.trim() || ''
    case 'tencent':
      return env.METING_COOKIE_TENCENT?.trim() || ''
    case 'kugou':
      return env.METING_COOKIE_KUGOU?.trim() || ''
    case 'baidu':
      return env.METING_COOKIE_BAIDU?.trim() || ''
    case 'kuwo':
      return env.METING_COOKIE_KUWO?.trim() || ''
    default:
      return ''
  }
}

export function isAllowedHost(referer: string | null, allowHosts: string[]): boolean {
  if (allowHosts.length === 0) return true
  if (!referer) return false
  try {
    return allowHosts.includes(new URL(referer).hostname.toLowerCase())
  } catch {
    return false
  }
}
