// Worker-safe mono beat tracker. Only envelopes (200 values/sec) survive each pass.
export function analyze(samples, rate) {
  const duration = samples.length / rate, fps = 200
  const n = Math.ceil(fps * duration), frames = () => new Float32Array(n)
  const arr = m => Array(m).fill(0)
  const clip = x => Math.max(0, Math.min(x, 1))
  const quantile = (a, f) => a.slice().sort()[Math.floor(f*a.length)] || 0
  const round = x => Math.round(x * 1000) / 1000
  const wave = arr(96), energy = arr(Math.ceil(2*duration))
  const out = {duration, bpm:0, beats:[], confidence:0, energy, peak:duration/2, wave}
  if (!n) return out

  // Five-band transient detector. Subtract the slower amplitude in each band
  // to suppress sustained notes and keep attacks even in quieter passages.
  const bands = [155, 500, 1800, 4200].map(f => 1-Math.exp(-2*Math.PI*f/rate))
  const state = arr(4), levels = arr(5), short = arr(5), slow = arr(5)
  const strength = frames()
  let maximum = 0, maxAttack = 0
  for (let i=0, p=0; i<n; ++i) {
    const end = Math.min(samples.length, Math.round((i+1)*rate/fps))
    let power=0
    levels.fill(0)
    for (;p<end;p++) {
      const x = samples[p] || 0
      power += x*x
      let last = 0
      for (let b=0; b<4; b++) {
        state[b] += bands[b]*(x-state[b])
        levels[b] += (state[b]-last)**2
        last = state[b]
      }
      levels[4] += (x-last)**2
    }
    wave[Math.floor(96*i/n)] += power
    energy[Math.floor(i/100)] += power
    maximum = Math.max(maximum, power)
    for (let b=0; b<5; b++) {
      const level = Math.sqrt(levels[b])
      short[b] += .6*(level-short[b])
      strength[i] += (b===0 ? 1.6 : 1)*Math.max(0,short[b]-slow[b]*1.08) / (.04 + Math.sqrt(slow[b]))
      slow[b] += .25*(short[b]-slow[b])
    }
    maxAttack = Math.max(maxAttack, strength[i])
  }
  if (maximum < 1e-9) { energy.fill(0); wave.fill(0); return out }
  const top = Math.max(...wave)
  wave.forEach((x,i) => wave[i] = round((x/top)**.32))
  const scale = Math.max(quantile(strength,.98), maxAttack*.1, .0001)
  const flux = frames()
  let sum = 0, loud = 0
  const density = arr(energy.length)
  for (let i=0; i<n; i++) {
    flux[i] = Math.min(2, (.5*strength[i] + .25*((strength[i-1]||0)+(strength[i+1]||0)))/scale)
    sum += flux[i]
    density[Math.floor(i/100)] += flux[i]
  }
  for (let i=0; i<energy.length; i++) {
    energy[i] = energy[i]**.35 * (1+Math.min(.55, density[i]/28))
    loud = Math.max(loud,energy[i])
  }
  let best = 0
  for (let i=0; i<energy.length; i++) {
    let area = 0
    for (let j=-5; j<=5; j++) area += (6-Math.abs(j))*(energy[i+j]||0)
    const center = Math.min(duration,(i+.5)/2)
    if (area>best || (area===best && Math.abs(center-duration/2)<Math.abs(out.peak-duration/2))) {
      best=area
      out.peak=center
    }
  }
  energy.forEach((x,i) => energy[i]=round(x/loud))
  if (duration<1.5 || !sum) return out

  // Match up to four beats of the onset envelope and mildly favor pop tempi.
  const ac = new Float64Array(Math.min(810,n))
  // Remove local background so changes in volume alone cannot imply a beat.
  for (let i=0; i<n; i++) flux[i] -= density[Math.floor(i/100)]/100
  for (let lag=0; lag<ac.length; lag++) {
    let v=0
    for (let i=lag; i<n; i++) v += flux[i]*flux[i-lag]
    ac[lag] = v
  }
  if (!ac[0]) return out
  const corr = t => {
    const i=Math.floor(t)
    return ((ac[i]||0)*(i+1-t) + (ac[i+1]||0)*(t-i))/ac[0]
  }
  let period = 0
  best = 0
  for (let p=60; p<=200; p+=.25) {
    const bpm = fps*60/p
    const score = (.44*corr(p)+.24*corr(2*p)+.15*corr(3*p)+.17*corr(4*p)) *
      (1-.2*((bpm-125)/75)**2)
    if (score>best) {best=score;period=p}
  }
  // Distinguish a clear subdivision from a slower, alternating accent.
  if (period>=120 && corr(period*.5)>.30*corr(period) && corr(period*.5)>.06) period/=2
  if (best<.06 || duration*fps<period*3) return out

  // Dynamic programming finds a continuous path through the strongest
  // accents, bridging missing beats and tolerating gradual tempo changes.
  const score = frames(), prev = new Int32Array(n)
  const min=Math.round(.74*period), max=Math.round(1.3*period)
  // A broad, weak correlation peak can indicate tempo drift. In this case
  // give the locally tracked period more weight than the global estimate.
  const lock = 20 + 90*clip((best-.13)/.07)
  const penalty = Array.from({length:max+1}, (_,i)=>lock*(i/period-1)**2)
  const tempo = strength
  let last=0
  for (let i=0;i<n;i++) {
    prev[i]=-1
    for (let gap=min; gap<=max && gap<=i; gap++) {
      const v = score[i-gap]-penalty[gap]-23*(gap/tempo[i-gap]-1)**2
      if (v>score[i]) {score[i]=v;prev[i]=i-gap}
    }
    tempo[i] = prev[i]<0 ? period : .6*tempo[prev[i]] + .4*(i-prev[i])
    score[i] += Math.max(0,flux[i])
    if (score[i] > score[last]) last=i
  }
  const path=[]
  for (let i=last;i>=0;i=prev[i]) path.push(i)
  path.reverse()
  const a=path.findIndex(i=>flux[i]>.22)
  let b=path.length-1
  while (b>=0 && flux[path[b]]<=.22) b--
  if (a<0 || b-a<3) return out
  out.beats = path.slice(a,b+1).map(i=>Math.max(0,(i-1)/fps))
  out.confidence = round(clip((best-.045)*2.6))
  out.bpm = Math.round(600*(b-a)/(out.beats.at(-1)-out.beats[0]))/10
  return out
}
