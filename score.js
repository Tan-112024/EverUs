// Measured from the two bundled recordings. Values are audio seconds, not a frame count.
const pop = [0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0, 5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0, 9.5, 10.0, 10.5, 11.0, 11.5, 12.0, 12.5, 13.0, 13.5, 14.0, 14.5, 15.0, 15.5, 16.0, 16.503, 17.0, 17.5, 18.0, 18.504, 19.0, 19.5, 20.0, 20.505, 21.005, 21.505, 22.005, 22.505, 23.002, 23.505, 24.005, 24.505, 25.005, 25.503, 26.003, 26.505, 27.005, 27.505, 28.005, 28.505, 29.005, 29.505, 30.005, 30.505, 31.003, 31.505, 32.005, 32.503, 33.005, 33.505, 34.005, 34.502, 35.005, 35.505, 36.005, 36.505, 37.005, 37.505, 38.005, 38.505, 39.003, 39.505, 40.003, 40.505, 41.005, 41.505, 42.003, 42.505, 43.005, 43.505, 44.007, 44.505, 45.005, 45.505, 46.005, 46.502, 47.005, 47.505, 48.005, 48.505, 49.003, 49.505, 50.005, 50.505, 51.005, 51.505, 52.005, 52.505, 53.005, 53.505, 54.005, 54.505, 55.001, 55.505, 56.003]
const piano = [0.027, 0.415, 0.805, 1.195, 1.591, 1.995, 2.4, 2.804, 3.205, 3.61, 4.017, 4.414, 4.807, 5.211, 5.614, 6.035, 6.456, 6.865, 7.275, 7.688, 8.085, 8.484, 8.878, 9.281, 9.685, 10.085, 10.473, 10.894, 11.297, 11.715, 12.13, 12.544, 12.958, 13.36, 13.765, 14.171, 14.579, 14.98, 15.377, 15.784, 16.185, 16.58, 16.977, 17.366, 17.757, 18.165, 18.567, 18.984, 19.395, 19.811, 20.229, 20.645, 21.062, 21.456, 21.856, 22.261, 22.67, 23.081, 23.497, 23.891, 24.29, 24.69, 25.088, 25.51, 25.929, 26.331, 26.74, 27.151, 27.55, 27.949, 28.346, 28.75, 29.154, 29.551, 29.951, 30.355, 30.761, 31.174, 31.579, 32.009, 32.432, 32.835, 33.241, 33.649, 34.05, 34.451, 34.855, 35.266, 35.674, 36.074, 36.47, 36.866, 37.258, 37.675, 38.09, 38.509, 38.938, 39.35, 39.76, 40.165, 40.569, 40.965, 41.36, 41.755, 42.147, 42.551, 42.953, 43.359, 43.757, 44.167, 44.577, 44.971, 45.359, 45.775, 46.184, 46.59, 46.999, 47.401, 47.803, 48.214, 48.617, 49.026, 49.436, 49.825, 50.217, 50.626, 51.029, 51.436, 51.843]

function phrases(n, gentle) {
  const parts = []
  if (gentle) {
    // Extend at a phrase boundary for long albums, keeping the final cadence only once.
    let left = n * 4
    while (left > 144) { parts.push([0, 96]); left -= 96 }
    parts.push([Math.max(0,128 - Math.ceil(left / 8)*8),128])
  } else {
    // Keep the build and the closing hook together even in a short edit.
    let beats = Math.min(112, Math.max(8, Math.ceil(Math.min(n*2.5,n*1.25+8) / 8)*8))
    if (n > 100) beats += Math.ceil((n-100)/16)*16
    if (beats <= 32) parts.push([112-beats,112])
    else if (beats <= 64) parts.push([80-beats,48],[80,112])
    else {
      // Extend by complete eight-second phrases as more photos are added.
      let extra = Math.max(0, beats - 112)
      parts.push([Math.max(0,112-beats),48])
      while (extra > 0) {
        const span = Math.min(extra,64)
        parts.push([48,48+span])
        extra -= span
      }
      parts.push([48,112])
    }
  }
  return parts
}

