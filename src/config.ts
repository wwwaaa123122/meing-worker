export interface Env {
  /** 对外访问地址，用于拼接返回体中的 url/pic/lrc；缺省时使用请求 origin */
  METING_URL?: string
  /** HMAC-SHA1 签名密钥，默认 token（生产环境务必修改） */
  METING_TOKEN?: string
  /** 路由前缀，例如 /music；缺省为空 */
  PATH_PREFIX?: string
  /** 允许携带 Cookie 的 referer 域名白名单，逗号分隔；为空表示不限制 */
  METING_COOKIE_ALLOW_HOSTS?: string
  METING_COOKIE_NETEASE?: string
  METING_COOKIE_TENCENT?: string
  METING_COOKIE_KUGOU?: string
  METING_COOKIE_BAIDU?: string
  METING_COOKIE_KUWO?: string
  /** 可选 KV 二级缓存 */
  METING_KV?: KVNamespace
  /** url 类型缓存秒数 */
  CACHE_TTL_URL?: string
  /** 其他类型缓存秒数 */
  CACHE_TTL_DEFAULT?: string
}

export interface Config {
  token: string
  baseUrl: string
  prefix: string
  allowHosts: string[]
  cookie: Partial<Record<string, string>>
  ttlUrl: number
  ttlDefault: number
}

const DEFAULT_TTL_URL = 600
const DEFAULT_TTL_DEFAULT = 3600

export function resolveConfig(env: Env, requestUrl: string): Config {
  const origin = new URL(requestUrl).origin
  const baseUrl = (env.METING_URL || origin).replace(/\/+$/, '')
  const prefix = (env.PATH_PREFIX || '').replace(/\/+$/, '')

  return {
    token: env.METING_TOKEN?.trim() || '',
    baseUrl,
    prefix,
    allowHosts: (env.METING_COOKIE_ALLOW_HOSTS || '')
      .split(',')
      .map(host => host.trim().toLowerCase())
      .filter(Boolean),
    cookie: {
      netease: env.METING_COOKIE_NETEASE?.trim(),
      tencent: env.METING_COOKIE_TENCENT?.trim(),
      kugou: env.METING_COOKIE_KUGOU?.trim(),
      baidu: env.METING_COOKIE_BAIDU?.trim(),
      kuwo: env.METING_COOKIE_KUWO?.trim()
    },
    ttlUrl: toPositiveInt(env.CACHE_TTL_URL, DEFAULT_TTL_URL),
    ttlDefault: toPositiveInt(env.CACHE_TTL_DEFAULT, DEFAULT_TTL_DEFAULT)
  }
}

function toPositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value || '', 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}
