import { toHex, utf8 } from '../core/crypto.ts'

const keyCache = new Map<string, Promise<CryptoKey>>()

function getKey(secret: string): Promise<CryptoKey> {
  let key = keyCache.get(secret)
  if (!key) {
    key = crypto.subtle.importKey('raw', utf8(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'])
    keyCache.set(secret, key)
  }
  return key
}

/**
 * 与原项目一致：token = HMAC-SHA1(secret, server + type + id) 的十六进制小写形式。
 */
export async function signToken(
  secret: string,
  server: string,
  type: string,
  id: string | number
): Promise<string> {
  const key = await getKey(secret)
  const signature = await crypto.subtle.sign('HMAC', key, utf8(`${server}${type}${id}`))
  return toHex(new Uint8Array(signature))
}

export async function verifyToken(
  secret: string,
  server: string,
  type: string,
  id: string | number,
  token: string
): Promise<boolean> {
  const expected = await signToken(secret, server, type, id)
  if (expected.length !== token.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i)
  return diff === 0
}
