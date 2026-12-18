import { BaseProvider } from '../base.ts'
import type { MetingContext, MetingRequest, MetingTrack } from '../types.ts'
import { fromBase64 } from '../crypto.ts'

const QUALITY = [
  ['size_flac', 999, 'F000', 'flac'],
  ['size_320mp3', 320, 'M800', 'mp3'],
  ['size_192aac', 192, 'C600', 'm4a'],
  ['size_128mp3', 128, 'M500', 'mp3'],
  ['size_96aac', 96, 'C400', 'm4a'],
  ['size_48aac', 48, 'C200', 'm4a'],
  ['size_24aac', 24, 'C100', 'm4a']
] as const

export class TencentProvider extends BaseProvider {
  readonly name = 'tencent' as const

  constructor(meting: MetingContext) {
    super(meting)
  }

  getHeaders(): Record<string, string> {
    return {
      Referer: 'https://y.qq.com',
      Cookie: 'pgv_pvi=22038528; pgv_si=s3156287488; pgv_pvid=5535248600; yplayer_open=1; ts_last=y.qq.com/portal/player.html; ts_uid=4847550686; yq_index=0; qqmusic_fromtag=66; player_exist=1',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      Accept: '*/*',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      'Content-Type': 'application/x-www-form-urlencoded'
    }
  }

  search(keyword: string, options: Record<string, any> = {}): MetingRequest {
    return {
      method: 'GET',
      url: 'https://c.y.qq.com/soso/fcgi-bin/search_for_qq_cp',
      body: { format: 'json', p: options.page || 1, n: options.limit || 30, w: keyword },
      format: 'data.song.list'
    }
  }

  song(id: string | number): MetingRequest {
    return {
      method: 'GET',
      url: 'https://c.y.qq.com/v8/fcg-bin/fcg_play_single_song.fcg',
      body: { songmid: id, platform: 'yqq', format: 'json' },
      format: 'data'
    }
  }

  album(id: string | number): MetingRequest {
    return {
      method: 'GET',
      url: 'https://c.y.qq.com/v8/fcg-bin/fcg_v8_album_detail_cp.fcg',
      body: { albummid: id, platform: 'mac', format: 'json', newsong: 1 },
      format: 'data.getSongInfo'
    }
  }

  artist(id: string | number, limit = 50): MetingRequest {
    return {
      method: 'GET',
      url: 'https://c.y.qq.com/v8/fcg-bin/fcg_v8_singer_track_cp.fcg',
      body: { singermid: id, begin: 0, num: limit, order: 'listen', platform: 'mac', newsong: 1 },
      format: 'data.list'
    }
  }

  playlist(id: string | number): MetingRequest {
    return {
      method: 'GET',
      url: 'https://c.y.qq.com/v8/fcg-bin/fcg_v8_playlist_cp.fcg',
      body: { id, format: 'json', newsong: 1, platform: 'jqspaframe.json' },
      format: 'data.cdlist.0.songlist'
    }
  }

  url(id: string | number, _bitrate = 320): MetingRequest {
    return {
      method: 'GET',
      url: 'https://c.y.qq.com/v8/fcg-bin/fcg_play_single_song.fcg',
      body: { songmid: id, platform: 'yqq', format: 'json' },
      decode: 'tencent_url'
    }
  }

  lyric(id: string | number): MetingRequest {
    return {
      method: 'GET',
      url: 'https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg',
      body: { songmid: id, g_tk: '5381' },
      decode: 'tencent_lyric'
    }
  }

  async pic(id: string | number, size = 300): Promise<string> {
    const url = `https://y.gtimg.cn/music/photo_new/T002R${size}x${size}M000${id}.jpg?max_age=2592000`
    return JSON.stringify({ url })
  }

  format(track: any): MetingTrack {
    const data = track.musicData || track
    const mid = data.songmid || data.mid
    const album = data.album && data.album.title !== undefined ? data.album.title : data.albumname
    const result: MetingTrack = {
      id: mid,
      name: data.songname || data.name,
      artist: [],
      album: String(album || '').trim(),
      pic_id: (data.album && data.album.mid) || data.albummid,
      url_id: mid,
      lyric_id: mid,
      source: 'tencent'
    }
    for (const singer of data.singer || []) result.artist.push(singer.name)
    return result
  }

  protected async handleDecode(type: string, value: string): Promise<string> {
    if (type === 'tencent_url') return this.urlDecode(value)
    if (type === 'tencent_lyric') return this.lyricDecode(value)
    return value
  }

  async urlDecode(value: string): Promise<string> {
    const parsed = JSON.parse(value)
    const guid = Math.floor(Math.random() * 1e10)
    const cookie = this.meting.header.Cookie || ''
    const uin = cookie.match(/uin=(\d+)/)?.[1] || '0'
    const payload = {
      req_0: {
        module: 'vkey.GetVkeyServer',
        method: 'CgiGetVkey',
        param: {
          guid: String(guid),
          songmid: [] as string[],
          filename: [] as string[],
          songtype: [] as number[],
          uin,
          loginflag: 1,
          platform: '20'
        }
      }
    }
    for (const [sizeKey, _bitrate, prefix, ext] of QUALITY) {
      payload.req_0.param.songmid.push(parsed.data[0].mid)
      payload.req_0.param.filename.push(`${prefix}${parsed.data[0].file.media_mid}.${ext}`)
      payload.req_0.param.songtype.push(parsed.data[0].type)
    }
    const request: MetingRequest = {
      method: 'GET',
      url: 'https://u.y.qq.com/cgi-bin/musicu.fcg',
      body: { format: 'json', platform: 'yqq.json', needNewCode: 0, data: JSON.stringify(payload) }
    }
    const response = JSON.parse(await this.meting._exec(request))
    const info = response?.req_0?.data?.midurlinfo || []
    for (let i = 0; i < QUALITY.length; i++) {
      const [sizeKey, bitrate, prefix, ext] = QUALITY[i]
      if (parsed.data[0].file[sizeKey] && bitrate <= this.meting.temp.br && info[i]?.vkey) {
        return JSON.stringify({
          url: response.req_0.data.sip[0] + info[i].purl,
          size: parsed.data[0].file[sizeKey],
          br: bitrate
        })
      }
    }
    return JSON.stringify({ url: '', size: 0, br: -1 })
  }

  lyricDecode(value: string): string {
    const text = value.trim()
    const start = text.indexOf('(')
    const end = text.lastIndexOf(')')
    const json = start >= 0 && end > start ? text.slice(start + 1, end) : text
    const parsed = JSON.parse(json)
    return JSON.stringify({
      lyric: parsed.lyric ? decodeHtmlEntities(decodeBase64(parsed.lyric)) : '',
      tlyric: parsed.trans ? decodeHtmlEntities(decodeBase64(parsed.trans)) : ''
    })
  }
}

function decodeBase64(value: string): string {
  return new TextDecoder().decode(fromBase64(value))
}

function decodeHtmlEntities(value: string): string {
  if (!value) return value
  const entities: Record<string, string> = {
    '&apos;': "'",
    '&quot;': '"',
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&nbsp;': ' '
  }
  let output = value
  for (const [entity, char] of Object.entries(entities)) {
    output = output.split(entity).join(char)
  }
  return output
    .replace(/&#(\d+);/g, (_match, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, code) => String.fromCharCode(parseInt(code, 16)))
}
