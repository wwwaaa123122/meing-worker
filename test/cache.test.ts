import test from 'node:test'
import assert from 'node:assert/strict'
import type { Env } from '../src/config.ts'
import {
  cacheKey,
  clearMemoryCache,
  readCache,
  readThroughCache,
  writeCache
} from '../src/utils/cache.ts'

function makeKv() {
  const store = new Map<string, string>()
  const kv = {
    async get(key: string, type?: string) {
      const raw = store.get(key)
      if (raw === undefined) return null
      return type === 'json' ? JSON.parse(raw) : raw
    },
    async put(key: string, value: string) {
      store.set(key, value)
    }
  }
  return { kv: kv as unknown as KVNamespace, store }
}

test('writeCache 覆盖已有 key 不会额外淘汰其他缓存', async () => {
  clearMemoryCache()
  const env = {} as Env
  // 填满上限，再把最后写入的 key 更新一次
  for (let i = 0; i < 500; i++) await writeCache(env, `k${i}`, i, 60)
  await writeCache(env, 'k499', 999, 60)
  // 覆盖 k499 不应淘汰最旧的 k0
  assert.equal(await readCache(env, 'k0'), 0)
  assert.equal(await readCache(env, 'k499'), 999)
})

test('readCache 命中会刷新 LRU 顺序', async () => {
  clearMemoryCache()
  const env = {} as Env
  for (let i = 0; i < 500; i++) await writeCache(env, `k${i}`, i, 60)
  // 访问最旧的 k0，使其变为最新；随后写入新 key 应淘汰 k1 而不是 k0
  assert.equal(await readCache(env, 'k0'), 0)
  await writeCache(env, 'new', 'v', 60)
  assert.equal(await readCache(env, 'k0'), 0)
  assert.equal(await readCache(env, 'k1'), undefined)
})

test('readThroughCache 并发未命中只回源一次', async () => {
  clearMemoryCache()
  const env = {} as Env
  let calls = 0
  let release!: () => void
  const gate = new Promise<void>(resolve => {
    release = resolve
  })
  const loader = async () => {
    calls++
    await gate
    return [{ id: 1 }]
  }

  const key = cacheKey('netease', 'search', 'jay')
  const p1 = readThroughCache(env, key, 60, loader)
  const p2 = readThroughCache(env, key, 60, loader)
  const p3 = readThroughCache(env, key, 60, loader)
  release()
  const results = await Promise.all([p1, p2, p3])
  assert.equal(calls, 1)
  assert.deepEqual(results.map(r => r.value), [[{ id: 1 }], [{ id: 1 }], [{ id: 1 }]])
  assert.equal(results.filter(r => !r.hit).length, 1)
  // 之后普通读取直接命中缓存
  assert.deepEqual(await readCache(env, key), [{ id: 1 }])
})

test('readThroughCache：空结果不写缓存，loader 抛错可重试', async () => {
  clearMemoryCache()
  const env = {} as Env
  const key = cacheKey('netease', 'search', 'empty')
  let calls = 0
  const empty = await readThroughCache(env, key, 60, async () => {
    calls++
    return []
  }, value => value.length > 0)
  assert.deepEqual(empty.value, [])
  assert.equal(await readCache(env, key), undefined)

  let shouldFail = true
  const retryKey = cacheKey('netease', 'search', 'retry')
  await assert.rejects(
    readThroughCache(env, retryKey, 60, async () => {
      if (shouldFail) throw new Error('boom')
      return [1]
    })
  )
  shouldFail = false
  const retried = await readThroughCache(env, retryKey, 60, async () => [1])
  assert.deepEqual(retried.value, [1])
  assert.equal(calls, 1)
})

test('KV 二级缓存：内存未命中时从 KV 读取并回填', async () => {
  clearMemoryCache()
  const { kv, store } = makeKv()
  const env = { METING_KV: kv } as unknown as Env
  const key = cacheKey('tencent', 'song', '42')
  store.set(key, JSON.stringify([{ name: 'song' }]))
  const loader = async () => {
    throw new Error('should not hit upstream')
  }
  const res = await readThroughCache(env, key, 60, loader)
  assert.deepEqual(res.value, [{ name: 'song' }])
  assert.equal(res.hit, true)
})
