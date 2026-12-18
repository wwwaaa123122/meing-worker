import { NeteaseProvider } from './providers/netease.ts'
import { TencentProvider } from './providers/tencent.ts'
import { KugouProvider } from './providers/kugou.ts'
import { BaiduProvider } from './providers/baidu.ts'
import { KuwoProvider } from './providers/kuwo.ts'
import type { BaseProvider } from './base.ts'
import type { HttpResponseInfo, MetingContext, MetingRequest, Server } from './types.ts'
import { toSearchParams } from './base.ts'

const PROVIDERS: Record<Server, new (meting: MetingContext) => BaseProvider> = {
  netease: NeteaseProvider,
  tencent: TencentProvider,
  kugou: KugouProvider,
  baidu: BaiduProvider,
  kuwo: KuwoProvider
}

const FORBIDDEN_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'transfer-encoding',
  'upgrade',
  'keep-alive'
])

/**
 * 与 @meting/core 的 Meting 类保持一致的统一入口。
 * 所有网络请求都基于 Workers 原生的 fetch，不再依赖任何 Node.js API。
 */
export class Meting implements MetingContext {
  readonly VERSION = '1.0.0-worker'

  raw = ''
  info: HttpResponseInfo | null = null
  error: string | null = null
  status = ''
  temp = { br: 320 }
  server: Server = 'netease'
  provider: BaseProvider
  isFormat = false
  header: Record<string, string> = {}

  constructor(server: Server = 'netease') {
    this.provider = new NeteaseProvider(this)
    this.site(server)
  }

  static getSupportedPlatforms(): Server[] {
    return Object.keys(PROVIDERS) as Server[]
  }

  static isSupported(server: string): server is Server {
    return server in PROVIDERS
  }

  site(server: Server): this {
    if (!Meting.isSupported(server)) server = 'netease'
    this.server = server
    this.provider = new PROVIDERS[server](this)
    this.header = this.provider.getHeaders()
    return this
  }

  cookie(cookie: string): this {
    this.header.Cookie = cookie
    return this
  }

  format(flag = true): this {
    this.isFormat = flag
    return this
  }

  async _exec(request: MetingRequest): Promise<string> {
    return this.provider.executeRequest(request, this)
  }

  async _curl(url: string, body: Record<string, unknown> | string | null = null): Promise<this> {
    const headers = sanitizeHeaders(this.header)
    const init: RequestInit = { method: body ? 'POST' : 'GET', headers, redirect: 'follow' }

    if (body) {
      if (typeof body === 'string') {
        init.body = body
        if (body.trimStart().startsWith('{') && !hasHeader(headers, 'content-type')) {
          headers['Content-Type'] = 'application/json'
        }
      } else {
        init.body = toSearchParams(body)
        headers['Content-Type'] = 'application/x-www-form-urlencoded'
      }
    }

    const attempts = 3
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const response = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) })
        this.info = {
          statusCode: response.status,
          headers: Object.fromEntries(response.headers.entries())
        }
        this.raw = await response.text()
        this.error = null
        this.status = ''
        return this
      } catch (error: any) {
        const aborted = error?.name === 'AbortError' || error?.name === 'TimeoutError'
        this.error = aborted ? 'TIMEOUT' : error?.code || error?.name || 'ERROR'
        this.status = error?.message || String(error)
        this.raw = ''
        if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, 1000))
      }
    }
    return this
  }

  async search(keyword: string, options: Record<string, any> = {}): Promise<string> {
    return this._exec(this.provider.search(keyword, options))
  }

  async song(id: string | number): Promise<string> {
    return this._exec(this.provider.song(id))
  }

  async album(id: string | number): Promise<string> {
    return this._exec(this.provider.album(id))
  }

  async artist(id: string | number, limit = 50): Promise<string> {
    return this._exec(this.provider.artist(id, limit))
  }

  async playlist(id: string | number): Promise<string> {
    return this._exec(this.provider.playlist(id))
  }

  async url(id: string | number, bitrate = 320): Promise<string> {
    this.temp.br = bitrate
    return this._exec(this.provider.url(id, bitrate))
  }

  async lyric(id: string | number): Promise<string> {
    return this._exec(this.provider.lyric(id))
  }

  async pic(id: string | number, size = 300): Promise<string> {
    return this.provider.pic(id, size)
  }
}

function sanitizeHeaders(input: Record<string, string>): Record<string, string> {
  const output: Record<string, string> = {}
  for (const [key, value] of Object.entries(input)) {
    if (FORBIDDEN_HEADERS.has(key.toLowerCase())) continue
    output[key] = value
  }
  return output
}

function hasHeader(headers: Record<string, string>, name: string): boolean {
  return Object.keys(headers).some(key => key.toLowerCase() === name)
}
