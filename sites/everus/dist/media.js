// Media stays in this browser. Object URLs used for inspection are always short-lived.
const MAX_EDGE = 2048
const THUMB_EDGE = 240
const MB = 1024 * 1024

export async function preparePhoto(file) {
  const name = file?.name || '照片'
  const invalid = () => new Error(`无法打开「${name}」，请尝试导出为 JPG 或 PNG 后再添加。`)
  if (!(file instanceof Blob) || !file.size || file.type === 'image/svg+xml') throw invalid()

  const image = new Image()
  const canvas = document.createElement('canvas')
  const url = URL.createObjectURL(file)
  try {
    // Use the browser's EXIF-aware decoder for both dimensions and drawing.
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(invalid()), 30000)
      image.onload = () => { clearTimeout(timer); resolve() }
      image.onerror = () => { clearTimeout(timer); reject(invalid()) }
      image.src = url
    })
    const { naturalWidth: w, naturalHeight: h } = image
    if (!w || !h) throw invalid()
    const longest = Math.max(w, h)
    const scale = Math.min(1, MAX_EDGE / longest)
    const width = Math.max(1, Math.round(w * scale))
    const height = Math.max(1, Math.round(h * scale))
    async function jpeg(edge, quality) {
      const ratio = Math.min(1, edge / longest)
      canvas.width = Math.max(1, Math.round(w * ratio))
      canvas.height = Math.max(1, Math.round(h * ratio))
      const ctx = canvas.getContext('2d', { alpha: false })
      if (!ctx) throw new Error('可用内存不足，请减少一次添加的照片数量。')
      ctx.fillStyle = '#10101a'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      const result = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
      if (!result) throw invalid()
      return result
    }

    // Decode the original once. Hundreds of grid cells can then use the small
    // previews without forcing the browser to decode the full slideshow.
    const keep = scale === 1 && file.size <= 1.5 * MB && /^(image\/jpeg|image\/png)$/.test(file.type)
    const blob = keep ? file : await jpeg(MAX_EDGE, 0.88)
    const thumb = await jpeg(THUMB_EDGE, 0.78)
    return { blob, thumb, width, height, name }
  } finally {
    image.onload = image.onerror = null
    image.removeAttribute('src')
    URL.revokeObjectURL(url)
    // Release large backing stores promptly when adding many photos on iPad.
    canvas.width = canvas.height = 1
  }
}

async function inspectVideo(blob, name) {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  const url = URL.createObjectURL(blob)
  let timeout, fallback
  try {
    return await new Promise((resolve, reject) => {
      function fail() {
        reject(new Error(`无法播放「${name}」，请使用 H.264 编码、AAC 音频的 MP4 视频。`))
      }
      function ready() {
        const { videoWidth: width, videoHeight: height, duration } = video
        if (!width || !height || !Number.isFinite(duration) || duration <= 0) return fail()
        resolve({ blob, name, width, height, duration })
      }
      timeout = setTimeout(fail, 20000)
      video.onerror = fail
      video.onloadeddata = ready
      video.onloadedmetadata = () => {
        // Some iPads defer decoding the first frame until a user gesture.
        fallback = setTimeout(ready, 1500)
      }
      video.src = url
      video.load()
    })
  } finally {
    clearTimeout(timeout)
    clearTimeout(fallback)
    video.onerror = video.onloadeddata = video.onloadedmetadata = null
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}

export async function checkVideo(file) {
  if (!(file instanceof Blob) || !file.size) throw new Error('视频文件为空，请重新选择。')
  const name = file.name || '视频'
  const mov = /\.mov$/i.test(name) || file.type === 'video/quicktime'
  const type = mov ? 'video/quicktime' : /\.(mp4|m4v)$/i.test(name) ? 'video/mp4' : file.type
  const blob = type === file.type ? file : file.slice(0, file.size, type)
  try {
    return await inspectVideo(blob, name)
  } catch (error) {
    if (!mov) throw error
    // Some browsers can decode an iPhone clip but reject the QuickTime MIME type.
    return inspectVideo(file.slice(0, file.size, 'video/mp4'), name)
  }
}

const STORE = 'media'
const KEY = 'recap'

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('nye-2027', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      request.onsuccess = () => request.result.close()
      reject(new DOMException('请关闭其他跨年页面后重试。', 'BlockedError'))
    }
    request.onsuccess = () => resolve(request.result)
  })
}

