import { BaseProvider } from '../base.ts'
import type { MetingContext, MetingRequest, MetingTrack } from '../types.ts'
import { md5, toHex } from '../crypto.ts'

const SIGNATURE_SALT = 'NVPh5oo715z5DIWAeQlhMDsWXXQV4hwt'

export class KugouProvider extends BaseProvider {
  readonly name = 'kugou' as const

  constructor(meting: MetingContext) {
    super(meting)
  }

  getHeaders(): Record<string, string> {
    return {
      'User-Agent': 'IPhone-8990-searchSong',
      'UNI-UserAgent': 'iOS11.4-Phone8990-1009-0-WiFi'
    }
  }

  search(keyword: string, options: Record<string, any> = {}): MetingRequest {
    return {
      method: 'GET',
      url: 'http://mobilecdn.kugou.com/api/v3/search/song',
      body: {
        api_ver: 1,
        area_code: 1,
        correct: 1,
        pagesize: options.limit || 30,
        plat: 2,
        tag: 1,
        sver: 5,
        showtype: 10,
        page: options.page || 1,
        keyword,
        version: 8990
      },
      format: 'data.info'
    }
  }

  song(id: string | number): MetingRequest {
    return {
      method: 'POST',
      url: 'http://m.kugou.com/app/i/getSongInfo.php',
      body: { cmd: 'playInfo', hash: id, from: 'mkugou' },
      format: ''
    }
  }

  album(id: string | number): MetingRequest {
    return {
      method: 'GET',
      url: 'http://mobilecdn.kugou.com/api/v3/album/song',
      body: { albumid: id, area_code: 1, plat: 2, page: 1, pagesize: -1, version: 8990 },
      format: 'data.info'
    }
  }

  artist(id: string | number, limit = 50): MetingRequest {
    return {
      method: 'GET',
      url: 'http://mobilecdn.kugou.com/api/v3/singer/song',
      body: { singerid: id, area_code: 1, page: 1, plat: 0, pagesize: limit, version: 8990 },
      format: 'data.info'
    }
  }

  playlist(id: string | number): MetingRequest {
    return {
      method: 'GET',
      url: 'http://mobilecdn.kugou.com/api/v3/special/song',
      body: { specialid: id, area_code: 1, page: 1, plat: 2, pagesize: -1, version: 8990 },
      format: 'data.info'
    }
  }

  url(id: string | number, _bitrate = 320): MetingRequest {
    const cookie = parseCookie(this.meting.header.Cookie || '')
    if (cookie.t && cookie.KugooID) {
      const params: Record<string, string> = {
        srcappid: '2919',
        clientver: '20000',
        clienttime: String(Date.now()),
        mid: cookie.mid || cookie.kg_mid || '',
        uuid: cookie.uuid || cookie.mid || cookie.kg_mid || '',
        dfid: cookie.dfid || cookie.kg_dfid || '',
        appid: '1014',
        platid: '4',
        hash: String(id),
        token: cookie.t || '',
        userid: cookie.KugooID || ''
      }
      return {
        method: 'GET',
        url: buildSonginfoUrl(params),
        body: null,
        decode: 'kugou_url_new'
      }
    }
    return {
      method: 'POST',
      url: 'http://media.store.kugou.com/v1/get_res_privilege',
      body: JSON.stringify({
        relate: 1,
        userid: '0',
        vip: 0,
        appid: 1000,
        token: '',
        behavior: 'download',
        area_code: '1',
        clientver: '8990',
        resource: [{ id: 0, type: 'audio', hash: id }]
      }),
      decode: 'kugou_url_legacy'
    }
  }

  lyric(id: string | number): MetingRequest {
    return {
      method: 'GET',
      url: 'http://krcs.kugou.com/search',
      body: { keyword: '%20-%20', ver: 1, hash: id, client: 'mobi', man: 'yes' },
      decode: 'kugou_lyric'
    }
  }

  async pic(id: string | number, _size = 300): Promise<string> {
    const previous = this.meting.isFormat
    const raw = await this.meting.format(false).song(id)
    this.meting.isFormat = previous
    const data = JSON.parse(raw)
    const url = String(data.imgUrl || '').replace('{size}', '400')
    return JSON.stringify({ url })
  }

  format(track: any): MetingTrack {
    const filename = track.filename || track.fileName
    const result: MetingTrack = {
      id: track.hash,
      name: track.songName || filename,
      artist: [],
      album: track.album_name || '',
      url_id: track.encode_album_audio_id || track.hash,
      pic_id: track.hash,
      lyric_id: track.hash,
      source: 'kugou'
    }
    if (Array.isArray(track.authors)) {
      result.artist = track.authors.map((author: any) => author.author_name)
    } else if (filename) {
      const parts = String(filename).split(' - ')
      if (parts.length >= 2) {
        result.artist = parts[0].split('、')
        result.name = parts[1]
      }
    }
    return result
  }

