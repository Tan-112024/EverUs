// Each entry owns one decoded source. Cells in the same contact sheet share it.
function preload(source, thumb) {
  const image = new Image()
  image.decoding = 'async'
  let url, cancelled = false, settle, result
  const ready = new Promise(resolve => { settle = resolve })

  function finish(value) {
    result = value
    settle(value)
  }
  function release() {
    if (url) URL.revokeObjectURL(url)
    url = null
  }
  function open(value) {
    image.src = value instanceof Blob ? (url = URL.createObjectURL(value)) : value
  }
  image.onload = async () => {
    try { await image.decode?.() } catch { /* WebKit can draw a loaded image after decode() rejects. */ }
    release()
    finish(cancelled || !image.naturalWidth ? null : image)
  }
  image.onerror = () => {
    release()
    if (thumb) {
      open(thumb)
      thumb = null
    } else finish(null)
  }
  open(source)
  return {
    ready,
    get image() { return result },
    dispose() {
      cancelled = true
      image.onload = image.onerror = null
      image.removeAttribute('src')
      release()
      finish(null)
    },
  }
}

function crop(item, image) {
  const grid = item.grid || 1, cell = item.cell || 0
  const w = image.naturalWidth / grid, h = image.naturalHeight / grid
  const inset = grid > 1 ? .015 : 0
  const x = (cell % grid + inset) * w
  const y = (Math.floor(cell / grid) + inset) * h
  return { image, source: [x, y, w * (1 - 2*inset), h * (1 - 2*inset)], ratio: w/h }
}

// Arrange prints at their natural aspect ratios before fitting the page.
// Each box is expressed relative to its parent, so spreads can be nested.
function join(horizontal, ...children) {
  const span = children.map(c => horizontal ? c.ratio : 1/c.ratio)
  const total = span.reduce((a, b) => a + b)
  const boxes = []
  let start = 0
  children.forEach((child, i) => {
    const part = span[i] / total
    for (const { x, y, w, h, photo } of child.boxes) {
      boxes.push(horizontal
        ? { photo, x: start + x*part, y, w: w*part, h }
        : { photo, x, y: start + y*part, w, h: h*part })
    }
    start += part
  })
  return { ratio: horizontal ? total : 1/total, boxes }
}

function arrange(photos, screen) {
  const [a,b,c] = photos.map(photo => ({
    ratio: photo.ratio, boxes: [{ photo, x: 0, y: 0, w: 1, h: 1 }],
  }))
  if (!b) return a
  const row = (...items) => join(true, ...items)
  const column = (...items) => join(false, ...items)
  if (!c && screen >= 1) return row(a,b)
  const choices = !c ? [row(a,b), column(a,b)] : [
    row(a,b,c), column(a,b,c),
    row(column(a,b),c), column(row(a,b),c),
    row(a,column(b,c)), column(a,row(b,c)),
  ]
  // Favour a spread that uses the screen without reducing a photo to a sliver.
  const score = page => Math.abs(Math.log(page.ratio / screen))
    + Math.max(0, .16 - Math.min(...page.boxes.map(p => p.w*p.h))) * 4
  return choices.reduce((best, page) => score(page) < score(best) ? page : best)
}

// Downsample and diffuse a tiny copy once per spread. This also works on
// iPads without CanvasRenderingContext2D.filter and keeps blur off the hot path.
function backdrop(boxes) {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 32
  const small = tile.getContext('2d')
  small.imageSmoothingQuality = 'high'
  boxes.forEach(({ photo, x, y, w, h }) => {
    small.drawImage(photo.image, ...photo.source, x*32, y*32, w*32, h*32)
  })
  const soft = document.createElement('canvas')
  soft.width = soft.height = 64
  const paint = soft.getContext('2d')
  paint.fillStyle = '#050813'
  paint.fillRect(0, 0, 64, 64)
  paint.globalCompositeOperation = 'lighter'
  paint.globalAlpha = .026
  for (let y = -2; y <= 2; y++) {
    for (let x = -2; x <= 2; x++) paint.drawImage(tile, x*2.5-6, y*2.5-6, 76, 76)
  }
  paint.globalAlpha = 1
  paint.globalCompositeOperation = 'source-over'
  const wash = paint.createLinearGradient(0, 0, 18, 64)
  wash.addColorStop(0, 'rgba(12,16,26,.08)')
  wash.addColorStop(1, 'rgba(4,6,17,.56)')
  paint.fillStyle = wash
  paint.fillRect(0, 0, 64, 64)
  tile.width = tile.height = 1
  return soft
}

function printShadow() {
  const shadow = document.createElement('canvas')
  shadow.width = shadow.height = 160
  const paint = shadow.getContext('2d')
  paint.shadowBlur = 9
  paint.shadowColor = 'rgba(0,3,10,.75)'
  paint.shadowOffsetY = 3
  paint.fillRect(12, 12, 136, 136)
  return shadow
}

