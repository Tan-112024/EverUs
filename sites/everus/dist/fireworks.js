// All choreography times refer to the instant a shell opens, in seconds.
// Positions are fractions of the viewport, radii use its shorter side.
const show = [
  // time, x, y, radius, colour, shape
  [-1.22, .416, .013, .403, 'gold', 'willow'],
  [-1.08, .732, .540, .222, 'ice', 'peony'],
  [-0.91, .292, .470, .230, 'rose', 'peony'],
  [-0.83, .963, .163, .201, 'gold', 'peony'],
  [-0.72, .560, .157, .199, 'mint', 'peony'],
  [-0.64, .143, .020, .260, 'gold', 'willow'],
  [-0.51, .812, .441, .195, 'red', 'peony'],
  [-0.38, .091, .720, .158, 'red', 'peony'],
  [-0.27, .370, .711, .218, 'gold', 'willow'],
  [-0.16, .524, .381, .158, 'blue', 'peony'],
  // Quarter-note downbeats and subdivisions of the 120 BPM midnight cue.
  [ 0.00, .814, .264, .221, 'rose', 'peony'],
  [ 0.50, .640, .145, .137, 'ice', 'peony'],
  [ 1.00, .116, .550, .149, 'rose', 'peony'],
  [ 1.50, .883, .527, .165, 'gold', 'willow'],
  [ 2.00, .64, .818, .107, 'gold', 'ring'],
  [ 2.25, .346, .175, .183, 'blue', 'ring'],
  [ 3.00, .728, .274, .272, 'gold', 'willow'],
  [ 3.50, .175, .307, .214, 'ice', 'peony'],
  [ 4.00, .275, .445, .117, 'rose', 'peony'],
  [ 4.50, .246, .78, .158, 'gold', 'willow'],
  [ 4.75, .856, .393, .204, 'blue', 'peony'],
  [ 5.00, .489, .127, .205, 'gold', 'willow'],
  [ 6.00, .184, .297, .234, 'rose', 'ring'],
  [ 6.00, .814, .266, .204, 'rose', 'ring'],
  [ 6.75, .301, .188, .145, 'gold', 'peony'],
  [ 7.00, .73, .795, .131, 'blue', 'peony'],
  [ 7.50, .707, .176, .184, 'ice', 'peony'],
  [ 8.00, .134, .496, .177, 'blue', 'peony'],
  [ 8.25, .884, .516, .154, 'gold', 'peony'],
  [ 8.75, .218, .247, .267, 'gold', 'willow'],
  [ 9.00, .817, .246, .267, 'gold', 'willow'],
  [ 9.75, .392, .191, .172, 'rose', 'peony'],
  [10.00, .607, .179, .193, 'blue', 'peony'],
  [10.50, .124, .385, .153, 'ice', 'peony'],
  [10.50, .884, .380, .153, 'ice', 'peony'],
  [10.75, .322, .80, .138, 'rose', 'peony'],
  [10.75, .678, .80, .138, 'rose', 'peony'],
  [11.00, .266, .285, .266, 'gold', 'willow'],
  [11.00, .732, .283, .272, 'gold', 'willow'],
  [11.50, .490, .093, .175, 'gold', 'peony'],
  [11.75, .190, .40, .27, 'red', 'peony'],
  [11.75, .809, .38, .29, 'mint', 'peony'],
  [12.00, .508, .44, .37, 'gold', 'willow'],
  [12.50, .348, .17, .24, 'ice', 'willow'],
  [12.50, .667, .15, .29, 'gold', 'willow'],
]

const colours = {
  gold: ['255,138,41', '255,222,144'],
  ice:  ['175,210,255', '251,248,255'],
  rose: ['255,75,131', '255,194,204'],
  blue: ['56,110,255', '162,217,255'],
  mint: ['0,255,152', '168,255,228'],
  red: ['255,17,31', '255,110,83'],
}
const random = (a, b) => a + Math.random() * (b - a)
const clamp = n => Math.min(1, Math.max(0, n))
const tau = Math.PI * 2

