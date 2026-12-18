import { BaseProvider } from '../base.ts'
import type { MetingContext, MetingRequest, MetingTrack } from '../types.ts'

export class KuwoProvider extends BaseProvider {
  readonly name = 'kuwo' as const

  constructor(meting: MetingContext) {
    super(meting)
  }

  getHeaders(): Record<string, string> {
    return {
      Cookie: 'Hm_lvt_cdb524f42f0ce19b169a8071123a4797=1623339177,1623339183; _ga=GA1.2.1195980605.1579367081; Hm_lpvt_cdb524f42f0ce19b169a8071123a4797=1623339982; kw_token=3E7JFQ7MRPL; _gid=GA1.2.747985028.1623339179; _gat=1',
      csrf: '3E7JFQ7MRPL',
      Referer: 'https://www.kuwo.cn/',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      Accept: 'application/json, text/plain, */*'
    }
  }

  search(keyword: string, options: Record<string, any> = {}): MetingRequest {
    return {
      method: 'GET',
      url: 'https://www.kuwo.cn/api/www/search/searchMusicBykeyWord',
      body: { key: keyword, pn: options.page || 1, rn: options.limit || 30, httpsStatus: 1 },
      format: 'data.list'
    }
  }

  song(id: string | number): MetingRequest {
    return {
      method: 'GET',
      url: 'https://www.kuwo.cn/api/www/music/musicInfo',
      body: { mid: id, httpsStatus: 1 },
      format: 'data'
    }
  }

  album(id: string | number): MetingRequest {
    return {
      method: 'GET',
      url: 'https://www.kuwo.cn/api/www/album/albumInfo',
      body: { albumId: id, pn: 1, rn: 1000, httpsStatus: 1 },
      format: 'data.musicList'
    }
  }

  artist(id: string | number, limit = 50): MetingRequest {
    return {
      method: 'GET',
      url: 'https://www.kuwo.cn/api/www/artist/artistMusic',
      body: { artistid: id, pn: 1, rn: limit, httpsStatus: 1 },
      format: 'data.list'
    }
  }

  playlist(id: string | number): MetingRequest {
    return {
      method: 'GET',
      url: 'https://www.kuwo.cn/api/www/playlist/playListInfo',
      body: { pid: id, pn: 1, rn: 1000, httpsStatus: 1 },
      format: 'data.musicList'
    }
  }

  url(id: string | number, _bitrate = 320): MetingRequest {
    return {
      method: 'GET',
      url: 'https://www.kuwo.cn/api/v1/www/music/playUrl',
      body: { mid: id, type: 'music', httpsStatus: 1 },
      decode: 'kuwo_url'
    }
  }

  lyric(id: string | number): MetingRequest {
    return {
      method: 'GET',
      url: 'https://m.kuwo.cn/newh5/singles/songinfoandlrc',
      body: { musicId: id, httpsStatus: 1 },
      decode: 'kuwo_lyric'
    }
  }

  async pic(id: string | number, _size = 300): Promise<string> {
    const previous = this.meting.isFormat
    const raw = await this.meting.format(false).song(id)
    this.meting.isFormat = previous
    const data = JSON.parse(raw).data
    return JSON.stringify({ url: data.pic || data.albumpic })
  }

  format(track: any): MetingTrack {
    return {
      id: track.rid,
      name: track.name,
      artist: track.artist ? String(track.artist).split('&') : [],
      album: track.album || '',
      pic_id: track.rid,
      url_id: track.rid,
      lyric_id: track.rid,
      source: 'kuwo'
    }
  }

  protected async handleDecode(type: string, value: string): Promise<string> {
    if (type === 'kuwo_url') return this.urlDecode(value)
    if (type === 'kuwo_lyric') return this.lyricDecode(value)
    return value
  }

  urlDecode(value: string): string {
    const parsed = JSON.parse(value)
    if (parsed.code === 200 && parsed.data?.url) {
      return JSON.stringify({ url: parsed.data.url, br: 128 })
    }
    return JSON.stringify({ url: '', br: -1 })
  }

  lyricDecode(value: string): string {
    const parsed = JSON.parse(value)
    let lyric = ''
    if (parsed.data?.lrclist?.length) {
      for (const line of parsed.data.lrclist) {
        const time = parseFloat(line.time)
        const minute = Math.floor(time / 60).toString().padStart(2, '0')
        const second = Math.floor(time % 60).toString().padStart(2, '0')
        const centisecond = ((time % 1) * 100).toFixed(0).padStart(2, '0')
        lyric += `[${minute}:${second}.${centisecond}]${line.lineLyric}\n`
      }
    }
    return JSON.stringify({ lyric, tlyric: '' })
  }
}
