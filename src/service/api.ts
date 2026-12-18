import type { Context } from 'hono'
import { Meting } from '../core/meting.ts'
import type { Server } from '../core/types.ts'
import { resolveConfig, type Env } from '../config.ts'
import { HTTPException } from '../utils/http-exception.ts'
import { signToken, verifyToken } from '../utils/auth.ts'
import { readThroughCache, cacheKey } from '../utils/cache.ts'
import { getCookie, isAllowedHost } from '../utils/cookie.ts'
import { formatLyric } from './lyric.ts'

const SERVERS: Server[] = ['netease', 'tencent', 'kugou', 'baidu', 'kuwo']
const TYPES = ['song', 'album', 'search', 'artist', 'playlist', 'lrc', 'url', 'pic'] as const
type ApiType = (typeof TYPES)[number]

const METHOD: Record<ApiType, 'search' | 'song' | 'album' | 'artist' | 'playlist' | 'lyric' | 'url' | 'pic'> = {
  search: 'search',
  song: 'song',
  album: 'album',
  artist: 'artist',
  playlist: 'playlist',
  lrc: 'lyric',
  url: 'url',
  pic: 'pic'
}

interface Track {
  name: string
  artist: string[]
  url_id: string | number
  pic_id: string | number
  lyric_id: string | number
}

export async function apiHandler(c: Context<{ Bindings: Env }>): Promise<Response> {
  const config = resolveConfig(c.env, c.req.url)
  const server = (c.req.query('server') || 'netease') as Server
  const type = (c.req.query('type') || 'search') as ApiType
  const id = c.req.query('id') || 'hello'
  const token = c.req.query('token') || c.req.query('auth') || 'token'

  if (!SERVERS.includes(server)) throw new HTTPException(400, 'server 参数不合法')
  if (!TYPES.includes(type)) throw new HTTPException(400, 'type 参数不合法')

  // METING_TOKEN 为空时关闭鉴权（方便本地调试）；生产环境建议设置
  if (config.token && (type === 'lrc' || type === 'url' || type === 'pic')) {
    if (!(await verifyToken(config.token, server, type, id, token))) {
      throw new HTTPException(401, '鉴权失败,非法调用')
    }
  }

  const key = cacheKey(server, type, id)
  const ttlSeconds = type === 'url' ? config.ttlUrl : config.ttlDefault
  const allowCookie = isAllowedHost(c.req.header('referer') || null, config.allowHosts)

  // 缓存读取与回源统一走 readThroughCache：同 key 并发未命中只回源一次
  const { value: rawData, hit } = await readThroughCache<any>(
    c.env,
    key,
    ttlSeconds,
    async () => {
      const meting = new Meting(server)
      meting.format(true)

      if (allowCookie) {
        const cookie = getCookie(c.env, server)
        if (cookie) meting.cookie(cookie)
      }

      let raw: string
      try {
        const method = METHOD[type]
        raw = await meting[method](id)
      } catch {
        throw new HTTPException(500, '上游 API 调用失败')
      }

      try {
        return JSON.parse(raw)
      } catch {
        throw new HTTPException(500, '上游 API 返回格式异常')
      }
    },
    data =>
      type === 'url' || type === 'pic'
        ? Boolean(data?.url)
        : type === 'lrc'
          ? Boolean(data?.lyric)
          : Array.isArray(data) && data.length > 0
  )
  const data = rawData

  const headers = new Headers()
  headers.set('x-cache', hit ? 'hit' : 'miss')
  // 响应内容与 Cookie/Cookie 白名单相关时，提示共享缓存按 Referer 分桶
  if (config.allowHosts.length > 0) headers.set('vary', 'Referer')

  if (type === 'url') {
    if (!data?.url) return withHeaders(new Response(null, { status: 404 }), headers)
    const target = normalizeUrl(server, String(data.url))
    headers.set('location', target)
    headers.set('cache-control', `public, max-age=${config.ttlUrl}`)
    return withHeaders(new Response(null, { status: 302 }), headers)
  }

  if (type === 'pic') {
    if (!data?.url) return withHeaders(new Response(null, { status: 404 }), headers)
    headers.set('location', String(data.url))
    headers.set('cache-control', `public, max-age=${config.ttlDefault}`)
    return withHeaders(new Response(null, { status: 302 }), headers)
  }

  if (type === 'lrc') {
    headers.set('content-type', 'text/plain; charset=utf-8')
    headers.set('cache-control', `public, max-age=${config.ttlDefault}`)
    return withHeaders(new Response(formatLyric(data?.lyric || '', data?.tlyric || '')), headers)
  }

  const list: Track[] = (Array.isArray(data) ? data : [])
    .filter((track: Track) => track && track.url_id !== undefined && track.url_id !== null)
  const items = await Promise.all(
    list.map(async track => {
      const [urlAuth, picAuth, lrcAuth] = config.token
        ? await Promise.all([
            signToken(config.token, server, 'url', track.url_id),
            signToken(config.token, server, 'pic', track.pic_id),
            signToken(config.token, server, 'lrc', track.lyric_id)
          ])
        : ['', '', '']
      const prefix = `${config.baseUrl}${config.prefix}/api`
      return {
        title: track.name,
        author: (track.artist || []).join(' / '),
        url: `${prefix}?server=${server}&type=url&id=${encodeURIComponent(String(track.url_id))}${urlAuth ? `&auth=${urlAuth}` : ''}`,
        pic: `${prefix}?server=${server}&type=pic&id=${encodeURIComponent(String(track.pic_id))}${picAuth ? `&auth=${picAuth}` : ''}`,
        lrc: `${prefix}?server=${server}&type=lrc&id=${encodeURIComponent(String(track.lyric_id))}${lrcAuth ? `&auth=${lrcAuth}` : ''}`
      }
    })
  )

  headers.set('content-type', 'application/json; charset=utf-8')
  headers.set('cache-control', `public, max-age=${config.ttlDefault}`)
  return withHeaders(new Response(JSON.stringify(items), { status: 200 }), headers)
}

function withHeaders(response: Response, extra: Headers): Response {
  const headers = new Headers(response.headers)
  for (const [key, value] of extra) headers.set(key, value)
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  })
}

function normalizeUrl(server: Server, original: string): string {
  let url = original

  if (server === 'netease') {
    url = url.replace('://m7c.', '://m7.').replace('://m8c.', '://m8.').replace('http://', 'https://')
    if (url.includes('vuutv=')) {
      const parsed = new URL(url)
      parsed.search = ''
      url = parsed.toString()
    }
  }

  if (server === 'tencent') {
    url = url
      .replace('http://', 'https://')
      .replace('://ws.stream.qqmusic.qq.com', '://dl.stream.qqmusic.qq.com')
  }

  if (server === 'baidu') {
    url = url.replace(
      'http://zhangmenshiting.qianqian.com',
      'https://gss3.baidu.com/y0s1hSulBw92lNKgpU_Z2jR7b2w6buu'
    )
  }

  return url
}