// Smaller volleys fill the gaps between the larger aerial shells.
const volley = ['red','ice','gold','mint','red','blue','gold','rose']
for (let i = 0; i < 48; i++) {
  const x = .055 + .89 * ((i*.618034 + .15) % 1)
  const y = [.32,.58,.72,.04,.39,.51,.18,.65][i%8]
  show.push([.25 + i*.25, x, y, i%7 ? .12 + .03*(i%3) : .265,
    volley[(i*5 + Math.floor(i/8))%8], i%7 ? 'peony' : 'willow'])
}
show.sort((a,b) => a[0] - b[0])

// Layer several scales of noise into a translucent, billowing smoke sprite.
// Build it once and tint it for the light emitted by each shell.
function smokeTexture() {
  const size = 144
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')
  const texture = c.createImageData(size, size)
  const field = new Float32Array(size*size)
  for (let n=4; n<=128; n*=2) {
    const grid = Float32Array.from({length:(n+1)**2}, () => Math.random()-.5)
    for (let i=0; i<field.length; i++) {
      const x = (i%size)*n/size, y = Math.floor(i/size)*n/size
      const j = Math.floor(y)*(n+1) + Math.floor(x)
      const u = x%1, v = y%1
      field[i] += ((grid[j]*(1-u)+grid[j+1]*u)*(1-v)
        + (grid[j+n+1]*(1-u)+grid[j+n+2]*u)*v) / Math.sqrt(n)
    }
  }
  for (let i=0; i<field.length; i++) {
    const radius = Math.hypot(i%size - size/2, Math.floor(i/size)-size/2) * 2 / size
    texture.data[i*4+3] = 255*clamp((1-radius)*1.45)*clamp(.42+field[i]*1.8)
  }
  c.putImageData(texture,0,0)
  return colour => {
    const stamp = document.createElement('canvas')
    stamp.width = stamp.height = size
    const brush = stamp.getContext('2d')
    brush.drawImage(canvas,0,0)
    brush.globalCompositeOperation = 'source-in'
    brush.fillStyle = 'rgb('+colour+')'
    brush.fillRect(0,0,size,size)
    return stamp
  }
}

// A pinprick of white heat inside a much softer, coloured bloom.
function glow(colour, haze = false) {
  const tile = document.createElement('canvas')
  const d = haze ? 192 : 40
  tile.width = tile.height = d
  const ctx = tile.getContext('2d')
  const ramp = ctx.createRadialGradient(d/2, d/2, 0, d/2, d/2, d/2)
  ramp.addColorStop(0, haze ? 'rgb(' + colour + ')' : 'white')
  ramp.addColorStop(.11, 'rgba(' + colour + ',.86)')
  ramp.addColorStop(.26, 'rgba(' + colour + ',.37)')
  ramp.addColorStop(.55, 'rgba(' + colour + ',.09)')
  ramp.addColorStop(1, 'rgba(' + colour + ',0)')
  ctx.fillStyle = ramp
  ctx.fillRect(0, 0, d, d)
  return tile
}

// In projection, a spherical shell has more points near its rim than its centre.
function stars(count, shape, radius) {
  const phase = random(0, tau)
  return Array.from({ length: count }, (_, i) => {
    const z = (i + .5) / count
    const ring = shape === 'ring'
    const angle = ring ? phase + i * tau / count : phase + i * 2.399963 + random(-.11, .11)
    const speed = radius * (ring ? random(.973, 1.027) : Math.sqrt(1 - z*z) * random(.83, 1.095))
    return {
      x: Math.cos(angle) * speed,
      y: Math.sin(angle) * speed,
      fall: random(.80, 1.18),
      drift: random(-.019, .024),
      life: (shape === 'willow' ? 2.6 : 1.58) * random(.63, 1.25),
      size: random(.51, 1.37),
      phase: random(0, tau),
      flicker: random(13, 29),
    }
  })
}

