import test from 'node:test'
import assert from 'node:assert/strict'
import { formatLyric } from '../src/service/lyric.ts'

test('无翻译时原样返回', () => {
  const lyric = '[00:01.00]hello\n[00:02.50]world'
  assert.equal(formatLyric(lyric, ''), lyric)
})

test('按时间轴合并原文与翻译', () => {
  const lyric = '[00:01.00]hello\n[00:02.50]world'
  const translation = '[00:01.00]你好\n[00:02.50]世界'
  assert.equal(
    formatLyric(lyric, translation),
    '[00:01.000]hello (你好)\n[00:02.500]world (世界)'
  )
})

test('翻译缺失的行保持原文', () => {
  const lyric = '[00:01.00]a\n[00:02.00]b'
  const translation = '[00:01.00]A'
  assert.equal(formatLyric(lyric, translation), '[00:01.000]a (A)\n[00:02.000]b')
})
