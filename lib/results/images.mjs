export function previewType(name, b) {
  if (b.length < 24 || b.length > 5 * 2 ** 20) return null
  const view = new DataView(b.buffer, b.byteOffset, b.length)
  let w, h, type
  if (
    /\.png$/i.test(name) &&
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    view.getUint32(12) === 0x49484452
  ) {
    w = view.getUint32(16)
    h = view.getUint32(20)
    type = 'image/png'
  } else if (/\.jpe?g$/i.test(name) && view.getUint16(0) === 0xffd8) {
    for (let i = 2; i + 9 < b.length && b[i] === 255; ) {
      if ([192, 193, 194].includes(b[i + 1])) {
        w = view.getUint16(i + 7)
        h = view.getUint16(i + 5)
        type = 'image/jpeg'
        break
      }
      i += 2 + view.getUint16(i + 2)
    }
  } else if (
    /\.webp$/i.test(name) &&
    b.length >= 30 &&
    view.getUint32(0) === 0x52494646 &&
    view.getUint32(8) === 0x57454250
  ) {
    type = 'image/webp'
    const kind = view.getUint32(12)
    if (kind === 0x56503820) {
      w = view.getUint16(26, true) & 16383
      h = view.getUint16(28, true) & 16383
    } else if (kind === 0x5650384c) {
      const bits = view.getUint32(21, true)
      w = (bits & 16383) + 1
      h = ((bits >>> 14) & 16383) + 1
    } else if (kind === 0x56503858 && !(b[20] & 2)) {
      w = 1 + (view.getUint32(24, true) & 0xffffff)
      h = 1 + b[27] + 256 * view.getUint16(28, true)
    }
  }
  return w && h && w <= 4096 && h <= 4096 && w * h <= 8000000 ? type : null
}
