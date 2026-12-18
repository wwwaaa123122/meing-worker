declare module '@meting/core' {
  export default class Meting {
    constructor(server?: string)
    provider: any
    header: Record<string, string>
    raw: string
    info: unknown
    format(flag?: boolean): this
    cookie(value: string): this
    _exec(request: unknown): Promise<string>
    _curl(url: string, body?: unknown): Promise<this>
    search(keyword: string, options?: Record<string, unknown>): Promise<string>
    song(id: string | number): Promise<string>
    album(id: string | number): Promise<string>
    artist(id: string | number, limit?: number): Promise<string>
    playlist(id: string | number): Promise<string>
    url(id: string | number, bitrate?: number): Promise<string>
    lyric(id: string | number): Promise<string>
    pic(id: string | number, size?: number): Promise<string>
  }
}
