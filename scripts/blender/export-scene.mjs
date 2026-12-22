// node scripts/blender/export-scene.mjs
// Pasa la geometría de /edificio-3d a design/vivra-blender/escena.{json,bin} para
// que build-scene.py la arme en Blender. La web es la única fuente de medidas.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const require = createRequire(import.meta.url)
const { build } = createRequire(require.resolve('vite'))('esbuild')
const out = 'design/vivra-blender'
mkdirSync(out, { recursive: true })
const bundle = `${out}/.entry.mjs`
await build({
  entryPoints: ['scripts/blender/scene-entry.js'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: bundle,
  jsx: 'automatic',
  define: { 'import.meta.env.DEV': 'false' },
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: 'error'
})
const { collect } = await import(pathToFileURL(bundle))
rmSync(bundle)

const scene = collect()
const parts = []
let offset = 0
const pack = (values, Type) => {
  const bytes = Buffer.from(new Type(values).buffer)
  parts.push(bytes)
  const ref = { offset, count: values.length }
  offset += bytes.length
  return ref
}
for (const group of Object.values(scene.groups))
  for (const [key, g] of Object.entries(group))
    group[key] = Object.fromEntries(
      Object.entries(g).map(([k, v]) => [k, pack(v, k === 'index' ? Uint32Array : Float32Array)])
    )
writeFileSync(`${out}/escena.bin`, Buffer.concat(parts))
writeFileSync(`${out}/escena.json`, JSON.stringify(scene))
for (const [name, g] of Object.entries(scene.groups))
  console.log(name, Object.keys(g).length, 'materiales:', Object.keys(g).join(' '))
console.log('vidrios', Object.values(scene.panes).map((p) => p.length), 'árboles', scene.trees.length)
