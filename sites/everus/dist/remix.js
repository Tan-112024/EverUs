// Only the compressed file and its feature map go into IndexedDB. Keep one
// decoded track shared between the import, the preview and the midnight show.
let recent
function openBuffer(blob) {
  if (recent?.blob === blob) return recent.ready
  const ready = (async () => {
    const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext
    const ctx = new Offline(2, 1, 44100)
    const bytes = await blob.arrayBuffer()
    return ctx.decodeAudioData(bytes)
  })()
  recent = { blob, ready }
  ready.catch(() => { if (recent?.ready === ready) recent = null })
  return ready
}

// The 4:1 downmix is separate from playback. No audio samples leave the device.
function downmix(audio) {
  const left = audio.getChannelData(0)
  const right = audio.numberOfChannels > 1 ? audio.getChannelData(1) : left
  const samples = new Float32Array(Math.floor(left.length/4))
  let maximum = 0
  for (let i=0; i<samples.length; i++) {
    const j = i * 4
    const l = left[j]+left[j+1]+left[j+2]+left[j+3]
    const r = right[j]+right[j+1]+right[j+2]+right[j+3]
    const s = .125*(l+r)
    samples[i] = Math.abs(s) < Math.abs(l)*.0125 ? .25*l : s
    maximum = Math.max(maximum, Math.abs(samples[i]))
  }
  if (!(maximum > .00001)) throw Error('音乐里没有检测到声音，请更换文件。')
  return samples
}

function measure(analyze, samples, rate) {
  // A Blob worker keeps the single-file Mac version self-contained. A blocked
  // worker (e.g. a strict embedded browser) uses the same analyser in-page.
  return new Promise((resolve, reject) => {
    let url, worker, done = false
    function release() {
      done = true
      worker?.terminate()
      if (url) URL.revokeObjectURL(url)
    }
    function fallback() {
      if (done) return
      release()
      setTimeout(() => {
        try { resolve(analyze(samples,rate)) }
        catch { reject(Error('无法分析这首音乐，请换一个文件。')) }
      }, 0)
    }
    try {
      const code = 'onmessage = e => postMessage((' + analyze.toString() + ')(e.data,' + rate + '))'
      url = URL.createObjectURL(new Blob([code], {type:'text/javascript'}))
      worker = new Worker(url)
      worker.onerror = event => { event.preventDefault(); fallback() }
      worker.onmessage = event => { release(); resolve(event.data) }
      worker.postMessage(samples)
    } catch { fallback() }
  })
}

export async function importTrack(file, analyze) {
  if (!file?.size) throw Error('音乐文件为空，请重新选择。')
  let audio
  try { audio = await openBuffer(file) }
  catch { throw Error('这首音乐无法解码，请选择可播放的 MP3、M4A 或 WAV 文件。') }
  if (audio.duration < 1) throw Error('音乐不足一秒，请选择长一些的片段。')
  const analysis = await measure(analyze, downmix(audio), audio.sampleRate/4)
  analysis.duration = audio.duration
  return { blob:file, name:file.name || '本地音乐', analysis }
}

function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo,x)) }
function nearest(beats, time, fallback = time) {
  let lo=0, hi=beats.length
  while (lo<hi) {
    const mid = (lo+hi)>>1
    if (beats[mid]<time) lo=mid+1
    else hi=mid
  }
  const left=beats[lo-1] ?? -Infinity, right=beats[lo] ?? Infinity
  const t=time-left < right-time ? left : right
  return Math.abs(time-t)<.55 ? t : fallback
}

function excerpt(map, count, entire, reduced) {
  const length=map.duration, beats=map.beats
  const target = Math.min(1+count*2.6, 7 + count*(reduced ? 1.15 : .55))
  const step = map.bpm ? 60/map.bpm : .5
  // Prefer complete bars. Keep some time after the high point for the last photo.
  const desired = Math.max(3, Math.round(target / (4*step))*4*step)
  let offset=0, end=length
  if (!entire && desired < length*.92) {
    const start = clamp(map.peak - desired*.79, 0, length-desired)
    offset = start===0 ? 0 : clamp(nearest(beats,start),0,length-desired+.5)
    end = start >= length-desired ? length : Math.min(length,nearest(beats,offset+desired))
  }
  const clipLength = end-offset
  const repeats = Math.max(1, Math.ceil((count-1)*(reduced ? .75 : .24)/clipLength))
  return { offset,clipLength,repeats, duration:clipLength*repeats, peak:map.peak }
}

// Extend a measured pulse only across gaps (quiet intro, held chords and tails).
function grid(map, range) {
  const {offset,clipLength,repeats} = range
  const step = map.bpm>0 ? 60/map.bpm : .5
  const pulse = [0]
  function add(time) {
    const start = pulse.at(-1), gap = time-start
    if (gap<step*.35) return
    const n = Math.max(1, Math.round(gap / step))
    for (let j=1;j<=n;j++) pulse.push(start + j*gap/n)
  }
  for (const t of map.beats) if (t>offset && t<offset+clipLength) add(t-offset)
  add(clipLength)
  if (pulse.at(-1)<clipLength-.001) pulse.push(clipLength)
  const n = pulse.length-1
  for (let j=1; j<repeats; j++) {
    for (let i=1; i<=n; i++) pulse.push(j*clipLength+pulse[i])
  }
  return pulse
}

