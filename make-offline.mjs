import { readFileSync, writeFileSync } from 'node:fs'
import { extname } from 'node:path'

const dist = new URL('sites/everus/dist/', import.meta.url)
const read = name => readFileSync(new URL(name, dist), 'utf8')
const output = new URL('EverUs.html', import.meta.url)
const mime = {
  webp: 'image/webp', png: 'image/png', svg: 'image/svg+xml', ico: 'image/x-icon',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', avif: 'image/avif',
  woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'video/mp4'
}

// Share a single copy of each data URL across CSS, HTML and JS.
const assets = new Map()
const pathPattern = /(?:\.\/|\/)?(assets\/[\w/-]+(?:\.[\w-]+)+)/g
function asset(path) {
  if (!assets.has(path)) {
    const type = mime[extname(path).slice(1).toLowerCase()]
    if (!type) throw new Error('Unknown asset type: ' + path)
    const data = readFileSync(new URL(path, dist)).toString('base64')
    assets.set(path, `data:${type};base64,${data}`)
  }
  return `__media[${[...assets.keys()].indexOf(path)}]`
}
function expression(text) {
  return text.split(pathPattern).map((part, i) => i % 2 ? asset(part) : JSON.stringify(part)).join(' + ')
}
const safe = text => text.replace(/<\/script/gi, '<\\/script')

// app.js imports named exports from independent sibling modules.
const modules = new Map()
const main = read('app.js').replace(
  /\bimport\s*\{([^}]+)\}\s*from\s*['"]\.\/([\w.-]+\.js)['"]\s*;?/g,
  (_, names, file) => {
    if (!modules.has(file)) {
      const source = read(file).replace(/\bexport\s+(?=(?:async\s+)?(?:function|class|const|let|var)\b)/g, '')
      modules.set(file, { id: '__lib' + modules.size, source, names: new Set() })
    }
    const mod = modules.get(file)
    for (const item of names.split(',')) {
      if (item.trim()) mod.names.add(item.trim().split(/\s+/)[0])
    }
    return `const {${names.replace(/\s+as\s+/g, ': ')}} = ${mod.id};\n`
  }
)
const libs = [...modules.values()].map(({ id, source, names }) =>
  `const ${id} = (() => {\n${source}\nreturn {${[...names].join(', ')}};\n})();\n`
).join('')
const js = (libs + main).replace(/(['"`])(?:\.\/|\/)?(assets\/[\w./-]+)\1/g, (_, quote, path) => asset(path))
const css = expression(read('style.css'))
const attrs = []
const appTag = /<script\b[^>]*\bsrc=["'](?:\.\/)?app\.js["'][^>]*>\s*<\/script>/i
const styleTag = /<link\b[^>]*\bhref=["'](?:\.\/)?style\.css["'][^>]*>/i
const html = read('index.html')
  .replace(/<link\b[^>]*\brel=["'](?:preload|modulepreload|manifest)["'][^>]*>/gi, '')
  .replace(/(\s)([\w:-]+)\s*=\s*(["'])(.*?)\3/g, (attr, space, name, quote, value) => {
    if (!value.includes('assets/')) return attr
    const key = 'data-embedded-' + attrs.length
    attrs.push(`document.querySelector('[${key}]').setAttribute('${name}', ${expression(value)});`)
    return `${space}${key}=""`
  })
if (!styleTag.test(html) || !appTag.test(html)) throw new Error('Expected style.css and app.js in index.html')

const head = `const __media = ${JSON.stringify([...assets.values()])};\ndocument.head.appendChild(document.createElement('style')).textContent = ${css};`
const result = html
  .replace(styleTag, () => `<script>\n${safe(head)}\n</script>`)
  .replace(appTag, () => `<script type="module">\n${attrs.join('\n')}\n${safe(js)}\n</script>`)
writeFileSync(output, result)
console.log(`EverUs.html  ·  ${assets.size} assets  ·  ${(Buffer.byteLength(result) / 1048576).toFixed(2)} MB`)
