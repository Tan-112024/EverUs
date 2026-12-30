import { createClock } from './flip.js'
import { createFireworks } from './fireworks.js'
import { createProjection } from './projection.js'
import { preparePhoto, checkVideo, saveMedia, loadMedia } from './media.js'
import { createEditor } from './editor.js'
import { arrange, soundtrack } from './score.js'
import { analyze } from './analyze.js'
import { importTrack, arrangeMusic } from './remix.js'

const $ = id => document.getElementById(id)
const body = document.body
const target = new Date(2027,0,1,0,0,0).getTime()
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const fireworks = createFireworks($('fireworks'))
const projection = createProjection($('filmCanvas'))
const movie = $('movie')
const sound = soundtrack(() => {
  if (audible) {
    setSound(false)
    notify('配乐暂时无法播放，请轻点右上角的声音按钮。')
  }
})
const ambience = {track:'piano',loop:true,parts:[{start:0,offset:0,length:57.5}]}
// A single uninterrupted build and chorus, with the downbeat at local midnight.
// The album enters 32 beats later, as the strings resolve.
const midnightCue = {track:'midnight',level:.84,parts:[{start:0,offset:0,length:26}]}
const lift = 10, fireLength = 13.5, cardLength = 2.5
const defaultWish = '把想做的事，一件件变成真的。'
const sheet = (src,grid) => Array.from({length:grid*grid},(_,cell) => ({src,grid,cell}))
const spring = sheet('assets/winter.webp',3)
const summer = sheet('assets/summer.webp',3)
const fall = sheet('assets/autumn.webp',3)
const four = sheet('assets/seasons.webp',2)
const demo = [...spring,four[0],...summer,four[1],four[2],...fall.slice(0,8),four[3],fall[8]]
let record = {type:'demo',items:[],prefs:{pace:'fast',wish:defaultWish}}
let showRecord = record, mode = 'idle', scene, sceneTime, cutPlan, shot
let midnightSeen = Date.now() >= target, previewEnd
let mutedByChoice = false, audible = false, paused = false, frozenAt, idleTimer, toastTimer
let wake, videoUrl, videoBlob, stackUrls = [], frame, titleTimeout
const editor = createEditor({
  preparePhoto,checkVideo,saveMedia,demo,notify,
  importMusic: file => importTrack(file, analyze),
  getPlan: arrangement,
  estimate: value => arrangement(value).duration,
  onApply: value => {
    apply(value)
    if (audible) primeVideo()
    notify(audible ? '已设置好年度回忆' : '已设置好年度回忆。跨年前轻点右上角开启声音。')
  },
  onWatch: value => startShow('watch',value)
})

function photos(value) { return value.type === 'demo' ? demo : value.items }
function arrangement(value) {
  const n = photos(value).length
  if (value.music && value.prefs.pace==='custom') {
    return arrangeMusic(n, value.music, value.prefs.fullSong, reduced.matches, value.prefs.peakAt)
  }
  return arrange(n, value.prefs.pace, reduced.matches)
}
function icon(id, name, label) {
  const el = $(id)
  el.querySelector('use').setAttribute('href','#'+name)
  el.title = label
  el.setAttribute('aria-label',label)
}
function notify(message) {
  clearTimeout(toastTimer)
  $('toast').textContent = message
  $('toast').hidden = false
  toastTimer = setTimeout(() => { $('toast').hidden = true },4600)
}

