import assert from 'node:assert/strict'
import { arrangeMusic } from '../sites/everus/dist/remix.js'

function song(bpm, duration, peak=duration*.76) {
  return { analysis:{
    bpm, duration, peak,
    energy:Array.from({length:Math.ceil(duration*2)},(_,i) => Math.exp(-Math.abs(i/2-peak)*6/duration)),
    beats:Array.from({length:Math.floor(duration*bpm/60)},(_,i)=>i*60/bpm)
  } }
}

// Enforce one visit per photo, including very short loops, an absent beat
// grid, reduced motion, long soundtracks and single-picture albums.
for (const bpm of [0,62,85,105,120,128,132,145,165,191]) {
  for (const duration of [1,1.8,4,10,19,57,225,350]) {
    const music = song(bpm,duration)
    for (const n of [1,2,4,8,16,30,45,90,100,200,500,800,1400]) {
      for (const reduced of [false,true]) for (const full of [true,false]) {
        const p=arrangeMusic(n,music,full,reduced)
        assert.equal(p.shots.length,n)
        assert.equal(p.shots[0].time,0)
        assert.equal(p.shots.at(-1).layout,'solo')
        assert(p.offset>=0 && p.offset+p.clipLength<=duration+.0001)
        assert(p.offset<=p.peak && p.offset+p.clipLength>=p.peak)
        assert.equal(p.duration,p.repeats*p.clipLength)
        if (full) assert.equal(p.clipLength,duration)
        p.shots.forEach(({time,index,layout},i) => {
          assert.equal(index,i)
          assert(time>=0 && time<p.duration)
          if (i) assert(time-p.shots[i-1].time >= (reduced ? .339 : .114))
          if (reduced) assert.equal(layout,'solo')
        })
      }
    }
  }
}

const track=song(120,180)
for (const n of [16,31,64,100]) {
  const plan=arrangeMusic(n,track)
  // The opening and the equally long interval around the crest should have
  // very different shot density. Each cut must fall on a beat or subdivision.
  const at=plan.peak-plan.offset, span=plan.duration*.15
  const cuts=(a,b)=>plan.shots.filter(s=>s.time>=a && s.time<b).length
  assert(cuts(at-span/2,at+span/2)>2*cuts(0,span))
  for(const shot of plan.shots) assert(Number.isInteger(shot.time*8))
  const override=arrangeMusic(n,track,false,false,12)
  assert.equal(override.peak,12)
  assert(override.offset<=12 && override.offset+override.clipLength>=12)
  assert.equal(track.analysis.peak,180*.76)
}
console.log('4,160 custom song plans, beat alignment, acceleration and peak overrides passed.')
