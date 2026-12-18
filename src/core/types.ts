export type Server = 'netease' | 'tencent' | 'kugou' | 'baidu' | 'kuwo'

export interface MetingTrack {
  id: string | number
  name: string
  artist: string[]
  album: string
  pic_id: string
  url_id: string
  lyric_id: string
  source: Server
}

export interface MetingRequest {
  method: 'GET' | 'POST'
  url: string
  body?: Record<string, unknown> | string | null
  encode?: string
  decode?: string
  format?: string
}

export interface HttpResponseInfo {
  statusCode: number
  headers: Record<string, string>
}

export interface MetingContext {
  header: Record<string, string>
  temp: { br: number }
  isFormat: boolean
  format(flag?: boolean): MetingContext
  raw: string
  _exec(request: MetingRequest): Promise<string>
  _curl(url: string, body?: Record<string, unknown> | string | null): Promise<unknown>
  song(id: string | number): Promise<string>
}
