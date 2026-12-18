import test from 'node:test'
import assert from 'node:assert/strict'
import CoreMeting from '@meting/core'
import { Meting } from '../src/core/meting.ts'
import type { Server } from '../src/core/types.ts'

const SERVERS: Server[] = ['netease', 'tencent', 'kugou', 'baidu', 'kuwo']
const REQUESTS = ['search', 'song', 'album', 'artist', 'playlist', 'url', 'lyric'] as const
const IDS: Record<string, string> = {
  search: '周杰伦',
  song: '123456',
  album: '123456',
  artist: '123456',
  playlist: '123456',
  url: '123456',
  lyric: '123456'
}

function normalize(request: any) {
  return {
    method: request.method,
    url: request.url.replace(/^https?:/, '//'),
    body: request.body,
    encode: request.encode,
    decode: request.decode,
    format: request.format
  }
}

for (const server of SERVERS) {
  test(`${server} 请求构造与 @meting/core 一致`, async () => {
    const upstream = new CoreMeting(server)
    const ours = new Meting(server)

    for (const type of REQUESTS) {
      const expected = (upstream.provider as any)[type](IDS[type])
      const actual = (ours.provider as any)[type](IDS[type])

      if (server === 'netease') {
        // eapi 加密结果必须逐字节一致
        const expectedEncoded = await (upstream.provider as any).handleEncode(expected)
        const actualEncoded = await (ours.provider as any).handleEncode(actual)
        assert.deepEqual(normalize(actualEncoded), normalize(expectedEncoded), `${server}/${type}`)
      } else {
        assert.deepEqual(normalize(actual), normalize(expected), `${server}/${type}`)
      }
    }
  })
}

test('netease / tencent 封面地址与上游实现一致', async () => {
  for (const server of ['netease', 'tencent'] as Server[]) {
    const upstream = new CoreMeting(server)
    const ours = new Meting(server)
    assert.deepEqual(
      JSON.parse(await (ours.provider as any).pic('abc123', 300)),
      JSON.parse(await (upstream.provider as any).pic('abc123', 300))
    )
  }
})

test('baidu AES 参数可用 node:crypto 解密', async () => {
  const { createDecipheriv } = await import('node:crypto')
  const meting = new Meting('baidu')
  const request: any = (meting.provider as any).url('98765')
  const encoded: any = await (meting.provider as any).handleEncode(request)
  const decipher = createDecipheriv(
    'aes-128-cbc',
    Buffer.from('DBEECF8C50FD160E'),
    Buffer.from('1231021386755796')
  )
  const plain = Buffer.concat([
    decipher.update(Buffer.from(encoded.body.e, 'base64')),
    decipher.final()
  ]).toString()
  assert.match(plain, /^songid=98765&ts=\d+$/)
})