// A quarter beat is 125 ms on the pop track. Reserve the resolving
// measure for a single held photo. Make all other shots progressively shorter.
function cutLengths(count, slots, units, gentle) {
  if (count === 1) return [slots * units]
  const n = count - 1
  const hold = Math.min(gentle ? 6 : 4, slots - n) * units
  const body = slots * units - hold
  if (units === 4 && count >= 12) {
    // Solve for whole bars, half bars, beats, eighths and a final short roll.
    // The roll always ends on the downbeat, even with an odd photo count.
    const roll = count < 24 ? 0 : Math.min(12, 4*Math.max(1, Math.round(count/48)))
    const bars = Math.max(1, Math.round((body/8 - n/4) / 4))
    const middle = n - bars - roll
    const extra = (body - 16*bars - roll)/2 - middle
    const halves = Math.max(1, Math.round((extra - middle*.36)/3))
    const beats = extra - 3*halves
    const eighths = middle - halves - beats
    if (beats >= 0 && eighths >= 0) {
      return [ ...Array(bars).fill(16), ...Array(halves).fill(8),
        ...Array(beats).fill(4), ...Array(eighths).fill(2), ...Array(roll).fill(1), hold ]
    }
  }
  // Short albums, piano, and reduced motion keep a smooth, quantized taper.
  const slope = gentle ? .5 : .75
  let previous = 0
  const lengths = Array.from({ length:n }, (_, i) => {
    const x = (i+1)/n
    const edge = Math.round((body-n)*x*(1+slope*(1-x)))
    const span = edge - previous + 1
    previous = edge
    return span
  })
  return [...lengths.sort((a,b) => b-a), hold]
}

export function arrange(count, pace, reduced = false) {
  const gentle = pace === 'gentle'
  const markers = gentle ? piano : pop
  const parts = []
  const ticks = []
  let duration = 0
  for (const [a,b] of phrases(count, gentle)) {
    const offset = markers[a]
    const length = markers[b]-offset
    for (let i = a; i < b; ++i) ticks.push(duration + markers[i]-offset)
    parts.push({ start: duration, offset, length })
    duration += length
  }
  ticks.push(duration)
  const slots = ticks.length-1
  const units = gentle || reduced ? 1 : 4
  const lengths = cutLengths(count, slots, units, gentle)
  // Interpolate within the measured beats, never against a separate timer.
  let cursor = 0
  const shots = lengths.map((length, i) => {
    const beat = Math.floor(cursor / units)
    const time = ticks[beat] + (ticks[beat+1]-ticks[beat]) * (cursor % units) / units
    cursor += length
    const phase = (i + 8) % 13
    const layout = reduced || i < 2 || i === count-1 || length < units ? 'solo'
      : phase === 1 || phase === 8 ? 'split' : phase === 2 ? 'trio' : 'solo'
    return { time, index:i, layout }
  })
  return { shots, duration, parts, track:gentle ? 'piano' : 'pop' }
}

