// Run with node qa/analyze.mjs. ffmpeg decodes only the bundled, original assets.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { analyze } from '../sites/everus/dist/analyze.js'

const standalone = Function('return (' + analyze.toString() + ')')()
function measure(samples, rate) {
  const r = standalone(samples, rate)
  assert.equal(r.duration, samples.length / rate)
  assert.equal(r.wave.length, 96)
  assert.equal(r.energy.length, Math.ceil(2 * r.duration))
  for (const x of [...r.wave, ...r.energy, r.confidence]) assert(x >= 0 && x <= 1)
  assert(r.peak >= 0 && r.peak <= r.duration)
  r.beats.forEach((t,i) => assert(t >= 0 && t < r.duration && (!i || t > r.beats[i-1])))
  return r
}

function checkTiming(result, ref, bpm, limit) {
  assert(Math.abs(result.bpm - bpm) < .5, `expected ${bpm}, got ${result.bpm}`)
  assert.equal(result.beats.length, ref.length)
  const err = ref.map((t,i) => Math.abs(t-result.beats[i])).sort((a,b)=>a-b)
  const p90 = err[Math.floor(.9 * err.length)]
  assert(p90 < limit, `timing error ${p90} at ${bpm} bpm`)
  return Math.round(1000 * p90)
}

for (const rate of [12000, 22050, 24000]) {
  for (const bpm of [60, 72, 83, 96, 103, 120, 128, 139, 150, 164, 177, 190]) {
    const samples = new Float32Array(24*rate), ref=[]
    for (let time=.243; time<23; time+=60/bpm) {
      ref.push(time)
      samples[Math.floor(rate*time)] = ref.length%4 ? .45 : 1
    }
    checkTiming(measure(samples, rate), ref, bpm, .016)
  }
}

const rate=12000, sweep=new Float32Array(rate*40), ref=[]
for (let t=.31; t<40; t+=60/(108+.6*t)) {
  sweep[Math.floor(rate*t)]=1
  ref.push(t)
}
checkTiming(measure(sweep,rate), ref, 120, .016)
let seed=32
const random=() => (seed=seed*16807%2147483647)/2147483647-.5
const noise = new Float32Array(rate*32).map((_,i) => random()*(i>=rate*19 && i<rate*24 ? .9 : .1))
const loud=measure(noise,rate)
assert(loud.peak>19 && loud.peak<24)
assert(loud.energy[42] > 2*loud.energy[26])
for (const signal of [noise, new Float32Array(0), new Float32Array(rate*8), noise.map(x=>x*1e-7),
  noise.map((_,i)=>Math.sin(2*Math.PI*440*i/rate)), noise.map(()=>random()>.4998?1:0)]) {
  const r=measure(signal,rate)
  assert.deepEqual([r.bpm, r.confidence, r.beats.length], [0,0,0])
}
console.log('Synthetic clicks (60–190 bpm), tempo ramp, energy peak, silence, tones and noise passed.')

for (const rate of [11025, 12000, 24000]) {
  for (const [name,bpm,markers] of [['flashback',120,'flashbeats'],['first-light',148.2,'beats'],['midnight',120],['bloom',0]]) {
    const data = execFileSync('ffmpeg',['-v','error','-i',`sites/everus/dist/assets/${name}.mp3`,
      '-ar',String(rate),'-ac','1','-f','f32le','pipe:1'], {maxBuffer:1e7})
    const r=measure(new Float32Array(data.buffer,data.byteOffset,data.length/4),rate)
    assert(Math.abs(r.bpm-bpm)<.5)
    const error=markers ? checkTiming(r,JSON.parse(readFileSync('tools/'+markers+'.json')),bpm,.02) : null
    console.log(name, rate+'Hz', r.bpm+' bpm', r.beats.length+' beats', error===null ? '' : 'p90 '+error+'ms')
  }
}