function apply(value) {
  record = value
  const video = value.type === 'video'
  const personal = value.type === 'photos'
  const song = !video && value.music && value.prefs.pace==='custom'
  $('status').textContent = song ? (personal ? value.items.length+' 张照片' : '示例相册')+' · 我的音乐' : personal ? value.items.length+' 张照片 · 音乐卡点' :
    video ? '1 段视频 · 已就绪' : '添加照片或视频'
  stackUrls.forEach(url => URL.revokeObjectURL(url))
  stackUrls = []
  $('stack').classList.toggle('movie',video)
  Array.from($('stack').children).forEach((el,i) => {
    el.removeAttribute('style')
    el.replaceChildren()
    if (personal) {
      const item = value.items[i % value.items.length]
      const url = URL.createObjectURL(item.thumb || item.blob)
      stackUrls.push(url)
      el.style.backgroundImage = 'url("'+url+'")'
      el.style.backgroundSize = 'cover'
      el.style.backgroundPosition = 'center'
    } else if (video && i===2) el.append($('pickVideo').querySelector('svg').cloneNode(true))
  })
  setMovie(value)
}
// The preview proxy shares an origin with other repositories. Never open
// personal storage or offer file imports there.
const memories = $('editMem')
if (['raw.githack.com', 'rawcdn.githack.com'].includes(location.hostname)) {
  memories.removeAttribute('aria-haspopup')
  memories.querySelector('.details span').textContent = '2026 年度回忆'
  $('status').textContent = '示例相册 · 下载离线版'
  memories.onclick = () => window.open('https://github.com/Tan-112024/EverUs/releases/latest', '_blank', 'noopener,noreferrer')
} else {
  memories.disabled = true
  memories.onclick = () => editor.open(record)
  loadMedia().then(value => {
    if (value) {
      value.prefs ||= {pace:'fast',wish:defaultWish}
      apply(value)
    }
  }).catch(error => notify(error.message)).finally(() => { memories.disabled = false })
}

function isFull() { return !!(document.fullscreenElement || document.webkitFullscreenElement || body.classList.contains('immersive')) }
function fullUI() {
  icon('full',isFull() ? 'shrink' : 'expand', isFull() ? '退出全屏' : '全屏')
  reveal()
}
function immersive() {
  body.classList.add('immersive')
  fullUI()
  notify('已进入沉浸模式。轻点画面可以显示按钮。')
}
function full() {
  if (body.classList.contains('immersive')) { body.classList.remove('immersive'); fullUI(); return }
  if (isFull()) {
    const close = document.exitFullscreen || document.webkitExitFullscreen
    close?.call(document)
  } else {
    unlock()
    const root = document.documentElement
    const ask = root.requestFullscreen || root.webkitRequestFullscreen
    if (!ask) return immersive()
    try { Promise.resolve(ask.call(root)).catch(immersive) }
    catch { immersive() }
  }
}
document.addEventListener('fullscreenchange',fullUI)
document.addEventListener('webkitfullscreenchange',fullUI)
$('full').onclick = full

async function keepAwake() {
  if (document.hidden || !navigator.wakeLock || wake && !wake.released) return
  try { wake = await navigator.wakeLock.request('screen') } catch { /* Some iPads require Auto-Lock to be set manually. */ }
}
function reveal() {
  clearTimeout(idleTimer)
  body.classList.remove('quiet')
  if (paused) return
  idleTimer = setTimeout(() => {
    if (paused || $('editor').open || !$('resume').hidden) return
    if (document.activeElement?.matches('button:focus-visible')) return
    document.activeElement?.blur()
    body.classList.add('quiet')
  }, mode==='idle' && !isFull() && scene!=='count' || scene==='end' ? 5500 : 2400)
}
window.addEventListener('pointermove',event => { if (event.pointerType==='mouse') reveal() })
window.addEventListener('pointerdown',() => {reveal();keepAwake()})
window.addEventListener('keydown', e => {
  if ($('editor').open) return
  reveal()
  if (e.key === 'Escape') {
    if (body.classList.contains('immersive')) full()
    else if (mode!=='idle') exitShow()
  }
  if (e.target.closest('button,input') || e.metaKey || e.ctrlKey || e.altKey) return
  if (e.key === ' ' && !$('pausePlay').hidden && !$('transport').hidden) {e.preventDefault();pausePlay()}
  if (e.key === 'ArrowRight' && !$('transport').hidden) next()
  if (e.key.toLowerCase() === 'f') full()
  if (e.key.toLowerCase() === 'm') $('sound').click()
})
function setSound(value) {
  audible = value
  movie.muted = !audible
  icon('sound',value ? 'volume' : 'mute',value ? '关闭声音' : '开启声音')
  sound.enable(value)
}
$('sound').onclick = () => {
  mutedByChoice = audible
  setSound(!audible)
  if (audible && scene === 'video' && !paused) playMovie()
  else primeVideo()
}
function unlock() {
  if (!mutedByChoice && !audible) setSound(true)
  primeVideo()
  keepAwake()
}

