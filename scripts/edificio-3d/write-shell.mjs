// GLB 2.0 con oclusión integrada. Las UV métricas del canal 0 se conservan
// para los materiales PBR que ya usa el visor.
export function writeShell(shell, png) {
  const document = {
    asset: { version: '2.0', generator: 'VIVRA exterior' },
    scene: 0,
    scenes: [{ nodes: [] }],
    nodes: [],
    meshes: [],
    materials: [],
    accessors: [],
    bufferViews: [],
    buffers: [],
    textures: [{ source: 0 }],
    images: []
  }
  const parts = []
  let offset = 0
  const align = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)])
  function view(bytes) {
    const id =
      document.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length }) - 1
    const part = align(bytes)
    parts.push(part)
    offset += part.length
    return id
  }
  function attr(attribute, position = false) {
    const { array, itemSize, count } = attribute
    const accessor = {
      bufferView: view(Buffer.from(array.buffer, array.byteOffset, array.byteLength)),
      count,
      type: ['', 'SCALAR', 'VEC2', 'VEC3'][itemSize],
      componentType: array instanceof Float32Array ? 5126 : 5123
    }
    if (position) {
      accessor.min = [0, 1, 2].map((i) => Math.min(...array.filter((_, k) => k % 3 === i)))
      accessor.max = [0, 1, 2].map((i) => Math.max(...array.filter((_, k) => k % 3 === i)))
    }
    return document.accessors.push(accessor) - 1
  }
  for (const [name, g] of shell) {
    const id = document.meshes.length
    const { position, normal, uv, uv1 } = g.attributes
    if (!(g.index.array instanceof Uint16Array)) throw Error('Se requiere índice de 16 bits')
    const attributes = {
      POSITION: attr(position, true),
      NORMAL: attr(normal),
      TEXCOORD_0: attr(uv),
      TEXCOORD_1: attr(uv1)
    }
    document.scenes[0].nodes.push(id)
    document.nodes.push({ name, mesh: id })
    document.materials.push({
      name,
      pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.85 },
      occlusionTexture: { index: 0, texCoord: 1 }
    })
    document.meshes.push({
      name,
      primitives: [{ attributes, indices: attr(g.index), material: id }]
    })
  }
  document.images.push({ bufferView: view(png), mimeType: 'image/png' })
  document.buffers.push({ byteLength: offset })
  const json = Buffer.from(JSON.stringify(document))
  const padded = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)])
  const header = new Uint32Array([
    0x46546c67,
    2,
    28 + padded.length + offset,
    padded.length,
    0x4e4f534a
  ])
  return Buffer.concat([
    Buffer.from(header.buffer),
    padded,
    Buffer.from(new Uint32Array([offset, 0x004e4942]).buffer),
    ...parts
  ])
}
