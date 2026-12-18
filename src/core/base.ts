import type { MetingContext, MetingRequest, MetingTrack, Server } from './types.ts'

/**
 * 平台 provider 基类：负责请求构造、加解密、字段裁剪与统一格式化。
 * 移植自 @meting/core 1.6.2 的 base 类，去掉 Node.js 依赖。
 */
export abstract class BaseProvider {
  abstract readonly name: Server
  protected meting: MetingContext

  constructor(meting: MetingContext) {
    this.meting = meting
  }

  getHeaders(): Record<string, string> {
    return {}
  }

  search(_keyword: string, _options?: Record<string, unknown>): MetingRequest {
    throw new Error(`${this.name} provider must implement search method`)
  }

  song(_id: string | number): MetingRequest {
    throw new Error(`${this.name} provider must implement song method`)
  }

  album(_id: string | number): MetingRequest {
    throw new Error(`${this.name} provider must implement album method`)
  }

  artist(_id: string | number, _limit?: number): MetingRequest {
    throw new Error(`${this.name} provider must implement artist method`)
  }

  playlist(_id: string | number): MetingRequest {
    throw new Error(`${this.name} provider must implement playlist method`)
  }

  url(_id: string | number, _bitrate?: number): MetingRequest {
    throw new Error(`${this.name} provider must implement url method`)
  }

  lyric(_id: string | number): MetingRequest {
    throw new Error(`${this.name} provider must implement lyric method`)
  }

  async pic(_id: string | number, _size?: number): Promise<string> {
    throw new Error(`${this.name} provider must implement pic method`)
  }

  format(_track: any): MetingTrack {
    throw new Error(`${this.name} provider must implement format method`)
  }

  urlDecode(value: string): string | Promise<string> {
    return value
  }

  lyricDecode(value: string): string | Promise<string> {
    return value
  }

  async executeRequest(request: MetingRequest, meting: MetingContext): Promise<string> {
    let req = request
    if (req.encode) req = await this.handleEncode(req)

    if (req.method === 'GET' && req.body) {
      const query = toSearchParams(req.body)
      req.url += (req.url.includes('?') ? '&' : '?') + query
      req.body = null
    }

    await meting._curl(req.url, req.body ?? null)
    if (!meting.isFormat) return meting.raw

    let raw = meting.raw
    if (req.decode) raw = await this.handleDecode(req.decode, raw)
    if ('format' in req) raw = this.cleanData(raw, req.format, meting)
    return raw
  }

  protected async handleEncode(request: MetingRequest): Promise<MetingRequest> {
    return request
  }

  protected async handleDecode(type: string, value: string): Promise<string> {
    if (type.includes('url')) return this.urlDecode(value)
    if (type.includes('lyric')) return this.lyricDecode(value)
    return value
  }

  protected cleanData(raw: string, format: string | undefined, _meting: MetingContext): string {
    let data: any
    try {
      data = JSON.parse(raw)
    } catch {
      return JSON.stringify([])
    }

    if (format) data = this.pickupData(data, format)
    if (!Array.isArray(data)) data = typeof data === 'object' && data !== null ? [data] : []
    if (!Array.isArray(data)) return JSON.stringify([])

    if (typeof this.format === 'function') {
      return JSON.stringify(data.map(item => this.format(item)))
    }
    return JSON.stringify(data)
  }

  protected pickupData(data: any, path: string): any {
    let current = data
    for (const key of path.split('.')) {
      if (!current || typeof current !== 'object' || !(key in current)) return {}
      current = current[key]
    }
    return current
  }
}

export function toSearchParams(body: Record<string, unknown> | string): string {
  if (typeof body === 'string') return body
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(body)) {
    params.append(key, value === null || value === undefined ? '' : String(value))
  }
  return params.toString()
}