function setMovie(value) {
  const blob = value.type === 'video' ? value.items[0].blob : null
  if (blob === videoBlob) return
  movie.pause()
  if (videoUrl) URL.revokeObjectURL(videoUrl)
  videoBlob = blob
  videoUrl = blob && URL.createObjectURL(blob)
  if (videoUrl) movie.src = videoUrl
  else movie.removeAttribute('src')
  movie.load()
}
function primeVideo() {
  if (!videoUrl || scene === 'video') return
  movie.muted = !audible
  // Use the same media element during the gesture and after the fireworks.
  movie.play().catch(()=>{})
  movie.pause()
  movie.currentTime = 0
}
function playMovie() {
  movie.muted = !audible
  $('resume').hidden = true
  movie.play().catch(error => {
    if (scene !== 'video' || paused || error.name === 'AbortError') return
    $('resume').hidden = false
    $('resume').querySelector('span').textContent = movie.error ? '视频无法播放，进入片尾' : '轻点播放视频'
    reveal()
  })
}
$('resume').onclick = () => { if (movie.error) finish(); else playMovie() }
movie.onended = () => { if (scene === 'video') finish() }

function stage(value) {
  if (scene === 'fire') {
    fireworks.stop()
    sound.endEffect()
  }
  if (scene === 'video') movie.pause()
  scene = value
  sceneTime = performance.now()
  paused = false
  body.dataset.scene = scene
  const idle = mode === 'idle'
  $('exit').hidden = idle
  $('exit').querySelector('span').textContent = mode === 'preview' ? '退出预演' : mode === 'watch' ? '返回编辑' : '返回首页'
  document.querySelector('footer').hidden = !idle
  $('preview').querySelector('span').textContent = midnightSeen ? '重温跨年' : '预演跨年'
  $('transport').hidden = idle || scene === 'end'
  $('resume').hidden = true
  $('pausePlay').hidden = scene!=='album' && scene!=='video'
  icon('pausePlay','pause','暂停')
  $('chapter').textContent = {count:'倒计时', fire:'零点烟花', intro:'年度回忆', album:'音乐卡点', video:'年度视频'}[scene] || ''
  $('track').firstElementChild.style.transform = 'scaleX(0)'
  $('replay').hidden = scene !== 'end'
  $('toast').hidden = true
  if (scene==='fire') {
    showClock(mode==='live' ? Date.now() : target)
    fireworks.start()
    sound.effect()
    if (mode === 'live') body.classList.add('quiet')
  }
  if (value==='end') {
    clearTimeout(idleTimer)
    body.classList.add('quiet')
    titleTimeout = setTimeout(reveal, 4600)
  }
}
function startShow(kind, value) {
  const continuing = kind === 'live' && mode === 'idle' && scene === 'count'
  clearTimeout(titleTimeout)
  showRecord = value
  mode = kind
  $('wishText').textContent = value.prefs.wish || defaultWish
  body.classList.toggle('fromVideo',value.type==='video')
  setMovie(value)
  if (kind !== 'live') unlock()
  if (value.type!=='video') {
    cutPlan = arrangement(value)
    // Decode persisted local audio while the opening card / fireworks are visible.
    if (cutPlan.loadBuffer) cutPlan.loadBuffer().catch(() => {})
    projection.prepare(photos(value))
  }
  cancelAnimationFrame(frame)
  if (kind === 'watch') {
    stage('intro')
    sound.stop(.35)
  } else {
    if (kind==='live') {
      if (!continuing || Math.abs(sound.now()-lift) > .08) sound.play(midnightCue, lift)
      stage('fire')
    } else {
      previewEnd = performance.now()+lift*1000
      sound.play(midnightCue)
      stage('count')
    }
  }
  if (kind!=='live') reveal()
  tick()
}

