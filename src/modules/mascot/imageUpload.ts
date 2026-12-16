import { ApiError, memberApi } from '../../shared/api'

const maxMiB = 8
const maxSide = 8192
const maxPixels = 16_000_000
const pixelLimit = maxPixels.toLocaleString('ru-RU')
const dimensions = `До ${pixelLimit} пикселей (ширина × высота) и до ${maxSide} пикселей по каждой стороне.`
export const imageHint = `От 1 до 3 изображений JPEG или PNG до ${maxMiB} МиБ каждое. ${dimensions}`

function invalidImage(file: File) {
  return new Error(`Не удалось прочитать «${file.name}». Сохраните изображение в формате JPEG или PNG и попробуйте снова.`)
}

// Read the encoded dimensions without decoding a potentially huge bitmap.
// The server still validates the entire file before storing it.
function imageSize(data: DataView) {
  const length = data.byteLength
  if (length >= 24 && data.getUint32(0) === 0x89504e47 && data.getUint32(4) === 0x0d0a1a0a &&
      data.getUint32(8) === 13 && data.getUint32(12) === 0x49484452) { // PNG signature and IHDR
    return { width: data.getUint32(16), height: data.getUint32(20) }
  }
  if (length < 2 || data.getUint16(0) !== 0xffd8) return

  // Match image/jpeg's handling of padding, escaped bytes and stand-alone restart markers.
  let offset = 2
  while (offset < length) {
    if (data.getUint8(offset++) !== 0xff) continue
    while (offset < length && data.getUint8(offset) === 0xff) offset++
    if (offset + 3 > length) return
    const marker = data.getUint8(offset++)
    if (marker === 0 || (marker >= 0xd0 && marker <= 0xd7)) continue
    if (marker === 0xda || marker === 0xd9) return // scan or end, no frame found
    const size = data.getUint16(offset) // includes the two length bytes
    if (size < 2 || offset + size > length) return
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) { // SOF markers accepted by Go's image/jpeg
      if (size < 8) return
      return { width: data.getUint16(offset + 5), height: data.getUint16(offset + 3) }
    }
    offset += size
  }
}

export async function checkImage(file: File) {
  if (!['image/jpeg', 'image/png'].includes(file.type)) {
    throw new Error(`«${file.name}» — неподдерживаемый формат. Выберите JPEG или PNG.`)
  }
  if (file.size > maxMiB * 1024 * 1024) {
    throw new Error(`«${file.name}» больше ${maxMiB} МиБ. Сожмите файл и попробуйте снова.`)
  }

  const bytes = await file.arrayBuffer().catch(() => { throw invalidImage(file) })
  const size = imageSize(new DataView(bytes))
  if (!size?.width || !size.height) throw invalidImage(file)
  const { width, height } = size
  const label = `«${file.name}» — ${width} × ${height}`
  if (width > maxSide || height > maxSide) {
    throw new Error(`${label} пикселей. Уменьшите изображение. ${dimensions}`)
  }
  if (width * height > maxPixels) {
    throw new Error(`${label} (${(width * height).toLocaleString('ru-RU')} пикселей). Уменьшите разрешение до ${pixelLimit} пикселей или меньше.`)
  }
}

export async function uploadImage(file: File, seasonID: number) {
  try {
    const { key } = await memberApi<{ key: string }>('/mascot/images?season_id=' + seasonID, { method: 'POST', body: file })
    return key
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.code === 'image_dimensions_exceeded') {
        throw new Error(`«${file.name}» — слишком высокое разрешение. ${dimensions}`)
      }
      if (error.code === 'invalid_image') throw invalidImage(file)
      if (error.status === 413) {
        throw new Error(`«${file.name}» превышает лимит ${maxMiB} МиБ при загрузке. Сожмите изображение или сохраните его в JPEG.`)
      }
    }
    throw error
  }
}
