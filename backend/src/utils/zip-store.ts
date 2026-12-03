/**
 * 极简 ZIP 读写，避免额外依赖。
 * 写出：STORE（适合 png/jpg/mp4）；读入：支持 STORE + DEFLATE。
 */
import { Buffer } from 'node:buffer'
import { inflateRawSync } from 'node:zlib'

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let c = i
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function u16(n: number) {
  const b = Buffer.alloc(2)
  b.writeUInt16LE(n >>> 0, 0)
  return b
}

function u32(n: number) {
  const b = Buffer.alloc(4)
  b.writeUInt32LE(n >>> 0, 0)
  return b
}

export type ZipEntry = { name: string; data: Buffer }

/** 打包多个条目为 zip Buffer（路径用 /） */
export function zipStore(entries: ZipEntry[]): Buffer {
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0

  for (const entry of entries) {
    const name = String(entry.name || '').replace(/\\/g, '/').replace(/^\/+/, '')
    if (!name) continue
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data)
    const nameBuf = Buffer.from(name, 'utf8')
    const crc = crc32(data)
    const local = Buffer.concat([
      u32(0x04034b50),
      u16(20), // version needed
      u16(0), // flags
      u16(0), // method STORE
      u16(0),
      u16(0), // time/date
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(nameBuf.length),
      u16(0), // extra
      nameBuf,
      data,
    ])
    const central = Buffer.concat([
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(nameBuf.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      nameBuf,
    ])
    locals.push(local)
    centrals.push(central)
    offset += local.length
  }

  const centralDir = Buffer.concat(centrals)
  const end = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(centrals.length),
    u16(centrals.length),
    u32(centralDir.length),
    u32(offset),
    u16(0),
  ])
  return Buffer.concat([...locals, centralDir, end])
}

/** 解出 zip 内文件（忽略目录项）；name 统一为正斜杠 */
export function unzipStore(buf: Buffer): ZipEntry[] {
  const input = Buffer.isBuffer(buf) ? buf : Buffer.from(buf)
  const out: ZipEntry[] = []
  let i = 0
  while (i + 30 <= input.length) {
    const sig = input.readUInt32LE(i)
    if (sig === 0x02014b50 || sig === 0x06054b50) break
    if (sig !== 0x04034b50) {
      i += 1
      continue
    }
    const flags = input.readUInt16LE(i + 6)
    const method = input.readUInt16LE(i + 8)
    let compSize = input.readUInt32LE(i + 18)
    const uncompSize = input.readUInt32LE(i + 22)
    const nameLen = input.readUInt16LE(i + 26)
    const extraLen = input.readUInt16LE(i + 28)
    const nameStart = i + 30
    const name = input.subarray(nameStart, nameStart + nameLen).toString('utf8').replace(/\\/g, '/')
    let dataStart = nameStart + nameLen + extraLen
    // data descriptor：本地头 size 可能为 0
    if ((flags & 0x8) && compSize === 0) {
      throw new Error(`暂不支持带 data descriptor 的 zip 条目：${name || '(unknown)'}`)
    }
    const compressed = input.subarray(dataStart, dataStart + compSize)
    i = dataStart + compSize
    if (!name || name.endsWith('/')) continue
    let data: Buffer
    if (method === 0) {
      data = Buffer.from(compressed)
    } else if (method === 8) {
      data = inflateRawSync(compressed)
      if (uncompSize && data.length !== uncompSize) {
        // 个别工具 uncompSize 不准，仍接受解压结果
      }
    } else {
      throw new Error(`不支持的 zip 压缩方式（method=${method}）：${name}`)
    }
    out.push({ name, data })
  }
  return out
}
