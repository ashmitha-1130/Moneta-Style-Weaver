// Read classic ZIP records before decoding any member. Never extract to disk.
export const limits = {
  compressed: 128 * 2 ** 20,
  expanded: 512 * 2 ** 20,
  entries: 10000,
  member: 32 * 2 ** 20,
  ratio: 200,
}
const utf8 = new TextDecoder('utf-8', { fatal: true })
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0)
  return n
})
function check(ok, message = 'Invalid or unsupported ZIP structure. Re-export a standard ZIP.') {
  if (!ok) throw Error(message)
}
export function safeName(raw) {
  const name = raw.normalize('NFC').replaceAll('\\', '/')
  const parts = name.replace(/\/$/, '').split('/')
  check(
    name.length <= 512 &&
      parts.length <= 16 &&
      parts.every(
        (p) =>
          p && !/[. ]$|[:\x00-\x1f<>|"?*]/.test(p) && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p),
      ),
    'Unsafe ZIP path.',
  )
  return name
}

export async function openArchive(file, policy = limits) {
  const size = file.size ?? file.byteLength
  check(size <= policy.compressed, 'ZIP exceeds the compressed size limit.')
  const bytes =
    file instanceof Uint8Array
      ? file
      : new Uint8Array(file.arrayBuffer ? await file.arrayBuffer() : file)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u16 = (i) => view.getUint16(i, true),
    u32 = (i) => view.getUint32(i, true)
  check(bytes.length === size && size >= 22 && [0x04034b50, 0x06054b50].includes(u32(0)))
  let end = size - 22
  while (
    end >= Math.max(0, size - 65557) &&
    !(u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === size)
  )
    end--
  check(end >= Math.max(0, size - 65557) && u32(end + 4) === 0 && u16(end + 8) === u16(end + 10))
  const count = u16(end + 10),
    directory = u32(end + 16)
  check(count <= policy.entries, 'Too many ZIP entries.')
  check(directory + u32(end + 12) === end)
  const members = new Map(),
    seen = new Set(),
    spans = []
  let offset = directory,
    total = 0,
    packed = 0
  for (let i = 0; i < count; i++) {
    check(offset + 46 <= end && u32(offset) === 0x02014b50)
    const flags = u16(offset + 8),
      method = u16(offset + 10),
      crc = u32(offset + 16)
    const length = u32(offset + 20),
      expanded = u32(offset + 24),
      n = u16(offset + 28),
      local = u32(offset + 42)
    check(!(flags & ~0x80e) && [0, 8].includes(method) && !u16(offset + 34))
    check(u32(offset + 38) >>> 28 !== 10, 'ZIP symbolic links are forbidden.')
    const raw = utf8.decode(bytes.subarray(offset + 46, offset + 46 + n))
    const name = safeName(raw),
      key = name.replace(/\/$/, '').toLowerCase()
    check(!seen.has(key), 'Duplicate ZIP path.')
    seen.add(key)
    check(!/\.(zip|7z|rar|tar|gz)$/i.test(key), 'Nested archives are unsupported.')
    check(
      local + 30 <= directory &&
        u32(local) === 0x04034b50 &&
        flags === u16(local + 6) &&
        method === u16(local + 8),
    )
    check(n === u16(local + 26) && utf8.decode(bytes.subarray(local + 30, local + 30 + n)) === raw)
    check(
      flags & 8 ||
        (u32(local + 14) === crc && u32(local + 18) === length && u32(local + 22) === expanded),
    )
    const start = local + 30 + n + u16(local + 28)
    check(start + length <= directory && (method === 8 || length === expanded))
    spans.push([local, start + length])
    total += expanded
    packed += length
    check(
      expanded <= policy.member &&
        total <= policy.expanded &&
        expanded <= Math.max(1, length) * policy.ratio,
      'ZIP expansion limit exceeded.',
    )
    if (!name.endsWith('/')) members.set(name, { start, length, expanded, method, crc })
    else check(expanded === 0)
    offset += 46 + n + u16(offset + 30) + u16(offset + 32)
  }
  check(offset === end && total <= Math.max(1, packed) * policy.ratio)
  spans.sort((a, b) => a[0] - b[0])
  check(spans.every(([start], i) => !i || start >= spans[i - 1][1]))
  async function read(name) {
    const { start, length, expanded, method, crc } = members.get(name)
    const input = bytes.subarray(start, start + length)
    let result = input
    if (method === 8) {
      const reader = new Blob([input])
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw'))
        .getReader()
      result = new Uint8Array(expanded)
      let pos = 0
      try {
        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          check(pos + value.length <= expanded, 'ZIP inflated beyond declared size.')
          result.set(value, pos)
          pos += value.length
        }
        check(pos === expanded)
      } finally {
        await reader.cancel().catch(() => {})
      }
    }
    let sum = -1
    for (const byte of result) sum = (sum >>> 8) ^ crcTable[(sum ^ byte) & 255]
    check(~sum >>> 0 === crc, 'ZIP checksum mismatch.')
    return result
  }
  return { members, read }
}