export function createProjection(canvas) {
  const ctx = canvas.getContext('2d')
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
  const cache = new Map()
  let items = [], current = -1, layout, page, background, shadow, last, panes = []

  function releasePage() {
    if (background) background.width = background.height = 1
    background = page = last = null
  }

  function stage(index, mode) {
    current = index
    layout = mode
    const count = Math.min(items.length, mode === 'trio' ? 3 : mode === 'split' ? 2 : 1)
    const at = n => items[(n + items.length) % items.length]
    const visible = Array.from({ length: count }, (_, i) => at(index + i + 1 - count))
    const key = item => item.blob || item.src
    const wanted = new Map(visible.map(item => [key(item), item]))
    // Retain the preceding two frames for split / trio and predecode at least
    // four upcoming photos. Repeated cells and looped photos cost one slot.
    for (let offset = -Math.min(2, index); offset < items.length && wanted.size < 7; offset++) {
      const item = at(index + offset)
      wanted.set(key(item), item)
    }
    releasePage()
    for (const [source, entry] of cache) {
      if (!wanted.has(source)) {
        entry.dispose()
        cache.delete(source)
      }
    }
    for (const [source, item] of wanted) {
      if (!cache.has(source)) cache.set(source, preload(source, item.thumb))
    }

    panes = visible.map(item => ({ item, entry: cache.get(key(item)) }))
  }

  function prepare(list) {
    clearCache()
    items = list.slice()
    if (!items.length) return Promise.resolve(false)
    stage(0, 'solo')
    return Promise.all([...cache.values()].map(entry => entry.ready)).then(images => images.some(Boolean))
  }

  function draw(index, progress = 0, mode = 'solo') {
    if (!items.length) return
    index = ((index % items.length) + items.length) % items.length
    if (current !== index || mode !== layout) stage(index, mode)
    // Draw a cache hit on this exact beat. On a seek, leave the old canvas
    // untouched until every requested pane has finished decoding.
    if (!page) {
      if (panes.some(({ entry }) => entry.image === undefined)) return
      const photos = panes.flatMap(({ item, entry }) => entry.image ? [crop(item, entry.image)] : [])
      // A damaged first file has no previous frame to hold. Fall back to
      // another decoded entry if even its thumbnail was unavailable.
      if (!photos.length) {
        for (const item of items) {
          const image = cache.get(item.blob || item.src)?.image
          if (image) { photos.push(crop(item, image)); break }
        }
      }
      if (!photos.length) return
      page = { photos }
    }
    const w = canvas.clientWidth || window.innerWidth
    const h = canvas.clientHeight || window.innerHeight
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3600000 / (w*h)))
    const width = Math.round(w*dpr), height = Math.round(h*dpr)
    const t = reduce.matches ? .5 : Math.max(0, Math.min(progress, 1))
    if (canvas.width !== width || canvas.height !== height || !page.boxes) {
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      if (background) background.width = background.height = 1
      background = null
      Object.assign(page, arrange(page.photos, width / height))
      last = null
    }
    if (last === t) return
    last = t

    const screen = width / height
    const match = screen / page.ratio
    const framed = match < .74 || match > 1.16
    const unit = Math.min(width, height)
    const pair = match < .68 && page.boxes.length === 2 && screen >= 1
    const gap = page.boxes.length > 1 ? Math.max(2, Math.round(unit * (pair ? .028 : framed ? .012 : .006))) : 0
    const ease = .58*t + .42*(1 - (1-t)**3)
    const move = index % 2 ? 1-ease : ease
    let pw = width, ph = height, left = 0, top = 0
    if (framed) {
      if (!background) background = backdrop(page.boxes)
      if (!shadow) shadow = printShadow()
      ctx.drawImage(background, 0, 0, width, height)
      // On a mismatched screen the *whole* print moves, preserving faces at
      // the edges and leaving its original proportions intact.
      const factor = .918 + .052 * move
      pw = Math.min(width, height * page.ratio) * factor
      ph = pw / page.ratio
      left = (width - pw) / 2 + (ease-.5) * unit * .012
      top = (height - ph) / 2 - (ease-.5) * unit * .014
    } else {
      ctx.fillStyle = '#0c101a'
      ctx.fillRect(0, 0, width, height)
    }

    page.boxes.forEach(({ x, y, w, h, photo }, i) => {
      const px = Math.round(left + x*pw + (x > 0 ? gap/2 : 0))
      const stagger = pair ? (i ? 1 : -1) * (.103 - .035*move) * height : 0
      const py = Math.round(top + y*ph + (y > 0 ? gap/2 : 0) + stagger)
      const bw = Math.round(left + (x+w)*pw - (x+w < .999 ? gap/2 : 0)) - px
      const bh = Math.round(top + (y+h)*ph - (y+h < .999 ? gap/2 : 0) + stagger) - py
      const [sx, sy, sw, sh] = photo.source
      if (bw <= 0 || bh <= 0) return
      if (framed) {
        const edge = Math.max(1, unit * (pair ? .006 : .002))
        const dw = Math.min(bw, bh * photo.ratio)
        const dh = dw / photo.ratio
        const dx = px + (bw - dw)/2, dy = py + (bh - dh)/2
        ctx.drawImage(shadow, dx-dw*12/136, dy-dh*12/136, dw*160/136, dh*160/136)
        ctx.fillStyle = 'rgba(255,250,237,.92)'
        ctx.fillRect(dx-edge, dy-edge, dw+edge*2, dh+edge*2)
        ctx.drawImage(photo.image, sx, sy, sw, sh, dx, dy, dw, dh)
      } else {
        // Alternate pushes and pullbacks. Bias the vertical crop toward the
        // top so the small amount of overscan comes mostly from the bottom.
        const zoom = reduce.matches ? 1 : 1 + (i % 2 ? 1-move : move) * .061
        const scale = Math.max(bw/sw, bh/sh) * zoom
        const cw = bw / scale, ch = bh / scale
        const pan = reduce.matches ? .5 : .5 + ((index+i)%3-1) * (ease-.5) * .32
        ctx.drawImage(photo.image, sx + (sw-cw)*pan, sy + (sh-ch)*.16, cw, ch, px, py, bw, bh)
      }
    })
  }

  function clearCache() {
    for (const entry of cache.values()) entry.dispose()
    cache.clear()
    releasePage()
    items = []
    panes = []
    current = -1
  }

  function destroy() {
    clearCache()
    if (shadow) shadow.width = shadow.height = 1
    shadow = null
    canvas.width = canvas.height = 1
  }

  return { prepare, draw, destroy }
}
