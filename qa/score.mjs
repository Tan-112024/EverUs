import { strict as assert } from 'node:assert'
import { arrange } from '../sites/everus/dist/score.js'
for (const pace of ['fast','gentle']) {
  for (let count=1; count<=1200; ++count) {
    const {parts, duration, shots} = arrange(count,pace)
    assert.equal(shots.length,count)
    assert.equal(shots[0].time,0)
    assert.equal(shots.at(-1).layout,'solo')
    let total = 0
    for (const {start,offset,length} of parts) {
      assert.equal(start,total)
      assert(offset >= 0 && length > 0 && offset+length <= 64)
      total += length
    }
    assert.equal(duration,total)
    shots.forEach(({index,time,layout},i) => {
      assert.equal(index,i)
      assert(time>=0 && time<duration && (!i || time>shots[i-1].time))
      if (layout!=='solo') assert(i>=2)
    })
  }
}
assert(arrange(120,'fast',true).shots.every(shot=>shot.layout==='solo'))
console.log('Both scores passed for albums of 1–1200 photos.')

function spans(plan) {
  return plan.shots.map(({time},i) => (plan.shots[i+1]?.time ?? plan.duration)-time)
}

const demo = arrange(31,'fast')
assert(Math.abs(demo.duration - 24) < .01)
const expected = [ ...Array(4).fill(2), ...Array(8).fill(1), ...Array(8).fill(.5),
  ...Array(6).fill(.25), ...Array(4).fill(.125), 2 ]
spans(demo).forEach((d,i) => assert(Math.abs(d - expected[i]) < .01))
assert(Math.abs(demo.shots[4].time - demo.parts[1].start) < .001)
for (let count=2;count<=1200;count++) {
  const plan = arrange(count,'fast')
  const durations = spans(plan)
  const held = durations.pop()
  assert(Math.abs(held-2)<.015)
  durations.forEach((d,i) => {
    // Allow the tiny timing variations of the recorded performance.
    assert(d >= .12 && (!i || d <= durations[i-1]+.015))
    if (d<.4) assert.equal(plan.shots[i].layout,'solo')
  })
}
console.log('Beat subdivisions, progressive cuts and final hold passed.')