  protected async handleDecode(type: string, value: string): Promise<string> {
    if (type === 'kugou_url_new') return this.urlDecodeNew(value)
    if (type === 'kugou_url_legacy') return this.urlDecodeLegacy(value)
    if (type === 'kugou_lyric') return this.lyricDecode(value)
    return value
  }

  private async urlDecodeNew(value: string): Promise<string> {
    try {
      const data = JSON.parse(value).data
      if (!data || !data.encode_album_audio_id) return JSON.stringify({ url: '', size: 0, br: -1 })
      const cookie = parseCookie(this.meting.header.Cookie || '')
      const params: Record<string, string> = {
        srcappid: '2919',
        clientver: '20000',
        clienttime: String(Date.now()),
        mid: cookie.mid || cookie.kg_mid || '',
        uuid: cookie.uuid || cookie.mid || cookie.kg_mid || '',
        dfid: cookie.dfid || cookie.kg_dfid || '',
        appid: '1014',
        platid: '4',
        encode_album_audio_id: data.encode_album_audio_id,
        token: cookie.t || '',
        userid: cookie.KugooID || ''
      }
      const request: MetingRequest = { method: 'GET', url: buildSonginfoUrl(params), body: null }
      const info = JSON.parse(await this.meting._exec(request)).data
      if (info) {
        return JSON.stringify({
          url: info.play_url || info.play_backup_url || '',
          size: info.filesize || 0,
          br: info.bitrate || -1
        })
      }
    } catch {
      // 落到统一空结果
    }
    return JSON.stringify({ url: '', size: 0, br: -1 })
  }

  private async urlDecodeLegacy(value: string): Promise<string> {
    try {
      const parsed = JSON.parse(value)
      let best: { url: string; size: number; br: number } | null = null
      let bestBitrate = 0
      for (const item of parsed.data[0].relate_goods) {
        const bitrate = item.info.bitrate
        if (bitrate <= this.meting.temp.br && bitrate > bestBitrate) {
          const request: MetingRequest = {
            method: 'GET',
            url: 'http://trackercdn.kugou.com/i/v2/',
            body: {
              hash: item.hash,
              key: toHex(md5(item.hash + 'kgcloudv2')),
              pid: 3,
              behavior: 'play',
              cmd: '25',
              version: 8990
            }
          }
          const response = JSON.parse(await this.meting._exec(request))
          if (response.url) {
            bestBitrate = response.bitRate / 1000
            best = {
              url: Array.isArray(response.url) ? response.url[0] : response.url,
              size: response.fileSize,
              br: response.bitRate / 1000
            }
          }
        }
      }
      if (best) return JSON.stringify(best)
    } catch {
      // 落到统一空结果
    }
    return JSON.stringify({ url: '', size: 0, br: -1 })
  }

  async lyricDecode(value: string): Promise<string> {
    const parsed = JSON.parse(value)
    if (!parsed.candidates || parsed.candidates.length === 0) {
      return JSON.stringify({ lyric: '', tlyric: '' })
    }
    const request: MetingRequest = {
      method: 'GET',
      url: 'http://lyrics.kugou.com/download',
      body: {
        charset: 'utf8',
        accesskey: parsed.candidates[0].accesskey,
        id: parsed.candidates[0].id,
        client: 'mobi',
        fmt: 'lrc',
        ver: 1
      }
    }
    const response = JSON.parse(await this.meting._exec(request))
    return JSON.stringify({
      lyric: decodeBase64(response.content || ''),
      tlyric: ''
    })
  }
}

function buildSonginfoUrl(params: Record<string, string>): string {
  const query = Object.entries(params)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&')
  return `https://wwwapi.kugou.com/play/songinfo?${query}&signature=${signature(params)}`
}

function signature(params: Record<string, string>): string {
  const raw = Object.entries(params)
    .map(([key, value]) => `${key}=${value}`)
    .join('&')
    .split('&')
    .sort()
    .join('')
  return toHex(md5(`${SIGNATURE_SALT}${raw}${SIGNATURE_SALT}`))
}

function parseCookie(value: string): Record<string, string> {
  const result: Record<string, string> = {}
  if (!value) return result
  for (const part of value.split(';')) {
    const index = part.indexOf('=')
    if (index > 0) result[part.slice(0, index).trim()] = part.slice(index + 1).trim()
  }
  return result
}

function decodeBase64(value: string): string {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}
