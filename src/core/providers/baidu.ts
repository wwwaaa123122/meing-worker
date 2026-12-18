import { BaseProvider } from '../base.ts'
import type { MetingContext, MetingRequest, MetingTrack } from '../types.ts'
import { aesEncryptCbc, randomHex, toBase64, utf8 } from '../crypto.ts'

const AES_KEY = 'DBEECF8C50FD160E'
const AES_IV = '1231021386755796'

export class BaiduProvider extends BaseProvider {
  readonly name = 'baidu' as const

  constructor(meting: MetingContext) {
    super(meting)
  }

  getHeaders(): Record<string, string> {
    return {
      Cookie: `BAIDUID=${randomHex(32)}:FG=1`,
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_13_6) AppleWebKit/537.36 (KHTML, like Gecko) baidu-music/1.2.1 Chrome/66.0.3359.181 Electron/3.0.5 Safari/537.36',
      Accept: '*/*',
      'Content-Type': 'application/json;charset=UTF-8',
      'Accept-Language': 'zh-CN'
    }
  }

  search(keyword: string, options: Record<string, any> = {}): MetingRequest {
    return {
      method: 'GET',
      url: 'http://musicapi.taihe.com/v1/restserver/ting',
      body: {
        from: 'qianqianmini',
        method: 'baidu.ting.search.merge',
        isNew: 1,
        platform: 'darwin',
        page_no: options.page || 1,
        query: keyword,
        version: '11.2.1',
        page_size: options.limit || 30
      },
      format: 'result.song_info.song_list'
    }
  }

  song(id: string | number): MetingRequest {
    return {
      method: 'GET',
      url: 'http://musicapi.taihe.com/v1/restserver/ting',
      body: {
        from: 'qianqianmini',
        method: 'baidu.ting.song.getInfos',
        songid: id,
        res: 1,
        platform: 'darwin',
        version: '1.0.0'
      },
      encode: 'baidu_AESCBC',
      format: 'songinfo'
    }
  }

  album(id: string | number): MetingRequest {
    return {
      method: 'GET',
      url: 'http://musicapi.taihe.com/v1/restserver/ting',
      body: {
        from: 'qianqianmini',
        method: 'baidu.ting.album.getAlbumInfo',
        album_id: id,
        platform: 'darwin',
        version: '11.2.1'
      },
      format: 'songlist'
    }
  }

  artist(id: string | number, limit = 50): MetingRequest {
    return {
      method: 'GET',
      url: 'http://musicapi.taihe.com/v1/restserver/ting',
      body: {
        from: 'qianqianmini',
        method: 'baidu.ting.artist.getSongList',
        artistid: id,
        limits: limit,
        platform: 'darwin',
        offset: 0,
        tinguid: 0,
        version: '11.2.1'
      },
      format: 'songlist'
    }
  }

  playlist(id: string | number): MetingRequest {
    return {
      method: 'GET',
      url: 'http://musicapi.taihe.com/v1/restserver/ting',
      body: {
        from: 'qianqianmini',
        method: 'baidu.ting.diy.gedanInfo',
        listid: id,
        platform: 'darwin',
        version: '11.2.1'
      },
      format: 'content'
    }
  }

  url(id: string | number, _bitrate = 320): MetingRequest {
    return {
      method: 'GET',
      url: 'http://musicapi.taihe.com/v1/restserver/ting',
      body: {
        from: 'qianqianmini',
        method: 'baidu.ting.song.getInfos',
        songid: id,
        res: 1,
        platform: 'darwin',
        version: '1.0.0'
      },
      encode: 'baidu_AESCBC',
      decode: 'baidu_url'
    }
  }

  lyric(id: string | number): MetingRequest {
    return {
      method: 'GET',
      url: 'http://musicapi.taihe.com/v1/restserver/ting',
      body: {
        from: 'qianqianmini',
        method: 'baidu.ting.song.lry',
        songid: id,
        platform: 'darwin',
        version: '1.0.0'
      },
      decode: 'baidu_lyric'
    }
  }

  async pic(id: string | number, _size = 300): Promise<string> {
    const previous = this.meting.isFormat
    const raw = await this.meting.format(false).song(id)
    this.meting.isFormat = previous
    const songinfo = JSON.parse(raw).songinfo
    return JSON.stringify({ url: songinfo.pic_radio || songinfo.pic_small })
  }

  format(track: any): MetingTrack {
    return {
      id: track.song_id,
      name: track.title,
      artist: track.author ? String(track.author).split(',') : [],
      album: track.album_title || '',
      pic_id: track.song_id,
      url_id: track.song_id,
      lyric_id: track.song_id,
      source: 'baidu'
    }
  }

  protected async handleEncode(request: MetingRequest): Promise<MetingRequest> {
    if (request.encode !== 'baidu_AESCBC') return request
    const body = request.body as Record<string, unknown>
    const plain = utf8(`songid=${body.songid}&ts=${Date.now()}`)
    const encrypted = aesEncryptCbc(plain, utf8(AES_KEY), utf8(AES_IV))
    body.e = toBase64(encrypted)
    return request
  }

  protected async handleDecode(type: string, value: string): Promise<string> {
    if (type === 'baidu_url') return this.urlDecode(value)
    if (type === 'baidu_lyric') return this.lyricDecode(value)
    return value
  }

  urlDecode(value: string): string {
    const parsed = JSON.parse(value)
    let best: { url: string; br: number } | null = null
    let bestBitrate = 0
    for (const item of parsed.songurl?.url || []) {
      if (item.file_bitrate <= this.meting.temp.br && item.file_bitrate > bestBitrate) {
        bestBitrate = item.file_bitrate
        best = { url: item.file_link, br: item.file_bitrate }
      }
    }
    return JSON.stringify(best || { url: '', br: -1 })
  }

  lyricDecode(value: string): string {
    return JSON.stringify({ lyric: JSON.parse(value).lrcContent || '', tlyric: '' })
  }
}