function beginRecap() {
  if (showRecord.type==='video') {
    stage('video')
    movie.currentTime = 0
    playMovie()
  } else {
    shot = 0
    projection.draw(0,0,'solo')
    stage('album')
    sound.play(cutPlan)
  }
}
function finish(skipped = false) {
  if (scene==='video' || skipped) sound.play(ambience)
  else if (cutPlan?.track==='custom') sound.stop(.05)
  stage('end')
}
function exitShow() {
  const fromEditor = mode==='watch'
  cancelAnimationFrame(frame)
  clearTimeout(titleTimeout)
  mode = 'idle'
  projection.destroy()
  setMovie(record)
  showRecord = record
  cutPlan = null
  sound.play(ambience)
  stage(midnightSeen ? 'after':'home')
  tick()
  if (fromEditor) editor.reopen()
  reveal()
}
function pausePlay() {
  if (scene!=='album' && scene!=='video') return
  paused = !paused
  if (scene==='video') { if (paused) movie.pause(); else playMovie() }
  else {
    if (paused) frozenAt = sound.now()
    sound.freeze(paused)
  }
  icon('pausePlay',paused?'play':'pause',paused?'继续':'暂停')
  reveal()
}
function next(manual=true) {
  if (scene==='count') {
    sound.play(midnightCue,lift)
    stage('fire')
  } else if (scene==='fire') {
    if (manual) sound.play(midnightCue,lift+fireLength)
    stage('intro')
  }
  else if (scene==='intro') beginRecap()
  else if (scene==='album' || scene==='video') finish(true)
  if (manual && scene!=='end') reveal()
}
$('next').onclick = next
$('pausePlay').onclick = pausePlay
$('preview').onclick = () => startShow('preview',record)
$('exit').onclick = exitShow
$('replay').onclick = () => startShow(mode==='watch' ? 'watch' : 'preview', showRecord)

const showClock = createClock($('clock'))
function liveClock() {
  if (midnightSeen) {
    if (mode==='idle') showClock(Date.now())
    return
  }
  const remaining = target-Date.now()
  // Actual midnight always interrupts tests, even an open editor or a paused album.
  if (remaining<=0) {
    midnightSeen = true
    editor.dismiss()
    projection.destroy()
    startShow('live',record)
    return
  }
  if (mode!=='idle') return
  if (remaining <= lift*1000) {
    if (scene!=='count') {
      sound.play(midnightCue, lift-remaining/1000)
      stage('count')
      body.classList.add('quiet')
    }
  } else if (scene!=='home') stage('home')
  showClock(Date.now())
}
function tick() {
  const elapsed = (performance.now()-sceneTime)/1000
  if (mode==='idle') { liveClock(); return }
  let progress = 0
  if (scene==='count') {
    const ms = previewEnd-performance.now()
    if (ms<=0) stage('fire')
    else { showClock(target-ms); progress=1-ms/10000 }
  } else if (scene==='fire' || scene==='intro') {
    if (scene==='fire') showClock(mode==='live' ? Date.now() : target+elapsed*1000)
    const length = scene==='fire' ? fireLength : cardLength
    const from = scene==='fire' ? lift : lift+fireLength
    const position = mode === 'watch' ? elapsed : Math.max(0,sound.now()-from)
    progress = position/length
    if (progress>=1) next(false)
  } else if (scene==='album') {
    const {duration,shots} = cutPlan
    const pos = paused ? frozenAt : sound.now()
    progress = pos/duration
    if (pos>=duration) finish()
    else {
      while (shot < shots.length-1 && pos >= shots[shot+1].time) shot++
      const current = shots[shot]
      const end = shots[shot+1]?.time ?? duration
      const span = end - current.time
      const fraction = (pos-current.time)/span
      // Reduce camera travel at speed, then let the closing photograph settle.
      const motion = shot === shots.length-1 ? Math.min(1, fraction*3)
        : .5 + (fraction-.5)*Math.min(1, span/.8)
      projection.draw(current.index, motion, current.layout)
    }
  } else if (scene==='video') progress = movie.duration ? movie.currentTime/movie.duration : 0
  if (scene!=='end') {
    $('track').firstElementChild.style.transform = 'scaleX('+Math.min(1,progress)+')'
    frame = requestAnimationFrame(tick)
  }
}

stage(midnightSeen ? 'after':'home')
sound.play(ambience)
keepAwake()
liveClock()
setInterval(liveClock,50)
reveal()
$('editor').addEventListener('close',() => { if (mode==='idle') reveal() })
document.addEventListener('visibilitychange',() => {
  if (!document.hidden) { liveClock();keepAwake() }
})