// A single transaction replaces the previous show only after the whole write succeeds.
async function transact(mode, operation) {
  const db = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const request = operation(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error || request.error)
    })
  } finally {
    db.close()
  }
}

function storageError(action, cause) {
  if (cause?.name === 'BlockedError') return new Error(cause.message, { cause })
  const message = cause?.name === 'QuotaExceededError'
    ? '设备存储空间不足，请减少照片数量或选用较小的视频。'
    : `无法在此浏览器中${action}回忆，请检查网站数据设置或退出无痕浏览。`
  return new Error(message, { cause })
}

function preferences(prefs) {
  if (!prefs) return {}
  const { wish, pace } = prefs
  const value = { wish: String(wish ?? ''), pace: String(pace ?? '') }
  if (Number.isFinite(prefs.peakAt)) value.peakAt = prefs.peakAt
  if ('fullSong' in prefs) value.fullSong = !!prefs.fullSong
  return { prefs: value }
}

function asBlob({ blob, thumb, ...info }) {
  return {
    ...info, blob: blob.slice(0, blob.size, blob.type),
    ...(thumb ? { thumb: thumb.slice(0, thumb.size, thumb.type) } : {})
  }
}

async function asBuffer({ blob, thumb, ...info }) {
  const item = { ...info, data: await blob.arrayBuffer(), mime: blob.type }
  if (thumb) item.thumbData = await thumb.arrayBuffer()
  return item
}

function restore({ data, mime, blob, thumbData, thumb, ...meta }) {
  if (data instanceof ArrayBuffer) blob = new Blob([data], { type: mime })
  if (thumbData instanceof ArrayBuffer) thumb = new Blob([thumbData], { type: 'image/jpeg' })
  if (!(blob instanceof Blob) || !blob.size) throw new Error('本地媒体文件不可用。')
  if (thumb instanceof Blob && thumb.size) meta.thumb = thumb
  return { ...meta, blob }
}

export async function saveMedia(record) {
  const { type, items = [], music } = record
  const meta = { type, ...preferences(record.prefs) }
  // Keep the analysis, never a live audio context or decoded playback buffer.
  const song = music && { name: music.name, blob: music.blob, analysis: music.analysis }
  const put = (data, audio) => transact('readwrite', store => store.put({
    ...meta, items: data, ...(audio ? { music: audio } : {})
  }, KEY))
  try {
    try {
      // Strip File handles and avoid making an in-memory copy of large videos.
      await put(items.map(asBlob), song && asBlob(song))
    } catch (error) {
      // Older WebKit versions may reject Blob objects in IndexedDB. Bound the
      // memory cost of the fallback, particularly for full-length videos.
      if (!['DataCloneError', 'UnknownError', 'DataError', 'NotReadableError'].includes(error?.name)) throw error
      const bytes = items.reduce((sum, { blob, thumb }) => sum + blob.size + (thumb?.size || 0), song?.blob.size || 0)
      if (bytes > 64 * MB) throw error
      const buffers = []
      for (const item of items) buffers.push(await asBuffer(item))
      await put(buffers, song && await asBuffer(song))
    }
  } catch (error) {
    throw storageError('保存', error)
  }
}

export async function loadMedia() {
  try {
    const record = await transact('readonly', store => store.get(KEY))
    if (!record) return null
    const restored = { type: record.type, items: record.items.map(restore), ...preferences(record.prefs) }
    if (record.music) restored.music = restore(record.music)
    return restored
  } catch (error) {
    throw storageError('读取', error)
  }
}

export async function clearMedia() {
  try {
    await transact('readwrite', store => store.delete(KEY))
  } catch (error) {
    throw storageError('清除', error)
  }
}
