export function createEditor({ preparePhoto, checkVideo, importMusic, saveMedia, demo, estimate, getPlan, onApply, onWatch, notify }) {
  const el = id => document.getElementById(id)
  const dialog = el('editor')
  const strip = el('strip')
  const paceButtons = el('pace').querySelectorAll('button')
  const urls = new Map()
  const sheets = new Map()
  let draft, selected, busy, lastBuiltin, session = 0
  let writes = Promise.resolve()
  let revision = 0

  // Offline, each sheet is a large data URL. Share it across all its cells.
  for (const { src } of demo) {
    if (sheets.has(src)) continue
    const key = '--sample-' + sheets.size
    strip.style.setProperty(key, `url("${src}")`)
    sheets.set(src, `var(${key})`)
  }

  function duration(seconds) {
    const n = Math.max(1, Math.round(seconds))
    return n < 60 ? n + ' 秒' : Math.floor(n / 60) + ' 分' + (n % 60 ? ' ' + n % 60 + ' 秒' : '')
  }

  function notice(message = '') {
    el('notice').textContent = message
    el('notice').hidden = !message
  }

  function musicStatus(text = '', loading = false) {
    const status = el('musicStatus')
    status.hidden = !text
    status.textContent = text
    status.classList.toggle('analyzing', loading)
  }

  function stamp(seconds) {
    const n = Math.max(0, Math.round(seconds))
    return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')
  }

  function showSong(plan) {
    const { name, analysis } = draft.music
    const { wave, bpm, confidence, duration: total } = analysis
    const full = draft.prefs.fullSong
    const start = plan.offset
    const end = Math.min(total, start + (plan.clipLength ?? plan.duration))
    const peak = Math.min(end, Math.max(start, plan.peak ?? analysis.peak))
    const percent = t => 100 * t / total + '%'
    el('songName').textContent = name
    el('songName').title = name
    el('songBpm').textContent = bpm > 0 ? (confidence < .25 ? '约 ' : '') + Math.round(bpm) + ' BPM' : ''
    el('smartClip').setAttribute('aria-pressed', !full)
    el('fullSong').setAttribute('aria-pressed', full)
    el('musicSelection').style.left = percent(start)
    el('musicSelection').style.width = percent(end - start)
    el('peakMarker').style.left = percent(peak)
    const bars = document.createDocumentFragment()
    for (let i = 0; i < wave.length; i++) {
      const bar = document.createElement('i')
      bar.style.height = Math.max(5, wave[i] * 100) + '%'
      const t = total * (i + .5) / wave.length
      if (t >= start && t <= end) bar.className = 'selected'
      bars.append(bar)
    }
    el('waveBars').replaceChildren(bars)
    const range = (full ? '整首 ' : '选段 ') + stamp(start) + ' – ' + stamp(end)
    const crest = '高潮 ' + stamp(peak)
    el('songRange').textContent = range
    el('songPeak').textContent = crest
    el('peakTime').max = total
    el('peakTime').value = peak
    el('peakTime').setAttribute('aria-valuetext', stamp(peak))
    el('autoPeak').hidden = !Number.isFinite(draft.prefs.peakAt)

    const loop = plan.repeats > 1 ? '循环 ' + plan.repeats + ' 遍。' : ''
    const at = plan.shots.findIndex(s => s.time > peak-start)
    const number = at < 0 ? plan.shots.length : at
    const hint = confidence < .25 ? '节拍较弱，已按强弱编排。' : `高潮在第 ${number} 张。`
    el('paceHint').textContent = loop + hint + '轻点波形可调整高潮。'
  }

  function updatePace() {
    const custom = draft.type !== 'video' && draft.prefs.pace === 'custom' && !!draft.music
    dialog.classList.toggle('customMusic', custom)
    if (draft.type === 'video') return
    const pace = draft.prefs.pace
    for (const button of paceButtons) button.setAttribute('aria-pressed', button.dataset.value === pace)
    el('pace').querySelector('[data-value=custom]').hidden = !draft.music
    el('pickMusic').querySelector('span').textContent = draft.music ? '替换音乐' : '导入音乐'
    el('musicPanel').hidden = !custom
    const plan = custom ? getPlan(draft) : null
    el('length').textContent = '约 ' + duration(plan?.duration ?? estimate(draft))
    if (custom) return showSong(plan)
    el('paceHint').textContent = pace === 'fast'
      ? '跟着鼓点逐段加速，最后一张定格。'
      : '伴着钢琴声缓缓切换，让每张照片多停留一会儿。'
  }

  function controls() {
    for (const id of ['pickPhotos', 'pickVideo', 'restore', 'remove', 'save', 'watch', 'pickMusic', 'clearMusic', 'smartClip', 'fullSong', 'peakTime', 'autoPeak']) {
      el(id).disabled = busy
    }
    for (const button of paceButtons) button.disabled = busy
    el('earlier').disabled = busy || selected === 0
    el('later').disabled = busy || selected >= draft.items.length - 1
    if (draft.type === 'photos') el('current').textContent = (selected + 1) + ' / ' + draft.items.length
  }

  function select(index, focus = false) {
    const previous = strip.children[selected]
    if (previous) {
      previous.setAttribute('aria-pressed', 'false')
      previous.tabIndex = -1
    }
    selected = index
    const button = strip.children[selected]
    button.setAttribute('aria-pressed', 'true')
    button.tabIndex = 0
    if (focus) button.focus({ preventScroll: true })
    button.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    controls()
  }

  function release(button) {
    if (urls.has(button)) URL.revokeObjectURL(urls.get(button))
    urls.delete(button)
  }

  function clearStrip() {
    for (const button of urls.keys()) release(button)
    strip.replaceChildren()
  }

  function thumbnail(item, index) {
    const button = document.createElement('button')
    button.className = 'thumb'
    button.style.overflow = 'hidden'
    button.type = 'button'
    button.tabIndex = -1
    button.setAttribute('aria-pressed', 'false')
    button.setAttribute('aria-label', item.name || '示例照片 ' + (index + 1))
    if (draft.type === 'demo') {
      const { src, grid, cell } = item
      const step = grid > 1 ? 100 / (grid - 1) : 0
      // Centre-crop the 16:9 cell to a square. The small bleed hides grid seams.
      const cellView = document.createElement('span')
      cellView.style.cssText = 'display:block;flex:none;height:103%;aspect-ratio:16/9'
      cellView.style.backgroundImage = sheets.get(src)
      cellView.style.backgroundSize = `${grid * 100}% ${grid * 100}%`
      cellView.style.backgroundPosition = `${cell % grid * step}% ${Math.floor(cell / grid) * step}%`
      button.append(cellView)
    } else {
      const url = URL.createObjectURL(item.thumb || item.blob)
      urls.set(button, url)
      const image = document.createElement('img')
      image.loading = 'lazy'
      image.decoding = 'async'
      image.alt = ''
      image.draggable = false
      image.style.cssText = 'display:block;width:100%;height:100%;object-fit:cover;border-radius:inherit'
      image.src = url
      button.append(image)
    }
    return button
  }

  function render() {
    clearStrip()
    const video = draft.type === 'video'
    const photos = draft.type === 'photos'
    el('restore').hidden = draft.type === 'demo'
    el('reorder').hidden = !photos
    el('photoOptions').hidden = video
    el('movieHint').hidden = !video
    el('pickPhotos').querySelector('span').textContent = photos ? '继续添加' : '添加照片'
    el('pickVideo').querySelector('span').textContent = video ? '更换视频' : '选择视频'
    updatePace()
    if (video) {
      const movie = draft.items[0]
      el('count').textContent = '视频 · ' + duration(movie.duration)
      const name = document.createElement('span')
      name.className = 'videoName'
      name.textContent = movie.name
      strip.append(name)
      controls()
    } else {
      const items = photos ? draft.items : demo
      el('count').textContent = (photos ? '我的照片' : '示例相册') + ' · ' + items.length + ' 张'
      const list = document.createDocumentFragment()
      items.forEach((item, i) => list.append(thumbnail(item, i)))
      strip.append(list)
      select(selected)
    }
  }

  function replace(type, items, index = 0) {
    draft.type = type
    draft.items = items
    selected = index
    notice()
    render()
  }

  strip.addEventListener('click', event => {
    const button = event.target.closest('.thumb')
    if (button) select(Array.prototype.indexOf.call(strip.children, button))
  })
  strip.addEventListener('keydown', event => {
    const end = strip.children.length - 1
    const keys = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: end }
    if (Object.hasOwn(keys, event.key) && draft.type !== 'video') {
      event.preventDefault()
      select(Math.max(0, Math.min(end, keys[event.key])), true)
    }
  })

  function move(delta) {
    notice()
    const items = draft.items
    const target = selected + delta
    const button = strip.children[selected]
    if (delta < 0) strip.children[target].before(button)
    else strip.children[target].after(button)
    items.splice(target, 0, items.splice(selected, 1)[0])
    select(target)
  }

  el('earlier').onclick = () => move(-1)
  el('later').onclick = () => move(1)
  el('remove').onclick = () => {
    notice()
    const items = draft.items
    if (items.length === 1) return replace('demo', [])
    const button = strip.children[selected]
    release(button)
    button.remove()
    items.splice(selected, 1)
    el('count').textContent = '我的照片 · ' + items.length + ' 张'
    select(Math.min(selected, items.length - 1))
    updatePace()
  }
  el('restore').onclick = () => replace('demo', [])
  for (const button of paceButtons) {
    button.onclick = () => {
      musicStatus()
      draft.prefs.pace = button.dataset.value
      if (draft.prefs.pace !== 'custom') lastBuiltin = draft.prefs.pace
      updatePace()
    }
  }
  el('peakTime').oninput = event => {
    if (busy || !draft?.music) return
    draft.prefs.peakAt = event.target.valueAsNumber
    updatePace()
  }
  el('autoPeak').onclick = () => {
    delete draft.prefs.peakAt
    updatePace()
  }
  el('clearMusic').onclick = () => {
    musicStatus()
    delete draft.music
    delete draft.prefs.peakAt
    draft.prefs.pace = lastBuiltin
    draft.prefs.fullSong = false
    updatePace()
  }
  for (const id of ['smartClip', 'fullSong']) {
    el(id).onclick = () => {
      draft.prefs.fullSong = id === 'fullSong'
      updatePace()
    }
  }

  // Work on a temporary batch. Midnight or cancel invalidates the session, even
  // if the user returns to the editor before a pending decoder has finished.
  async function ingest(files, field, token) {
    if (!files.length || busy || token !== session || !dialog.open) return
    busy = true
    controls()
    try {
      if (field === 'musicFile') {
        musicStatus('正在本机分析节拍与高潮…', true)
        const music = await importMusic(files[0])
        if (session !== token) return
        delete draft.prefs.peakAt
        draft.music = music
        draft.prefs.pace = 'custom'
        draft.prefs.fullSong = false
        musicStatus()
        updatePace()
        return
      }
      if (field === 'videoFile') {
        notice('正在读取视频…')
        const movie = await checkVideo(files[0])
        if (session === token) replace('video', [movie])
        return
      }
      const added = []
      let firstError
      for (let i = 0; i < files.length; i++) {
        notice(`正在导入照片 · ${i + 1} / ${files.length}`)
        try {
          added.push(await preparePhoto(files[i]))
        } catch (error) {
          firstError ||= error.message || '请尝试使用 JPG 或 PNG 照片。'
        }
        if (session !== token) return
      }
      if (added.length) {
        const previous = draft.type === 'photos' ? draft.items : []
        replace('photos', previous.concat(added), previous.length)
      }
      const skipped = files.length - added.length
      if (skipped) notice((files.length > 1 ? `已添加 ${added.length} 张，跳过 ${skipped} 张。` : '') + firstError)
    } catch (error) {
      if (session === token) {
        const report = field === 'musicFile' ? musicStatus : notice
        report(error.message || '无法读取文件，请重新选择。')
      }
    } finally {
      if (session === token) {
        busy = false
        controls()
      }
    }
  }

  for (const [button, field] of [['pickPhotos', 'photos'], ['pickVideo', 'videoFile'], ['pickMusic', 'musicFile']]) {
    const input = el(field)
    let token
    el(button).onclick = () => {
      token = session
      input.click()
    }
    input.onchange = () => {
      const files = Array.from(input.files)
      input.value = ''
      const sourceSession = token ?? session
      token = undefined
      ingest(files, field, sourceSession)
    }
  }

  function snapshot() {
    return { ...draft, items: draft.items.slice(), prefs: { ...draft.prefs, wish: el('wish').value.trim() } }
  }

  function dismiss() {
    session++
    busy = false
    draft = null
    dialog.close()
    clearStrip()
    el('wish').value = ''
    notice()
    musicStatus()
  }

  function reopen() {
    if (!draft || dialog.open) return
    dialog.showModal()
    render()
  }

  function open(record) {
    dismiss()
    const { type, items, prefs, music } = record
    lastBuiltin = prefs?.pace === 'gentle' ? 'gentle' : 'fast'
    draft = {
      type: items.length ? type : 'demo',
      items: items.slice(),
      ...(music ? { music } : {}),
      prefs: {
        wish: prefs?.wish || '',
        pace: music && prefs?.pace === 'custom' ? 'custom' : lastBuiltin,
        fullSong: !!prefs?.fullSong,
        peakAt: prefs?.peakAt
      }
    }
    selected = 0
    el('wish').value = draft.prefs.wish
    reopen()
    dialog.querySelector('.fields').scrollTop = 0
  }

  el('cancel').onclick = dismiss
  dialog.addEventListener('cancel', event => {
    event.preventDefault()
    dismiss()
  })
  el('watch').onclick = () => {
    const record = snapshot()
    session++
    dialog.close()
    clearStrip()
    // Keep the click gesture active for Safari's audio and video playback.
    onWatch(record)
  }
  el('save').onclick = () => {
    const record = snapshot()
    dismiss()
    // Use the new show immediately, even if browser storage is unavailable.
    const version = ++revision
    writes = writes.then(() => saveMedia(record)).catch(() => {
      if (version === revision) notify('已应用到本次跨年。浏览器未能保存，请保持页面打开。')
    })
    onApply(record)
  }

  return { open, reopen, dismiss }
}
