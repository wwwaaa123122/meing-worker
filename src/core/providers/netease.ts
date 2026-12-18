import { BaseProvider } from '../base.ts'
import type { MetingContext, MetingRequest, MetingTrack } from '../types.ts'
import { aesEncryptEcb, latin1, md5, randomHex, toBase64, toHex, utf8 } from '../crypto.ts'

const EAPI_KEY = 'e82ckenh8dichen8'
const PIC_KEY = '3go8&$8*3*3h0k(2)2'

export class NeteaseProvider extends BaseProvider {
  readonly name = 'netease' as const

  constructor(meting: MetingContext) {
    super(meting)
  }

  getHeaders(): Record<string, string> {
    const requestId = `${Date.now()}_${Math.floor(1000 * Math.random()).toString().padStart(4, '0')}`
    return {
      Referer: 'https://music.163.com',
      Cookie: `osver=android; appver=8.7.01; os=android; deviceId=${randomHex(32).toUpperCase()}; channel=netease; requestId=${requestId}; __remember_me=true`,
      'User-Agent': 'Mozilla/5.0 (Linux; Android 11; M2007J3SC Build/RKQ1.200826.002; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/77.0.3865.120 MQQBrowser/6.2 TBS/045714 Mobile Safari/537.36 NeteaseMusic/8.7.01',
      Accept: '*/*',
      'Accept-Language': 'zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7',
      'Content-Type': 'application/x-www-form-urlencoded'
    }
  }

  search(keyword: string, options: Record<string, any> = {}): MetingRequest {
    return {
      method: 'POST',
      url: 'https://music.163.com/api/cloudsearch/pc',
      body: {
        s: keyword,
        type: options.type || 1,
        limit: options.limit || 30,
        total: 'true',
        offset: options.page && options.limit ? (options.page - 1) * options.limit : 0
      },
      encode: 'netease_eapi',
      format: 'result.songs'
    }
  }

  song(id: string | number): MetingRequest {
    return {
      method: 'POST',
      url: 'https://music.163.com/api/v3/song/detail/',
      body: { c: `[{"id":${id},"v":0}]` },
      encode: 'netease_eapi',
      format: 'songs'
    }
  }

  album(id: string | number): MetingRequest {
    return {
      method: 'POST',
      url: `https://music.163.com/api/v1/album/${id}`,
      body: { total: 'true', offset: '0', id, limit: '1000', ext: 'true', private_cloud: 'true' },
      encode: 'netease_eapi',
      format: 'songs'
    }
  }

  artist(id: string | number, limit = 50): MetingRequest {
    return {
      method: 'POST',
      url: `https://music.163.com/api/v1/artist/${id}`,
      body: { ext: 'true', private_cloud: 'true', top: limit, id },
      encode: 'netease_eapi',
      format: 'hotSongs'
    }
  }

  playlist(id: string | number): MetingRequest {
    return {
      method: 'POST',
      url: 'https://music.163.com/api/v6/playlist/detail',
      body: { s: '0', id, n: '1000', t: '0' },
      encode: 'netease_eapi',
      format: 'playlist.tracks'
    }
  }

  url(id: string | number, bitrate = 320): MetingRequest {
    return {
      method: 'POST',
      url: 'https://music.163.com/api/song/enhance/player/url',
      body: { ids: [id], br: bitrate * 1000 },
      encode: 'netease_eapi',
      decode: 'netease_url'
    }
  }

  lyric(id: string | number): MetingRequest {
    return {
      method: 'POST',
      url: 'https://music.163.com/api/song/lyric',
      body: { id, os: 'linux', lv: -1, kv: -1, tv: -1 },
      encode: 'netease_eapi',
      decode: 'netease_lyric'
    }
  }

  async pic(id: string | number, size = 300): Promise<string> {
    const url = `https://p3.music.126.net/${encryptId(id)}/${id}.jpg?param=${size}y${size}`
    return JSON.stringify({ url })
  }

  format(track: any): MetingTrack {
    const album = track.al || {}
    const result: MetingTrack = {
      id: track.id,
      name: track.name,
      artist: [],
      album: album.name,
      pic_id: album.pic_str || album.pic,
      url_id: track.id,
      lyric_id: track.id,
      source: 'netease'
    }
    if (album.picUrl) {
      const match = String(album.picUrl).match(/\/(\d+)\./)
      if (match) result.pic_id = match[1]
    }
    for (const artist of track.ar || []) result.artist.push(artist.name)
    return result
  }

  protected async handleEncode(request: MetingRequest): Promise<MetingRequest> {
    if (request.encode !== 'netease_eapi') return request
    const payload = JSON.stringify(request.body)
    const path = request.url.replace(/https?:\/\/[^/]+/, '')
    const digest = toHex(md5(`nobody${path}use${payload}md5forencrypt`))
    const text = `${path}-36cd479b6b5-${payload}-36cd479b6b5-${digest}`
    const encrypted = aesEncryptEcb(utf8(text), utf8(EAPI_KEY))
    request.url = request.url.replace('/api/', '/eapi/')
    request.body = { params: toHex(encrypted).toUpperCase() }
    return request
  }

  urlDecode(value: string): string {
    const parsed = JSON.parse(value)
    const item = parsed?.data?.[0]
    if (!item) return JSON.stringify({ url: '', size: 0, br: -1 })
    if (item.uf?.url) item.url = item.uf.url
    const result = item.url
      ? { url: item.url, size: item.size, br: item.br / 1000 }
      : { url: '', size: 0, br: -1 }
    return JSON.stringify(result)
  }

  lyricDecode(value: string): string {
    const parsed = JSON.parse(value)
    return JSON.stringify({
      lyric: parsed?.lrc?.lyric || '',
      tlyric: parsed?.tlyric?.lyric || ''
    })
  }
}

function encryptId(id: string | number): string {
  const key = latin1(PIC_KEY)
  const text = latin1(String(id))
  const xored = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) xored[i] = text[i] ^ key[i % key.length]
  return toBase64(md5(xored)).replace(/\//g, '_').replace(/\+/g, '-')
}