// Schedule each musical phrase once. The visual clock reads from the same audio
// timeline, so background throttling and missed animation frames cannot add drift.
export function soundtrack(onError) {
  let context, gain, enabled = false, serial = 0, playing, sources = []
  const buffers = new Map()
  // Load the compressed originals once. Decoding waits for the audio gesture.
  function readClip(name) {
    return fetch(document.getElementById(name).src)
      .then(response => response.ok ? response.arrayBuffer() : null).catch(() => null)
  }
  const loading = new Map(['midnight','bloom','pop','piano'].map(name => [name, readClip(name)]))
  function now() {
    if (!playing) return 0
    return playing.position + (playing.frozen ? 0 : playing.audioClock ?
      context.currentTime - playing.at : performance.now()/1000 - playing.at)
  }
  function prepare(name) {
    if (!context || buffers.has(name)) return
    const data = loading.get(name)
    loading.delete(name)
    buffers.set(name, Promise.resolve(data).then(bytes => bytes || readClip(name))
      .then(bytes => context.decodeAudioData(bytes)).catch(() => { buffers.delete(name); return null }))
  }
  function clear(fade = 0) {
    ++serial
    if (sources.length) {
      const time = context.currentTime
      if (fade && gain) {
        gain.gain.cancelScheduledValues(time)
        gain.gain.setTargetAtTime(0,time,fade/5)
      }
      for (const source of sources) source.stop(time + fade)
      sources = []
    }
  }
  function schedule() {
    if (!playing || !enabled || playing.frozen || !context) return
    const id = ++serial
    const {track, parts, loop, level = loop ? .66 : .92} = playing.plan
    const {loadBuffer,clipLength,repeats} = playing.plan
    if (!loadBuffer) prepare(track)
    const ready = loadBuffer ? loadBuffer().catch(() => null) : buffers.get(track)
    ready.then(buffer => {
      if (id !== serial) return
      if (!buffer) { onError(); return }
      const pos = now()
      const base = context.currentTime
      if (context.state === 'running') Object.assign(playing, {audioClock:true, position:pos, at:base})
      gain = context.createGain()
      gain.gain.setValueAtTime(0,base)
      if (loadBuffer) {
        const remaining = playing.plan.duration-pos
        if (remaining<=0) return
        const fade = Math.min(1.6,playing.plan.duration*.12)
        const attack = Math.min(.12,remaining*.16)
        const end = base+remaining
        const target = level*Math.min(1,(remaining-attack)/fade)
        gain.gain.linearRampToValueAtTime(target,base+attack)
        gain.gain.setValueAtTime(target,Math.max(base+attack,end-fade))
        gain.gain.linearRampToValueAtTime(0,end)
      } else gain.gain.linearRampToValueAtTime(level, base + (loop ? .8 : .008))
      gain.connect(context.destination)
      for (let i=0; i<parts.length; i++) {
        const {start,offset,length} = parts[i]
        const tail = i === parts.length-1 && !loop && !loadBuffer
        const skip = Math.max(0, pos-start)
        if (!loop && skip >= (tail ? buffer.duration-offset : length)) continue
        const source = context.createBufferSource()
        source.buffer = buffer
        source.connect(gain)
        source.loop = !!loop || repeats > 1
        if (source.loop) {
          source.loopStart = offset
          source.loopEnd = offset+(clipLength || length)
        }
        const when = base + Math.max(0,start-pos)
        source.start(when, offset + (source.loop ? skip % (clipLength || length) : skip))
        if (!loop && !tail) source.stop(when + length-skip)
        sources.push(source)
      }
    })
  }
  let effectSource, effectStart
  function endEffect() {
    effectStart = null
    effectSource?.stop()
    effectSource = null
  }
  function effect(start = performance.now()) {
    endEffect()
    effectStart = start
    if (!enabled || !context) return
    prepare('bloom')
    buffers.get('bloom').then(buffer => {
      const skipped = (performance.now()-start)/1000
      if (effectStart !== start || !enabled || !buffer || skipped >= buffer.duration) return
      effectSource = context.createBufferSource()
      effectSource.buffer = buffer
      const volume = context.createGain()
      volume.gain.value = .32
      effectSource.connect(volume)
      volume.connect(context.destination)
      effectSource.start(0,skipped)
    })
  }
  function enable(value) {
    enabled = value
    if (enabled) {
      try {
        context ||= new (window.AudioContext || window.webkitAudioContext)()
        context.resume().catch(onError)
        prepare('midnight')
        prepare('bloom')
        prepare('pop')
        prepare('piano')
      } catch { onError(); return }
    }
    if (effectStart != null) effect(effectStart)
    clear(.1)
    schedule()
  }
  function play(plan, position = 0) {
    clear(.3)
    playing = { plan, position, at:performance.now()/1000, audioClock:false }
    schedule()
  }
  function freeze(value) {
    if (!playing || playing.frozen === value) return
    const position = now()
    clear(.03)
    Object.assign(playing,{frozen:value, position, audioClock:false, at:performance.now()/1000})
    if (!value) schedule()
  }
  return {enable,play,now,freeze,effect,endEffect,stop(fade=.5) {clear(fade);playing=null}}
}
