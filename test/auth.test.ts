import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { signToken, verifyToken } from '../src/utils/auth.ts'

test('HMAC-SHA1 token 与原项目算法一致', async () => {
  const expected = createHmac('sha1', 'token')
    .update('neteaseurl123456')
    .digest('hex')
  assert.equal(await signToken('token', 'netease', 'url', '123456'), expected)
})

test('verifyToken 接受正确 token 并拒绝错误 token', async () => {
  const token = await signToken('s3cret', 'kugou', 'lrc', 'abc')
  assert.equal(await verifyToken('s3cret', 'kugou', 'lrc', 'abc', token), true)
  assert.equal(await verifyToken('s3cret', 'kugou', 'lrc', 'abc', `${token}0`), false)
  assert.equal(await verifyToken('s3cret', 'kugou', 'lrc', 'abd', token), false)
})
