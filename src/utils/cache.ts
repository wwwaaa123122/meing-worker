import type { Env } from '../config.ts'

interface CacheEntry {
  value: unknown
  expires: number
}

const MAX_ENTRIES = 500
const memory = new Map<string, CacheEntry>()
/** 同 isolate 内的回源单飞：相同 key 的并发未命中只请求一次上游 */
const inflight = new Map<string, Promise<unknown>>()

export function cacheKey(server: string, type: string, id: string): string {
  return `meting:v1:${server}:${type}:${id}`
}

function memoryGet(key: string): unknown | undefined {
  const entry = memory.get(key)
  if (!entry) return undefined
  if (entry.expires <= Date.now()) {
    memory.delete(key)
    return undefined
  }
  // 命中后刷新 LRU 顺序
  memory.delete(key)
  memory.set(key, entry)
  return entry.value
}

function memorySet(key: string, value: unknown, ttlSeconds: number): void {
  // 覆盖已有 key 时先删除，避免把最旧的其他 key 误淘汰，并刷新 LRU 位置
  if (memory.has(key)) {
    memory.delete(key)
  } else if (memory.size >= MAX_ENTRIES) {
    const oldest = memory.keys().next().value
    if (oldest !== undefined) memory.delete(oldest)
  }
  memory.set(key, { value, expires: Date.now() + ttlSeconds * 1000 })
}

async function readKv(env: Env, key: string): Promise<unknown | undefined> {
  if (!env.METING_KV) return undefined
  try {
    const value = await env.METING_KV.get(key, 'json')
    if (value !== null && value !== undefined) {
      memorySet(key, value, 60)
      return value
    }
  } catch {
    // KV 故障时降级为纯内存缓存
  }
  return undefined
}

export async function readCache(env: Env, key: string): Promise<unknown | undefined> {
  const local = memoryGet(key)
  if (local !== undefined) return local
  return readKv(env, key)
}

export async function writeCache(
  env: Env,
  key: string,
  value: unknown,
  ttlSeconds: number
): Promise<void> {
  memorySet(key, value, ttlSeconds)

  if (env.METING_KV) {
    try {
      await env.METING_KV.put(key, JSON.stringify(value), {
        expirationTtl: Math.max(60, ttlSeconds)
      })
    } catch {
      // 忽略 KV 写入失败，内存缓存仍然生效
    }
  }
}

export interface ReadThroughResult<T> {
  value: T
  /** 来自内存/KV 缓存，或由同一 isolate 内另一个并发请求的回源结果共享 */
  hit: boolean
}

/**
 * 读缓存 → 未命中回源 → 可缓存时写回。
 * - 并发同 key 未命中共享同一个 loader Promise（避免缓存击穿/惊群）
 * - loader 抛错不写缓存，且失败 Promise 会从 inflight 清除，下一次请求可重试
 * - cacheable 返回 false 的空结果不写缓存（避免把上游临时失败放大成 TTL 长缓存）
 */
export async function readThroughCache<T>(
  env: Env,
  key: string,
  ttlSeconds: number,
  loader: () => Promise<T>,
  cacheable: (value: T) => boolean = () => true
): Promise<ReadThroughResult<T>> {
  const cached = await readCache(env, key)
  if (cached !== undefined) return { value: cached as T, hit: true }

  const pending = inflight.get(key)
  if (pending) return { value: (await pending) as T, hit: true }

  const task = (async () => {
    const value = await loader()
    if (cacheable(value)) await writeCache(env, key, value, ttlSeconds)
    return value
  })()
  inflight.set(key, task)
  try {
    return { value: await task, hit: false }
  } finally {
    if (inflight.get(key) === task) inflight.delete(key)
  }
}

/** 仅用于测试 */
export function clearMemoryCache(): void {
  memory.clear()
  inflight.clear()
}
