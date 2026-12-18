import test from 'node:test'
import assert from 'node:assert/strict'
import { createCipheriv, createHash, randomBytes } from 'node:crypto'
import {
  aesEncryptCbc,
  aesEncryptEcb,
  fromBase64,
  md5,
  toBase64,
  toHex
} from '../src/core/crypto.ts'

test('MD5 标准测试向量', () => {
  const vectors: Array<[string, string]> = [
    ['', 'd41d8cd98f00b204e9800998ecf8427e'],
    ['abc', '900150983cd24fb0d6963f7d28e17f72'],
    ['message digest', 'f96b697d7cb7938d525a2f31aaf161d0'],
    ['abcdefghijklmnopqrstuvwxyz', 'c3fcd3d76192e4007dfb496cca67e13b'],
    ['中文测试🎵', createHash('md5').update('中文测试🎵').digest('hex')]
  ]
  for (const [input, expected] of vectors) {
    assert.equal(toHex(md5(input)), expected)
  }
})

test('AES-128-ECB 标准测试向量（含 PKCS#7 填充）', () => {
  const key = Uint8Array.from(Buffer.from('000102030405060708090a0b0c0d0e0f', 'hex'))
  const plain = Uint8Array.from(Buffer.from('00112233445566778899aabbccddeeff', 'hex'))
  assert.equal(toHex(aesEncryptEcb(plain, key)), '69c4e0d86a7b0430d8cdb78070b4c55a954f64f2e4e86e9eee82d20216684899')
})

test('AES-128-CBC 标准测试向量（含 PKCS#7 填充）', () => {
  const key = Uint8Array.from(Buffer.from('2b7e151628aed2a6abf7158809cf4f3c', 'hex'))
  const iv = Uint8Array.from(Buffer.from('000102030405060708090a0b0c0d0e0f', 'hex'))
  const plain = Uint8Array.from(Buffer.from('6bc1bee22e409f96e93d7e117393172a', 'hex'))
  assert.equal(
    toHex(aesEncryptCbc(plain, key, iv)),
    '7649abac8119b246cee98e9b12e9197d8964e0b149c10b7b682e6e39aaeb731c'
  )
})

test('与 node:crypto 随机交叉验证（MD5 / ECB / CBC / Base64）', () => {
  for (let i = 0; i < 100; i++) {
    const data = new Uint8Array(randomBytes(Math.floor(Math.random() * 257)))
    const key = new Uint8Array(randomBytes(16))
    const iv = new Uint8Array(randomBytes(16))

    assert.equal(
      toHex(md5(data)),
      createHash('md5').update(data).digest('hex')
    )

    const ecb = createCipheriv('aes-128-ecb', key, null)
    const expectedEcb = Buffer.concat([ecb.update(data), ecb.final()]).toString('hex')
    assert.equal(toHex(aesEncryptEcb(data, key)), expectedEcb)

    const cbc = createCipheriv('aes-128-cbc', key, iv)
    const expectedCbc = Buffer.concat([cbc.update(data), cbc.final()]).toString('hex')
    assert.equal(toHex(aesEncryptCbc(data, key, iv)), expectedCbc)

    const base64 = toBase64(data)
    assert.equal(base64, Buffer.from(data).toString('base64'))
    assert.equal(toHex(fromBase64(base64)), Buffer.from(data).toString('hex'))
  }
})