// Smaller embers detach in flight, losing speed more quickly than their parent.
function embers(points, willow, touch) {
  const pieces = []
  const drag = willow ? 1.95 : 2.63
  const gravity = willow ? .143 : .116
  for (const star of points) {
    const count = Math.ceil(star.size * (willow ? 10 : 5) * (touch ? .6 : 1))
    for (let i = 0; i < count; i++) {
      const born = random(.07, star.life * .84)
      const speed = Math.exp(-drag * born)
      pieces.push({
        born, life: random(.23, .90),
        x: star.x * (1-speed) + born*born*star.drift,
        y: star.y * (1-speed) + born*born*gravity*star.fall,
        dx: star.x * drag * speed * .16 + random(-.058, .058),
        dy: star.y * drag * speed * .16 + born * gravity + random(-.046, .046),
        size: random(4, 17),
        phase: random(0, tau),
      })
    }
  }
  return pieces
}

export function createFireworks(canvas) {
  const ctx = canvas.getContext('2d')
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const touch = window.matchMedia('(pointer: coarse)').matches
  const smoke = smokeTexture()
  const clouds = document.createElement('canvas')
  const air = clouds.getContext('2d')
  // Out-of-focus embers at different distances from the lens.
  const flecks = Array.from({length: touch ? 138 : 208}, (_, i) => ({
    x: Math.random(), y: Math.random(), speed: random(.22,.64),
    colour: ['gold','red','ice','rose','gold','mint','ice'][i%7],
    radius: i%6 ? random(.014,.042) : random(.063,.145),
    phase: random(0,tau),
  }))
  const palette = {}
  for (const [name, [colour, hot]] of Object.entries(colours)) {
    palette[name] = {
      tail: 'rgb(' + colour + ')', core: 'rgb(' + hot + ')',
      spark: glow(colour), ember: glow(hot), haze: glow(colour, true),
      cloud: smoke(colour),
    }
  }

  let w, h, unit, scale, pixels, pressure
  let playing = false, frame, epoch, lastPaint, cue, nextRandom, lastTap
  let shells = []

  function resize() {
    // Use physical pixels for sharp trails on retina displays, with a cap on fill rate.
    w = canvas.clientWidth || window.innerWidth
    h = canvas.clientHeight || window.innerHeight
    unit = Math.min(w, h)
    scale = Math.max(.74, Math.min(unit / 775, 1.65))
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(pixels / (w*h)))
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    clouds.width = Math.round(w * 420 / Math.max(w,h))
    clouds.height = Math.round(h * 420 / Math.max(w,h))
    air.globalCompositeOperation = 'lighter'
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineCap = 'round'
    if (playing) paint((lastPaint - epoch) / (motion.matches ? 3400 : 1000))
  }

  function add(time, x, y, radius, colour, shape, flight = 1.12) {
    const n = Math.round((touch ? 215 : 295) * radius + 14)
    const main = stars(n, shape, 1)
    const heart = stars(Math.round(n * .36), 'peony', shape === 'ring' ? .6 : .42)
    shells.push({
      time, x, y, radius, colour, shape, flight,
      origin: clamp(x + random(-.205, .205)),
      main, heart, pieces: embers(main, shape === 'willow', touch),
    })
  }

  function light(sprite, x, y, size, alpha) {
    ctx.globalAlpha = clamp(alpha)
    ctx.drawImage(sprite, x - size/2, y - size/2, size, size)
  }

  function launch(s, t, x, y) {
    const u = 1 + t/s.flight
    if (u <= 0) return
    const gold = palette.gold
    const ox = s.origin * w
    const dy = h * 1.03 - y
    const px = ox + (x - ox) * u
    const py = y + dy * (1-u) * (1-.64*u)
    ctx.strokeStyle = gold.core
    ctx.lineWidth = 1.84 * scale
    let lastX = px, lastY = py
    for (let i = 1; i <= 24; i++) {
      const p = u - i * .011
      if (p < 0) break
      const tx = ox + (x - ox) * p
      const ty = y + dy * (1-p) * (1-.64*p)
      ctx.globalAlpha = .86 * (1-i/24) ** 3
      ctx.beginPath()
      ctx.moveTo(lastX, lastY)
      ctx.lineTo(tx, ty)
      ctx.stroke()
      lastX = tx
      lastY = ty
      light(gold.spark, tx + i*.22*Math.sin(i*35 + u*68), ty, 7*scale, .85*(1-i/24))
    }
    light(gold.haze, px, py, 92*scale, .61)
    light(gold.ember, px, py, 29*scale, .98)
  }

  // All stars in a layer share the same air resistance. Sample the trajectory
  // analytically so its curvature and tail length are independent of frame rate.
  function burst(points, age, x, y, r, ink, willow, inner) {
    const drag = willow ? 1.95 : 2.63
    const gravity = willow ? .143 : .116
    const trail = willow ? .87 : .37
    const size = scale * (inner ? .77 : 1)
    const norm = 1 - Math.exp(-drag * age)
    const drop = age * age * gravity
    const wind = age * age
    const opening = clamp(.04 + age * 5)

    // Batch thin, fading curves into one path per brightness level.
    let prev = norm, prevDrop = drop, prevWind = wind
    const steps = willow ? 6 : 4
    for (let i = 0; i < steps; i++) {
      const u = i / steps
      const at = Math.max(0, age - trail * (u + 1/steps) ** 1.5)
      const dist = 1 - Math.exp(-drag * at)
      const fall = at * at * gravity
      const push = at * at
      ctx.lineWidth = size * (.43 + 1.61 * (1-u))
      ctx.strokeStyle = i === 0 ? ink.core : ink.tail
      ctx.globalAlpha = opening * (willow ? .76 : .69) * (1-u) ** 1.8 * clamp(2.3 - age*.74)
      ctx.beginPath()
      for (const p of points) {
        if (age > p.life + (age-at)*.76) continue
        ctx.moveTo(x + r*(prev*p.x + prevWind*p.drift), y + r*(prev*p.y + prevDrop*p.fall))
        ctx.lineTo(x + r*(dist*p.x + push*p.drift), y + r*(dist*p.y + fall*p.fall))
      }
      ctx.stroke()
      if (!at) break
      prev = dist
      prevDrop = fall
      prevWind = push
    }
    for (const p of points) {
      if (age >= p.life) continue
      const px = x + r*(norm*p.x + wind*p.drift)
      const py = y + r*(norm*p.y + drop*p.fall)
      const fade = clamp((p.life - age)*2.25)
      const shimmer = .5 + .5 * Math.sin(age * p.flicker + p.phase)
      const intensity = opening * fade * (.42 + .58*shimmer)
      const diameter = size * p.size * (17 + 12 * shimmer)
      light(ink.spark, px, py, diameter, intensity)
      if (p.size > .91) light(ink.ember, px, py, diameter*.57, intensity)
      if (p.size > 1.24) light(ink.haze, px, py, diameter*2.45, intensity*.37)
    }
  }

  function draw(s, t) {
    const portrait = w < h
    const x = s.x*w
    const y = h * s.y
    if (t < 0) return launch(s, t, x, y)
    const r = s.radius * unit * (portrait ? 1.18 : 1.28)
    const ink = palette[s.colour]
    const willow = s.shape === 'willow'
    const heart = s.colour === 'gold' ? palette.ice : palette.gold
    if (t < 1.3) light(ink.haze, x, y, r*(1.4 + .75*Math.min(t, 1)), .57 * (1-t/1.3))
    if (t < .42) {
      light(ink.haze, x, y, r*.93, .74*(1-t/.42)**2)
      light(ink.ember, x, y, r*.38, .89*(1-t/.42)**2)
    }
    burst(s.main, t, x, y, r, ink, willow, false)
    if (t < 2.2) burst(s.heart, t, x, y, r, heart, false, true)
    for (const e of s.pieces) {
      const age = t - e.born
      if (age < 0 || age > e.life) continue
      const u = age / e.life
      const px = x + r * (e.x + e.dx * age)
      const py = y + r * (e.y + (e.dy + .13 * age) * age)
      const twinkle = .58 + .42 * Math.sin(age * 21 + e.phase)
      light(ink.ember, px, py, e.size * scale, (1-u*u) * twinkle)
    }
  }

  function paint(t) {
    ctx.clearRect(0, 0, w + 1, h + 1)
    // Composite translucent smoke at lower resolution to keep its cost
    // independent of the display pixel density.
    const cw = clouds.width, ch = clouds.height
    air.clearRect(0,0,cw,ch)
    for (let i=0; i<9; i++) {
      const d = Math.min(cw,ch) * (.85 + .24*Math.sin(i*17+t*.59))
      air.globalAlpha = .43 + .19*Math.sin(i*4+t*2)
      air.drawImage(palette[i%3 ? 'red':'gold'].cloud,
        cw*(i/8+.08*Math.sin(t*.31+i))-d/2, ch*(.97+.08*Math.cos(t*.52+i*9))-d/2, d, d)
    }
    for (const s of shells) {
      const age = t - s.time
      if (age<0) continue
      const d = Math.min(cw,ch)*s.radius*(1.95+age*1.45)
      air.globalAlpha = .86*Math.exp(-age*.92)
      air.drawImage(palette[s.colour].cloud, cw*(s.x+.028*age)-d/2,ch*(s.y-.064*age)-d/2,d,d)
    }
    for (const p of flecks) {
      const phase = t*p.speed + p.phase
      const rise = phase % 1
      const alpha = Math.sin(rise*Math.PI)**2
      const d = Math.min(cw,ch)*p.radius
      const x = cw*(p.x+.035*Math.cos(phase))
      const y = ch*((p.y+Math.floor(phase)*.391)%1 - rise*.215 + .11)
      air.globalAlpha = alpha*(p.radius>.05 ? .38 : .98)
      air.drawImage(palette[p.colour].spark,x-d/2,y-d/2,d,d)
    }
    ctx.globalAlpha = 1
    ctx.drawImage(clouds,0,0,w,h)
    for (const s of shells) draw(s, t - s.time)
  }

  function animate(now) {
    frame = requestAnimationFrame(animate)
    const elapsed = now - lastPaint
    if (elapsed < 15) return
    // Lower the backing resolution on sustained frame drops without changing
    // the timing, size or trajectory of any shell already in flight.
    pressure = elapsed > 35 && elapsed < 150 ? pressure + 1 : Math.max(0, pressure - .5)
    if (pressure >= 8 && pixels > 920000) {
      pixels = Math.max(920000, pixels * .65)
      pressure = 0
      resize()
    }
    lastPaint = now
    const t = (now - epoch) / (motion.matches ? 3400 : 1000)
    shells = shells.filter(s => t - s.time < (s.shape === 'willow' ? 3.75 : 2.32))
    while (cue < show.length && show[cue][0] <= t + 1.12) {
      const entry = show[cue++]
      if (entry[0] > t - 3.75 && (!motion.matches || cue % 3 === 0)) add(...entry)
    }
    if (t >= nextRandom) {
      add(t + 1.12, Math.random() < .5 ? random(.12, .32) : random(.68, .88),
        random(.18, .50), random(.15, .26), ['gold', 'ice', 'rose', 'blue'][Math.floor(Math.random()*4)],
        Math.random() < .42 ? 'willow' : 'peony')
      nextRandom = t + random(1.4, 2.1)
    }
    paint(t)
  }

  function tap(event) {
    if (motion.matches || !event.isPrimary || event.button !== 0 ||
      event.target.closest?.('button, input, label, a, select, textarea, [role="button"]')) return
    const now = performance.now()
    if (now - lastTap < 330 || shells.length >= 34) return
    lastTap = now
    add((now - epoch)/1000, event.clientX/w, event.clientY/h, random(.12, .20),
      Math.random() < .5 ? 'rose' : 'gold', 'peony', 0)
  }

  function stop() {
    playing = false
    cancelAnimationFrame(frame)
    window.removeEventListener('resize', resize)
    window.removeEventListener('pointerdown', tap)
    motion.removeEventListener('change', start)
    shells = []
    ctx.clearRect(0, 0, (w || canvas.width) + 1, (h || canvas.height) + 1)
  }

  function start() {
    if (playing) stop()
    pixels = touch ? 1750000 : 2450000
    pressure = 0
    resize()
    playing = true
    window.addEventListener('resize', resize)
    motion.addEventListener('change', start)
    window.addEventListener('pointerdown', tap, { passive: true })
    cue = 0
    epoch = performance.now()
    lastTap = lastPaint = -Infinity
    nextRandom = 12.56
    animate(epoch)
  }

  return { start, stop, destroy: stop }
}
