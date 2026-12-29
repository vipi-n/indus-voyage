import * as THREE from 'three'
import cloudsUrl from './assets/clouds.jpg'
import timberUrl from './assets/timber.jpg'
import timberNormUrl from './assets/timber-norm.jpg'
import basaltUrl from './assets/basalt.jpg'

export const vec3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

export function createRng(seed = 1) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function attach(parent, obj, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  obj.position.set(x, y, z)
  if (rx || ry || rz) obj.rotation.set(rx, ry, rz)
  parent.add(obj)
  return obj
}

export function paintCanvas(width, height, drawFn, repeat = false) {
  const el = document.createElement('canvas')
  el.width = width
  el.height = height
  const ctx = el.getContext('2d')
  drawFn(ctx, width, height)
  const tex = new THREE.CanvasTexture(el)
  tex.colorSpace = THREE.SRGBColorSpace
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
  }
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

export function buildGrid(cols, rows, sampleFn) {
  const count = (cols + 1) * (rows + 1)
  const pos = new Float32Array(count * 3)
  const uv = new Float32Array(count * 2)
  const idx = new Uint32Array(cols * rows * 6)
  let p = 0
  let t = 0
  for (let j = 0; j <= rows; j++) {
    const v = j / rows
    for (let i = 0; i <= cols; i++) {
      const u = i / cols
      const [x, y, z] = sampleFn(u, v)
      pos[p++] = x
      pos[p++] = y
      pos[p++] = z
      uv[t++] = u
      uv[t++] = v
    }
  }
  let k = 0
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i
      const b = a + 1
      const c = a + cols + 1
      const d = c + 1
      idx[k++] = a
      idx[k++] = c
      idx[k++] = b
      idx[k++] = b
      idx[k++] = c
      idx[k++] = d
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setIndex(new THREE.BufferAttribute(idx, 1))
  geo.computeVertexNormals()
  return geo
}

export const textures = {}

export async function loadAssets() {
  const loader = new THREE.TextureLoader()
  const entries = [
    ['clouds', cloudsUrl, true, false],
    ['timber', timberUrl, true, true],
    ['timberNorm', timberNormUrl, false, true],
    ['basalt', basaltUrl, true, true],
  ]
  await Promise.all(
    entries.map(async ([key, url, isSRGB, tile]) => {
      const tex = await loader.loadAsync(url)
      if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace
      tex.wrapS = THREE.RepeatWrapping
      tex.wrapT = tile ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
      tex.anisotropy = 4
      tex.needsUpdate = true
      textures[key] = tex
    }),
  )
  return textures
}