// Integrate the perceived intensity over the chosen excerpt. The narrow
// emphasis around the strongest sustained passage gives a gradual run-up,
// a burst, then a release. Silence alone cannot become the climax.
function rhythm(map, range) {
  const {energy, peak} = map
  const sorted = energy.slice().sort((a,b)=>a-b)
  const low = sorted[Math.floor(sorted.length*.08)] || 0
  const spread = Math.max(.13,(sorted[Math.floor(sorted.length*.95)] || 0) - low)
  const width = clamp(range.clipLength*.102, .6, 7)
  return time => {
    const local = time % range.clipLength
    const t = range.offset+local
    const index = clamp(Math.floor(2*t),0,energy.length-1)
    const level = energy[index] || 0
    const raw = (2*level + (energy[index-1] ?? level) + (energy[index+1] ?? level))*.25
    const e = clamp((raw-low)/spread,0,1)
    const u = local/range.clipLength
    const accent = Math.exp(-.5*((t-peak)/width)**2)
    const rise = .66 + .46*u
    return (.25 + .39*e + .75*e**2)*rise + accent*(1.35+1.55*e)
  }
}

function chooseCuts(count, pulse, hold, density, minimum) {
  const result = [0]
  if (count===1) return result
  if (count===2) return [0,hold]
  const points = []
  let volume = 0
  for (let i=1; i<pulse.length && pulse[i-1]<hold; i++) {
    const from = pulse[i-1], to = Math.min(hold,pulse[i])
    const divisions = to-from>=4*minimum ? 4 : to-from>=2*minimum ? 2 : 1
    const gap = (to-from)/divisions
    for (let j=1; j<=divisions; j++) {
      const t = from+gap*j
      volume += gap*density(t-gap*.5)
      const bias = j===divisions ? 0 : j*2===divisions ? .32 : .54
      if (t <= hold-minimum+.00001) points.push({t,volume,bias})
    }
  }
  // Reserve enough distinct future instants, even for an unusually dense album.
  const latest = []
  let end=hold
  for (let i=points.length-1; i>=0 && latest.length<count-2; i--) {
    if (points[i].t > end-minimum+.00001) continue
    latest.push(i)
    end = points[i].t
  }
  if (latest.length < count-2 || end < minimum-.00001) {
    // Very short loops may not have enough subdivisions. Follow the same
    // intensity integral with a floor on shot length so no photos are lost.
    let j=0
    for (let i=1; i<count-1; i++) {
      const goal = volume*i/(count-1)
      while (j<points.length && points[j].volume<goal) j++
      const left = points[j-1] || {t:0,volume:0}
      const right = points[j] || {t:hold,volume}
      const fraction = (goal-left.volume)/(right.volume-left.volume)
      const ideal = left.t+(right.t-left.t)*fraction
      result.push(clamp(ideal,result.at(-1)+minimum,hold-minimum*(count-1-i)))
    }
    return [...result,hold]
  }
  const scale = (count-1)/volume
  let cursor=0
  for (let i=1; i<count-1; i++) {
    const until = latest.pop()
    while (cursor<until && points[cursor].t < result.at(-1)+minimum-.00001) cursor++
    let best=cursor, cost=Infinity
    for (let j=cursor; j<=until; j++) {
      const point = points[j]
      const delta = point.volume*scale-i
      if (delta>cost) break
      const distance = Math.abs(delta)+point.bias
      if (distance<cost) { best=j; cost=distance }
    }
    result.push(points[best].t)
    cursor=best+1
  }
  return [...result,hold]
}

export function arrangeMusic(count, music, entire=false, reduced=false, peakAt) {
  const map = {...music.analysis}
  if (Number.isFinite(peakAt)) map.peak = clamp(peakAt,0,map.duration)
  const range = excerpt(map, count, entire, reduced)
  const pulse = grid(map,range)
  const {duration,offset} = range
  const minimum = reduced ? .34 : .115
  const limit = Math.max((count-1)*minimum,duration*.52)
  const target = duration - Math.min(2, duration*.16)
  const hold = clamp(nearest(pulse,target), limit, duration-Math.min(.65,duration*.18))
  const cuts = chooseCuts(count,pulse,hold,rhythm(map,range),minimum)
  const shots = cuts.map((time,index) => {
    const span = (cuts[index+1] ?? duration) - time
    const simple = index<2 || index===count-1 || span<.48 || reduced
    const layout = simple ? 'solo' : index%13===6 ? 'split' : index%13===7 ? 'trio' : 'solo'
    return {index,time,layout}
  })
  return {...range,track:'custom',shots,parts:[{start:0,offset,length:duration}],
    loadBuffer:() => openBuffer(music.blob)}
}
