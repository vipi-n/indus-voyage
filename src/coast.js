import * as THREE from 'three'
import { vec3, attach, createRng, paintCanvas, buildGrid, textures } from './common.js'
import { fbm2D, noise2D } from './noise.js'
import { BEACON_POS, CHANNEL_BUOYS, SEA_STACKS, sampleSeaHeight } from './navigation.js'

function smoothRidge2D(x, y, octaves = 5) {
  let sum = 0
  let amp = 0.52
  let freq = 1
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    const v = noise2D(x * freq, y * freq) * 2 - 1
    const n = 1 - Math.sqrt(v * v + 0.075)
    sum += amp * n * n
    norm += amp
    freq *= 2.04
    amp *= 0.5
  }
  return sum / norm
}

// Cold wet coastal basalt texture derived from CC0 cliff_side
function makeColdBasaltTex() {
  const src = textures.basalt.image
  return paintCanvas(1024, 1024, (ctx, w, h) => {
    ctx.drawImage(src, 0, 0, w, h)
    const img = ctx.getImageData(0, 0, w, h)
    const d = img.data
    for (let i = 0; i < d.length; i += 4) {
      const lum = (d[i] * 0.3 + d[i + 1] * 0.55 + d[i + 2] * 0.15) / 255
      const c = Math.max(0, Math.min(1, (lum - 0.36) * 1.55 + 0.54))
      d[i] = Math.round(c * 175)
      d[i + 1] = Math.round(c * 185)
      d[i + 2] = Math.round(c * 198)
    }
    ctx.putImageData(img, 0, 0)
  }, true)
}

// Isotropic multi-scale alpine granite texture (ZERO horizontal bedding lines across Lofoten mountains!)
function makeAlpineGraniteTex() {
  const rand = createRng(311)
  return paintCanvas(1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#8b939e'
    ctx.fillRect(0, 0, w, h)
    // Layered craggy isotropic granite mottling & scree speckles
    for (let i = 0; i < 4200; i++) {
      const x = rand() * w
      const y = rand() * h
      const r = 3 + Math.pow(rand(), 2) * 34
      const bright = rand() > 0.48
      ctx.fillStyle = bright
        ? `rgba(218,225,234,${0.04 + rand() * 0.08})`
        : `rgba(26,32,40,${0.05 + rand() * 0.11})`
      ctx.beginPath()
      ctx.ellipse(x, y, r, r * (0.6 + rand() * 0.8), rand() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
    // Fine diagonal rocky fissure cracks
    ctx.strokeStyle = 'rgba(20,24,30,0.16)'
    for (let i = 0; i < 240; i++) {
      const x = rand() * w
      const y = rand() * h
      ctx.lineWidth = 0.8 + rand() * 1.8
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + (rand() - 0.5) * 65, y + 18 + rand() * 55)
      ctx.stroke()
    }
  }, true)
}

// Realistic weathered dark basalt stone masonry quay texture built OVER real rock grain (ZERO pixelated checkerboards!)
function makeGraniteQuayTex() {
  const src = textures.basalt.image
  const rand = createRng(139)
  return paintCanvas(1024, 512, (ctx, w, h) => {
    // Real photographic rock base grain
    ctx.drawImage(src, 0, 0, w, h)
    // Desaturate into cold weathered Nordic harbour granite
    ctx.fillStyle = 'rgba(42,50,58,0.68)'
    ctx.fillRect(0, 0, w, h)

    // Fine dressed stone mortar joints (many small realistic blocks, NOT giant checkers!)
    const rows = 14
    const rowH = h / rows
    ctx.strokeStyle = 'rgba(14,16,20,0.52)'
    ctx.lineWidth = 2
    for (let r = 0; r < rows; r++) {
      const y = r * rowH
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(w, y)
      ctx.stroke()
      let x = (r % 2) * -22
      while (x < w) {
        const bw = 38 + rand() * 42
        const tint = (rand() - 0.5) * 18
        ctx.fillStyle = tint > 0 ? `rgba(210,220,232,${tint / 260})` : `rgba(12,16,20,${-tint / 240})`
        ctx.fillRect(x + 1, y + 1, bw - 2, rowH - 2)
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x, y + rowH)
        ctx.stroke()
        x += bw
      }
    }
    // Deep wet splash darkening & olive-black marine algae/barnacle tidal line along lower waterline!
    const g = ctx.createLinearGradient(0, h * 0.45, 0, h)
    g.addColorStop(0, 'rgba(16,26,20,0)')
    g.addColorStop(0.55, 'rgba(18,34,22,0.58)')
    g.addColorStop(1, 'rgba(8,14,12,0.88)')
    ctx.fillStyle = g
    ctx.fillRect(0, h * 0.45, w, h * 0.55)
  }, true)
}

// Steep craggy North Atlantic volcanic basalt headland: plunges steeply into deep water (ZERO shallow waterline claw slivers!)
// and sculpts authentic stratified basalt cliff ledges & jagged crags (ZERO smooth molehill domes!)
function buildBasaltMass(rx, rz, peakHeight, seed, mat, broadCrown = 0) {
  const geo = buildGrid(120, 56, (u, v) => {
    // Counter-clockwise theta=(1-u)*2pi makes (dP/dv)x(dP/du) point strictly OUTWARD & UPWARD (+X, +Y)!
    const theta = (1 - u) * Math.PI * 2
    const dirX = Math.cos(theta)
    const dirZ = Math.sin(theta)
    // Smooth outer cliff drop-off straight into deep water (ZERO sharp rim slivers!)
    const rNorm = 0.004 + Math.pow(v, 0.90) * 0.996

    const coastWarp =
      0.88 +
      0.16 * fbm2D(dirX * 2.1 + seed, dirZ * 2.1 - seed, 4) +
      0.08 * smoothRidge2D(dirX * 4.4 - seed, dirZ * 4.4 + seed, 3)

    const x = dirX * rx * rNorm * coastWarp
    const z = dirZ * rz * rNorm * coastWarp

    const t = broadCrown > 0 ? Math.max(0, (rNorm - broadCrown) / (1 - broadCrown)) : rNorm
    const crownRoll = broadCrown > 0 ? 1 - 0.04 * Math.pow(Math.min(1, rNorm / broadCrown), 2) : 1
    // Steep volcanic sea-cliff profile: holds craggy shoulders out wide, then drops steeply straight into deep water!
    const steepCliff = Math.pow(Math.max(0, 1 - Math.pow(t, 2.15)), 0.64) * crownRoll

    // Stepped basalt terraces & rugged craggy ridge crests (replaces smooth rounded molehill!)
    const stairVal = steepCliff * 5.2
    const terrace = (Math.floor(stairVal) + THREE.MathUtils.smoothstep(stairVal % 1, 0.25, 0.85)) / 5.2
    const benchProfile = THREE.MathUtils.lerp(steepCliff, terrace, broadCrown > 0 ? 0.34 : 0.44)

    // Keep rugged crags strong across upper/mid cliff faces, smoothly plunging underwater below t > 0.88!
    const underwaterDrop = THREE.MathUtils.smoothstep(1.0, 0.82, t)
    const crag = (smoothRidge2D(x * 0.068 + seed, z * 0.068 - seed, 4) - 0.42) * 0.38 * underwaterDrop * (broadCrown > 0 && rNorm < broadCrown ? 0.14 : 1.0)
    const jag = (fbm2D(x * 0.15 - seed, z * 0.15 + seed, 4) - 0.5) * 0.16 * underwaterDrop * (broadCrown > 0 && rNorm < broadCrown ? 0.12 : 1.0)

    const y = -11.5 + (peakHeight + 11.5) * Math.max(0, benchProfile + crag + jag)
    return [x, y, z]
  })

  const pos = geo.attributes.position
  const norm = geo.attributes.normal
  const uv = geo.attributes.uv
  geo.computeVertexNormals()
  const colors = new Float32Array(pos.count * 3)
  // Bright readable slate-granite basalt tones so rock ledges & fissures catch moonlight + lighthouse bounce clearly!
  const cWet = new THREE.Color(0x7e8c9c)
  const cMid = new THREE.Color(0xc2cedc)
  const cTop = new THREE.Color(0x98aa96)
  const cCrest = new THREE.Color(0xdce6f2)
  const cTmp = new THREE.Color()

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i)
    const py = pos.getY(i)
    const pz = pos.getZ(i)
    const ny = norm.getY(i)
    uv.setXY(i, px * 0.13 + py * 0.05, pz * 0.13 + py * 0.09)

    const wetT = THREE.MathUtils.smoothstep(py, 0.4, 6.0)
    const mossT =
      THREE.MathUtils.smoothstep(py, peakHeight * 0.56, peakHeight * 0.96) *
      (0.32 + 0.68 * fbm2D(px * 0.08 + seed, pz * 0.08, 3))
    const strataBand = 0.72 + 0.52 * smoothRidge2D(px * 0.12 + seed, py * 0.34 + pz * 0.12, 3)
    const ledgeHighlight = THREE.MathUtils.smoothstep(0.55, 0.92, ny) * 0.25
    cTmp.copy(cWet).lerp(cMid, wetT).lerp(cTop, mossT).lerp(cCrest, ledgeHighlight).multiplyScalar(strataBand)
    colors[i * 3] = cTmp.r
    colors[i * 3 + 1] = cTmp.g
    colors[i * 3 + 2] = cTmp.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))

  const mesh = new THREE.Mesh(geo, mat)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

// Dramatic sweeping glacial Lofoten alpine mountains (isotropic granite, matte moss & snow gullies — zero right horizon clip!)
function buildFjordPeaks(mat) {
  const geo = buildGrid(240, 64, (u, v) => {
    // Reversed uu=(1-u) makes (dP/dv)x(dP/du) point strictly UPWARD & SEAWARD (+Y, +Z)!
    const uu = 1 - u
    // Spans behind left piers (-370) across center bay to +155 (clears Wide's right ocean horizon completely!)
    const arcX = -375 + uu * 535
    const curveBack = Math.pow((uu - 0.45) * 1.85, 2) * 80
    const z = -462 - v * 155 - curveBack
    const uEnv = Math.sin(uu * Math.PI)
    const vEnv = Math.sin(v * Math.PI)
    const env = Math.pow(uEnv, 0.62) * Math.pow(vEnv, 0.8)

    const massif = fbm2D(arcX * 0.0068 + 2.1, z * 0.0072 - 1.4, 5) * 72
    const spurs = smoothRidge2D(arcX * 0.0115 - 3.0, z * 0.012 + 1.6, 5) * 62
    const gullies = (fbm2D(arcX * 0.036 + 5.1, z * 0.036 - 2.4, 4) - 0.5) * 18
    const scree = (fbm2D(arcX * 0.092 - 1.7, z * 0.092 + 4.3, 3) - 0.5) * 6.0

    const saddle = 1 - 0.42 * Math.exp(-Math.pow((arcX + 95) / 72, 2))
    const h = (16 + massif + spurs + gullies + scree) * env * saddle
    return [arcX, -7.5 + h, z]
  })
  geo.computeVertexNormals()

  const pos = geo.attributes.position
  const norm = geo.attributes.normal
  const uv = geo.attributes.uv
  const colors = new Float32Array(pos.count * 3)
  const cSpruce = new THREE.Color(0x4a5b4a)
  const cHeather = new THREE.Color(0x696654)
  const cGranite = new THREE.Color(0x88929e)
  const cCliff = new THREE.Color(0x525a66)
  const cSnow = new THREE.Color(0xe6eef6)
  const tmp = new THREE.Color()

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const ny = norm.getY(i)
    uv.setXY(i, x * 0.035, z * 0.035 + y * 0.025)

    const steep = THREE.MathUtils.clamp(1 - ny, 0, 1)
    const vegNoise = fbm2D(x * 0.025, z * 0.025, 3)
    const gullyNoise = fbm2D(x * 0.052 + 4.2, z * 0.052 + y * 0.08, 4)
    const altT = THREE.MathUtils.smoothstep(y, 12, 46)

    tmp.copy(cSpruce).lerp(cHeather, vegNoise * 0.65)
    tmp.lerp(cGranite, altT)
    tmp.lerp(cCliff, THREE.MathUtils.smoothstep(0.24, 0.62, steep))

    const snowMask =
      THREE.MathUtils.smoothstep(34, 68, y + (gullyNoise - 0.5) * 24) *
      THREE.MathUtils.smoothstep(0.58, 0.16, steep)
    tmp.lerp(cSnow, snowMask * 0.88)

    colors[i * 3] = tmp.r
    colors[i * 3 + 1] = tmp.g
    colors[i * 3 + 2] = tmp.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))

  const mesh = new THREE.Mesh(geo, mat)
  mesh.receiveShadow = true
  return mesh
}

// High-contrast weathered Nordic slate shingle roof texture (visible individual shingle courses & moss!)
function makeSlateRoofTex() {
  const rand = createRng(211)
  return paintCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#2d343e'
    ctx.fillRect(0, 0, w, h)
    const rowH = 22
    for (let y = 0; y < h; y += rowH) {
      let x = (Math.floor(y / rowH) % 2) * -20
      while (x < w) {
        const tw = 34 + rand() * 16
        const d = Math.floor((rand() - 0.5) * 28)
        ctx.fillStyle = `rgb(${54 + d},${61 + d},${70 + d})`
        ctx.fillRect(x + 1.5, y + 1.5, tw - 3, rowH - 3)
        // Bright weathered bottom lip catch-light on every shingle row!
        ctx.fillStyle = 'rgba(180,192,208,0.14)'
        ctx.fillRect(x + 2, y + rowH - 4, tw - 4, 2)
        ctx.fillStyle = 'rgba(10,12,16,0.45)'
        ctx.fillRect(x + 1, y + rowH - 1.5, tw - 2, 1.5)
        x += tw
      }
    }
    for (let i = 0; i < 55; i++) {
      ctx.fillStyle = `rgba(74,90,68,${0.08 + rand() * 0.12})`
      ctx.beginPath()
      ctx.arc(rand() * w, rand() * h, 10 + rand() * 34, 0, Math.PI * 2)
      ctx.fill()
    }
  }, true)
}

// Dedicated clean UV-mapped pitched roof with overhanging eaves, ridge beam & white gable fascia bargeboards!
function buildPitchedRoof(parent, bodyW, bodyD, bodyH, roofH, roofMat, trimMat) {
  const overW = bodyW + 1.15
  const overD = bodyD + 1.25
  const halfW = overW * 0.5
  const slopeLen = Math.hypot(halfW, roofH)
  const pitch = Math.atan2(roofH, halfW)

  const roofTexClone = roofMat.map.clone()
  roofTexClone.repeat.set(Math.max(2, Math.round(overD / 3.2)), Math.max(2, Math.round(slopeLen / 2.6)))
  roofTexClone.needsUpdate = true
  const slopeMat = roofMat.clone()
  slopeMat.map = roofTexClone
  slopeMat.bumpMap = roofTexClone

  // Twin properly UV-mapped shingle roof slopes (clean ridge & non-coplanar bargeboards -> ZERO Z-fighting at distance!)
  for (const s of [-1, 1]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(overD, 0.16, slopeLen - 0.08), slopeMat)
    slab.castShadow = true
    slab.receiveShadow = true
    attach(parent, slab, 0, bodyH + roofH * 0.5 - 0.08, s * (halfW * 0.5 + 0.03), s * pitch, 0, 0)

    // Crisp timber gable bargeboard fascia cleanly offset outside roof slab ends (ZERO coplanar overlap!)
    for (const ex of [-1, 1]) {
      attach(
        parent,
        new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, slopeLen + 0.10), trimMat),
        ex * (overD * 0.5 + 0.09),
        bodyH + roofH * 0.5 - 0.12,
        s * (halfW * 0.5),
        s * pitch,
        0,
        0,
      )
    }
  }
  // Ridge cap timber beam sitting cleanly above peak seam (no coplanar ridge flicker!)
  attach(parent, new THREE.Mesh(new THREE.BoxGeometry(overD + 0.24, 0.26, 0.36), trimMat), 0, bodyH + roofH + 0.04, 0)
}

function makeWeatheredSidingTex(baseHex, seed) {
  const rand = createRng(seed)
  return paintCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = baseHex
    ctx.fillRect(0, 0, w, h)
    const plankW = 14
    for (let x = 0; x < w; x += plankW) {
      const shade = (rand() - 0.5) * 28
      ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade / 240})` : `rgba(0,0,0,${-shade / 220})`
      ctx.fillRect(x, 0, plankW - 1, h)
      ctx.fillStyle = 'rgba(10,12,16,0.36)'
      ctx.fillRect(x, 0, 1.5, h)
    }
    const gTop = ctx.createLinearGradient(0, 0, 0, 76)
    gTop.addColorStop(0, 'rgba(8,10,14,0.56)')
    gTop.addColorStop(1, 'rgba(8,10,14,0)')
    ctx.fillStyle = gTop
    ctx.fillRect(0, 0, w, 76)

    const gBot = ctx.createLinearGradient(0, h * 0.62, 0, h)
    gBot.addColorStop(0, 'rgba(10,12,16,0)')
    gBot.addColorStop(1, 'rgba(10,12,16,0.58)')
    ctx.fillStyle = gBot
    ctx.fillRect(0, h * 0.62, w, h * 0.38)
  }, true)
}

function makeLitWindowTex(bright) {
  return paintCanvas(128, 128, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 128)
    g.addColorStop(0, bright ? '#4a2c14' : '#2e1c0e')
    g.addColorStop(0.55, bright ? '#c8843c' : '#8e5a28')
    g.addColorStop(1, bright ? '#f0be72' : '#b87e3e')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
    ctx.fillStyle = 'rgba(20,14,10,0.5)'
    ctx.fillRect(0, 0, 26, 128)
    ctx.fillRect(102, 0, 26, 128)
    ctx.strokeStyle = 'rgba(180,208,232,0.2)'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.moveTo(10, 118)
    ctx.lineTo(118, 10)
    ctx.stroke()
  })
}

// Dark twilight glass window texture with subtle cool sky-reflection gradient (replaces flat pitch-black panes!)
function makeDarkGlassTex() {
  return paintCanvas(128, 128, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 128, 128)
    g.addColorStop(0, '#2e3c4c')
    g.addColorStop(0.5, '#1b242e')
    g.addColorStop(1, '#11161e')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
    ctx.strokeStyle = 'rgba(195,212,232,0.18)'
    ctx.lineWidth = 14
    ctx.beginPath()
    ctx.moveTo(12, 118)
    ctx.lineTo(118, 12)
    ctx.stroke()
  })
}

function makeLighthouseTexture() {
  return paintCanvas(1024, 1024, (ctx, w, h) => {
    // Crisp weathered painted concrete/masonry tower (fine micro-grain & subtle horizontal block joints, NO giant stretched blotches!)
    ctx.fillStyle = '#c8c3b8'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#82221a'
    ctx.fillRect(0, h * 0.33, w, h * 0.23)
    ctx.fillStyle = '#484e55'
    ctx.fillRect(0, h * 0.78, w, h * 0.22)
    // Fine subtle masonry plaster speckles & thin rain streaks
    const rand = createRng(88)
    for (let i = 0; i < 2400; i++) {
      const lum = rand() > 0.5 ? 245 : 22
      ctx.fillStyle = `rgba(${lum},${lum},${lum},${0.025 + rand() * 0.045})`
      ctx.fillRect(rand() * w, rand() * h, 2 + rand() * 5, 2 + rand() * 6)
    }
    for (let i = 0; i < 140; i++) {
      const rx = rand() * w
      const ry = rand() * h
      ctx.fillStyle = `rgba(24,26,30,${0.04 + rand() * 0.07})`
      ctx.fillRect(rx, ry, 1.5 + rand() * 2.5, 16 + rand() * 48)
    }
    for (const wy of [h * 0.21, h * 0.63]) {
      ctx.fillStyle = '#181a1e'
      ctx.fillRect(w * 0.47, wy, 34, 58)
      ctx.fillStyle = '#d49444'
      ctx.fillRect(w * 0.476, wy + 8, 22, 42)
    }
    ctx.fillStyle = '#241d17'
    ctx.fillRect(w * 0.455, h * 0.86, 68, 120)
  })
}

// Recessed 3D timber-framed windows & paneled boathouse doors (weathered cream trim, NO stark CAD white borders!)
function addFacadeDetails(parent, faceW, faceH, offsetDist, axis, seed, cols, rows, trimMat, litMatA, litMatB, darkGlassMat, doorMat, hasDoor) {
  const rand = createRng(seed)
  const stepX = (faceW - 1.4) / Math.max(1, cols)
  const stepY = (faceH - 1.0) / Math.max(1, rows)

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lx = -faceW * 0.5 + 0.7 + (c + 0.5) * stepX
      const ly = 0.5 + (r + 0.5) * stepY
      const isDoor = hasDoor && r === 0 && c === Math.floor(cols * 0.5)
      if (!isDoor && rand() < 0.2) continue

      const item = new THREE.Group()
      if (axis === 'west') {
        item.position.set(-offsetDist, ly, lx)
        item.rotation.y = -Math.PI * 0.5
      } else if (axis === 'east') {
        item.position.set(offsetDist, ly, -lx)
        item.rotation.y = Math.PI * 0.5
      } else if (axis === 'south') {
        item.position.set(lx, ly, offsetDist)
      } else if (axis === 'north') {
        item.position.set(-lx, ly, -offsetDist)
        item.rotation.y = Math.PI
      }
      parent.add(item)

      if (isDoor) {
        const dw = Math.min(2.1, stepX * 0.74)
        const dh = Math.min(2.4, faceH * 0.44)
        item.position.y = dh * 0.5 + 0.08
        // True 3-piece outer door frame (NO backing trim slab behind door -> wood door NEVER covered by trim!)
        const fT = 0.12
        const fD = 0.24
        attach(item, new THREE.Mesh(new THREE.BoxGeometry(dw + fT * 2, fT, fD), trimMat), 0, dh * 0.5 + fT * 0.5, fD * 0.5 + 0.02)
        attach(item, new THREE.Mesh(new THREE.BoxGeometry(fT, dh, fD), trimMat), -dw * 0.5 - fT * 0.5, 0, fD * 0.5 + 0.02)
        attach(item, new THREE.Mesh(new THREE.BoxGeometry(fT, dh, fD), trimMat), dw * 0.5 + fT * 0.5, 0, fD * 0.5 + 0.02)
        attach(item, new THREE.Mesh(new THREE.BoxGeometry(dw, dh, 0.14), doorMat), 0, 0, 0.12)
        attach(item, new THREE.Mesh(new THREE.BoxGeometry(0.06, dh, 0.06), trimMat), 0, 0, 0.22)
      } else {
        const ww = Math.min(1.16, stepX * 0.46)
        const wh = Math.min(1.38, stepY * 0.54)
        // Real 4-piece outer wooden casing protruding cleanly 26 cm from siding with zero coplanar overlap!
        const frameT = 0.10
        const depth = 0.26
        attach(item, new THREE.Mesh(new THREE.BoxGeometry(ww + frameT * 2, frameT, depth), trimMat), 0, wh * 0.5 + frameT * 0.5, depth * 0.5 + 0.02)
        attach(item, new THREE.Mesh(new THREE.BoxGeometry(ww + frameT * 2.8, frameT * 1.15, depth + 0.08), trimMat), 0, -wh * 0.5 - frameT * 0.5, depth * 0.5 + 0.05)
        attach(item, new THREE.Mesh(new THREE.BoxGeometry(frameT, wh, depth), trimMat), -ww * 0.5 - frameT * 0.5, 0, depth * 0.5 + 0.02)
        attach(item, new THREE.Mesh(new THREE.BoxGeometry(frameT, wh, depth), trimMat), ww * 0.5 + frameT * 0.5, 0, depth * 0.5 + 0.02)

        const roll = rand()
        const paneMat = roll > 0.82 ? litMatA : roll > 0.64 ? litMatB : darkGlassMat
        // Recessed glass sits 15 cm proud of wall & mullions sit 8 cm proud of glass -> ZERO Z-fighting from 400m out at sea!
        attach(item, new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), paneMat), 0, 0, 0.15)
        attach(item, new THREE.Mesh(new THREE.BoxGeometry(0.05, wh, 0.05), trimMat), 0, 0, 0.23)
        attach(item, new THREE.Mesh(new THREE.BoxGeometry(ww, 0.05, 0.05), trimMat), 0, 0.04, 0.23)
      }
    }
  }
}

export function createCoast(scene) {
  const coldBasaltTex = makeColdBasaltTex()
  coldBasaltTex.wrapS = coldBasaltTex.wrapT = THREE.RepeatWrapping
  coldBasaltTex.needsUpdate = true

  const alpineGraniteTex = makeAlpineGraniteTex()
  alpineGraniteTex.wrapS = alpineGraniteTex.wrapT = THREE.RepeatWrapping
  alpineGraniteTex.needsUpdate = true

  // Wet volcanic storm basalt material with natural dark slate sheen (never overly bright metallic!)
  const rockMat = new THREE.MeshStandardMaterial({
    map: coldBasaltTex,
    bumpMap: coldBasaltTex,
    bumpScale: 0.9,
    vertexColors: true,
    color: 0xffffff,
    roughness: 0.56,
    metalness: 0.10,
  })
  // Matte alpine granite/moss material for Lofoten mountains AND sheltered inland harbour hills (NO shiny plastic!)
  const distantPeakMat = new THREE.MeshStandardMaterial({
    map: alpineGraniteTex,
    bumpMap: alpineGraniteTex,
    bumpScale: 0.45,
    vertexColors: true,
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.02,
  })
  const slateTex = makeSlateRoofTex()
  const slateRoofMat = new THREE.MeshStandardMaterial({
    map: slateTex,
    bumpMap: slateTex,
    bumpScale: 0.18,
    roughness: 0.64,
    metalness: 0.12,
  })
  const darkPilingMat = new THREE.MeshStandardMaterial({
    map: textures.timber,
    color: 0x524438,
    roughness: 0.8,
    metalness: 0.04,
  })
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x1d2128,
    roughness: 0.44,
    metalness: 0.74,
  })
  const jettyPlankMat = new THREE.MeshStandardMaterial({
    map: textures.timber,
    normalMap: textures.timberNorm,
    color: 0x86705a,
    roughness: 0.34,
    metalness: 0.06,
  })
  const graniteQuayTex = makeGraniteQuayTex()
  const masonryMat = new THREE.MeshStandardMaterial({
    map: graniteQuayTex,
    bumpMap: coldBasaltTex,
    bumpScale: 0.24,
    roughness: 0.68,
    metalness: 0.08,
  })
  // Muted salt-weathered Nordic timber architectural trim & window/door materials with ordered polygonOffset
  const trimMutedMat = new THREE.MeshStandardMaterial({
    color: 0xa8a092,
    roughness: 0.76,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  const roofTrimMat = new THREE.MeshStandardMaterial({
    color: 0x3b4048,
    roughness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  const doorWoodMat = new THREE.MeshStandardMaterial({
    map: textures.timber,
    normalMap: textures.timberNorm,
    color: 0x4b382a,
    roughness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  })

  const litTexA = makeLitWindowTex(true)
  const litTexB = makeLitWindowTex(false)
  const darkGlassTex = makeDarkGlassTex()
  const litWarmA = new THREE.MeshStandardMaterial({
    map: litTexA,
    emissive: 0xd99242,
    emissiveMap: litTexA,
    emissiveIntensity: 1.0,
    roughness: 0.22,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  })
  const litWarmB = new THREE.MeshStandardMaterial({
    map: litTexB,
    emissive: 0xa66b2c,
    emissiveMap: litTexB,
    emissiveIntensity: 0.74,
    roughness: 0.22,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  })
  const darkWindowGlass = new THREE.MeshStandardMaterial({
    map: darkGlassTex,
    roughness: 0.14,
    metalness: 0.34,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  })

  // --- 1. ORGANIC LIT BASALT HEADLANDS & MATTE LOFOTEN FJORD MOUNTAINS ---
  // Broad organic rounded lighthouse headland knoll wrapping snugly under BOTH tower & cottage (ZERO exposed plinth or gap!)
  attach(scene, buildBasaltMass(42, 46, 15.1, 11, rockMat, 0.48), BEACON_POS[0] + 4.5, 0, BEACON_POS[2] + 1.5)
  // Rounded coastal basalt massifs flanking starboard (NO sharp low-poly pyramid cones!)
  attach(scene, buildBasaltMass(44, 52, 22, 23, rockMat, 0.18), 86, 0, -256)
  attach(scene, buildBasaltMass(54, 66, 26, 37, rockMat, 0.16), 132, 0, -288)
  // Western harbour headland
  attach(scene, buildBasaltMass(66, 48, 18.5, 63, rockMat, 0.18), -98, 0, -314)
  attach(scene, buildBasaltMass(56, 52, 25, 77, rockMat, 0.16), -158, 0, -280)
  // Sheltered matte inland heather/granite hills set cleanly BEHIND northern & eastern boathouses (ZERO house intersection!)
  attach(scene, buildBasaltMass(72, 48, 26, 91, distantPeakMat, 0.16), -76, 0, -492)
  attach(scene, buildBasaltMass(66, 46, 24, 97, distantPeakMat, 0.16), -16, 0, -498)
  attach(scene, buildBasaltMass(64, 48, 25, 105, distantPeakMat, 0.16), 56, 0, -494)
  attach(scene, buildBasaltMass(50, 58, 22, 119, distantPeakMat, 0.24), 98, 0, -394)
  attach(scene, buildBasaltMass(34, 46, 12.0, 137, distantPeakMat, 0.36), 80, 0, -394)

  // Towering snow-streaked Lofoten alpine fjord mountain range (isotropic granite, matte finish!)
  scene.add(buildFjordPeaks(distantPeakMat))

  // 6 Dramatic Outlying Basalt Sea Stacks & Reef Outcrops forming the navigable storm slalom bay!
  for (const [sx, sz, rx, rz, peakH, seed] of SEA_STACKS) {
    attach(scene, buildBasaltMass(rx, rz, peakH, seed, rockMat, 0.10), sx, 0, sz)
  }

  // --- 2. GROUNDED NORTHWATCH LIGHTHOUSE & WEATHERED STONE KEEPER'S COTTAGE ---
  const lhGroundY = 14.3
  const lhGroup = new THREE.Group()
  attach(scene, lhGroup, BEACON_POS[0], lhGroundY, BEACON_POS[2])

  // Grounded stone collar embedded deeply inside the now-solid outward-facing basalt headland!
  const baseCollar = new THREE.Mesh(new THREE.CylinderGeometry(3.68, 4.1, 4.2, 24), masonryMat)
  baseCollar.castShadow = true
  baseCollar.receiveShadow = true
  attach(lhGroup, baseCollar, 0, -1.75, 0)

  const towerH = BEACON_POS[1] - lhGroundY - 1.35
  const towerMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(2.15, 3.55, towerH, 32),
    new THREE.MeshStandardMaterial({
      map: makeLighthouseTexture(),
      roughness: 0.68,
      metalness: 0.08,
    }),
  )
  towerMesh.castShadow = true
  towerMesh.receiveShadow = true
  attach(lhGroup, towerMesh, 0, towerH * 0.5, 0)

  attach(lhGroup, new THREE.Mesh(new THREE.CylinderGeometry(3.05, 2.22, 0.88, 32), ironMat), 0, towerH + 0.36, 0)
  attach(lhGroup, new THREE.Mesh(new THREE.TorusGeometry(2.92, 0.075, 10, 36), ironMat), 0, towerH + 1.5, 0, Math.PI * 0.5, 0, 0)
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2
    attach(lhGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.88, 6), ironMat), Math.cos(a) * 2.92, towerH + 1.06, Math.sin(a) * 2.92)
  }

  const lanternCore = new THREE.Mesh(
    new THREE.CylinderGeometry(1.48, 1.48, 2.25, 24),
    new THREE.MeshStandardMaterial({
      color: 0xfff4d4,
      emissive: 0xffd072,
      emissiveIntensity: 4.8,
      roughness: 0.15,
    }),
  )
  attach(lhGroup, lanternCore, 0, towerH + 1.84, 0)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    attach(lhGroup, new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.34, 0.08), ironMat), Math.cos(a) * 1.54, towerH + 1.84, Math.sin(a) * 1.54)
  }
  attach(
    lhGroup,
    new THREE.Mesh(
      new THREE.SphereGeometry(1.66, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({ color: 0x8b231b, roughness: 0.45, metalness: 0.35 }),
    ),
    0,
    towerH + 2.88,
    0,
  )
  attach(lhGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 1.5, 8), ironMat), 0, towerH + 4.92, 0)

  // Balanced warm Fresnel lantern down-wash + moody dark-slate storm moonlight on seaward basalt cliff ledges
  attach(lhGroup, new THREE.PointLight(0xffcb78, 34, 85, 1.3), 0, towerH + 1.8, 0)
  attach(lhGroup, new THREE.PointLight(0x88b0dc, 34, 135, 1.15), -26, 12, 34)
  attach(lhGroup, new THREE.PointLight(0x88b0dc, 28, 135, 1.15), 32, 16, 40)
  attach(lhGroup, new THREE.PointLight(0xffc06a, 14, 42, 1.35), 6, 4.5, 16)

  const opticLens = new THREE.Mesh(
    new THREE.CircleGeometry(1.02, 20),
    new THREE.MeshBasicMaterial({ color: 0xfff8e2 }),
  )
  attach(lhGroup, opticLens, 0, towerH + 1.85, 0)

  // Weathered storm-grey stone Keeper's Cottage snugly anchored into the solid headland plateau!
  const cottageGroup = new THREE.Group()
  attach(scene, cottageGroup, BEACON_POS[0] + 10.0, lhGroundY + 0.05, BEACON_POS[2] + 2.6, 0, -0.28, 0)
  attach(cottageGroup, new THREE.Mesh(new THREE.BoxGeometry(8.8, 4.2, 5.8), masonryMat), 0, -1.95, 0)
  const cotWallMat = new THREE.MeshStandardMaterial({
    map: makeWeatheredSidingTex('#7c8289', 307),
    normalMap: textures.timberNorm,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.78,
  })
  attach(cottageGroup, new THREE.Mesh(new THREE.BoxGeometry(8.6, 4.8, 5.6), cotWallMat), 0, 2.4, 0)
  // Entry timber vestibule porch
  attach(cottageGroup, new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.4, 1.2), cotWallMat), -1.8, 1.2, 3.2)
  attach(cottageGroup, new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.2, 1.5), slateRoofMat), -1.8, 2.45, 3.2, 0.25, 0, 0)
  addFacadeDetails(cottageGroup, 8.6, 4.8, 2.81, 'south', 309, 3, 2, trimMutedMat, litWarmA, litWarmB, darkWindowGlass, doorWoodMat, true)
  addFacadeDetails(cottageGroup, 5.6, 4.8, 4.31, 'west', 311, 2, 2, trimMutedMat, litWarmA, litWarmB, darkWindowGlass, doorWoodMat, false)
  addFacadeDetails(cottageGroup, 8.6, 4.8, 2.81, 'north', 313, 3, 2, trimMutedMat, litWarmA, litWarmB, darkWindowGlass, doorWoodMat, false)
  buildPitchedRoof(cottageGroup, 5.6, 8.6, 4.8, 2.4, slateRoofMat, roofTrimMat)
  attach(cottageGroup, new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.2, 0.75), masonryMat), -2.2, 6.7, 0.6)

  // --- 3. AUTHENTIC STEEL LATTICE CHANNEL BUOYS ---
  const buoyObjects = CHANNEL_BUOYS.map((cfg, idx) => {
    const g = new THREE.Group()
    const mutedCol = cfg.kind === 'port' ? 0x942822 : 0x266540
    const bodyMat = new THREE.MeshStandardMaterial({ color: mutedCol, roughness: 0.54, metalness: 0.34 })
    attach(g, new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.05, 1.15, 16), bodyMat), 0, 0.15, 0)
    attach(g, new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.22, 0.14, 16), ironMat), 0, 0.74, 0)
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI * 0.25
      attach(
        g,
        new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 2.45, 6), bodyMat),
        Math.cos(a) * 0.45,
        1.88,
        Math.sin(a) * 0.45,
        -Math.sin(a) * 0.16,
        0,
        Math.cos(a) * 0.16,
      )
    }
    attach(g, new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.12, 12), ironMat), 0, 3.05, 0)
    const lampMat = new THREE.MeshStandardMaterial({
      color: cfg.color,
      emissive: cfg.color,
      emissiveIntensity: 1.8,
      roughness: 0.25,
    })
    attach(g, new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.22, 10), lampMat), 0, 3.22, 0)
    const pt = attach(g, new THREE.PointLight(cfg.color, 1.4, 14, 1.8), 0, 3.35, 0)
    attach(scene, g, cfg.x, 0, cfg.z)
    return { g, cfg, lampMat, pt, phase: idx * 1.4, y: 0, vy: 0, rx: 0, vrx: 0, rz: 0, vrz: 0, lastT: -1 }
  })

  // --- 4. AUTHENTIC NORDIC RORBUER HARBOUR, REAL GRANITE SEAWALL & WORKING QUAY ---
  const harbour = new THREE.Group()
  scene.add(harbour)

  // Separate crisp-tiled stone faces for eastern quay front & south return so granite courses NEVER stretch!
  const seawallLongTex = makeGraniteQuayTex()
  seawallLongTex.repeat.set(7, 1)
  const seawallEndTex = makeGraniteQuayTex()
  seawallEndTex.repeat.set(3.5, 1)
  const seawallMats = [
    new THREE.MeshStandardMaterial({ map: seawallLongTex, bumpMap: coldBasaltTex, bumpScale: 0.22, roughness: 0.68 }), // +X
    new THREE.MeshStandardMaterial({ map: seawallLongTex, bumpMap: coldBasaltTex, bumpScale: 0.22, roughness: 0.68 }), // -X (harbour front)
    new THREE.MeshStandardMaterial({ map: coldBasaltTex, color: 0x626a74, roughness: 0.85 }), // top
    new THREE.MeshStandardMaterial({ color: 0x22262c }), // bottom
    new THREE.MeshStandardMaterial({ map: seawallEndTex, bumpMap: coldBasaltTex, bumpScale: 0.22, roughness: 0.68 }), // +Z (south face seen in Harbour!)
    new THREE.MeshStandardMaterial({ map: seawallEndTex, bumpMap: coldBasaltTex, bumpScale: 0.22, roughness: 0.68 }), // -Z
  ]
  attach(harbour, new THREE.Mesh(new THREE.BoxGeometry(38, 5.4, 70), seawallMats), 37.5, -0.35, -395)
  const wharfWalk = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.36, 70.4), jettyPlankMat)
  wharfWalk.receiveShadow = true
  attach(harbour, wharfWalk, 21.8, 2.38, -395)

  const quayPilings = []
  for (let z = -364; z >= -424; z -= 5.8) {
    attach(harbour, new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 5.8, 10), darkPilingMat), 18.2, -0.25, z)
    attach(harbour, new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.62, 10), ironMat), 18.8, 2.75, z)
    attach(harbour, new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 10), ironMat), 18.8, 3.06, z)
    quayPilings.push(vec3(18.8, 2.86, z))
  }

  // Sturdy diagonally cross-braced northern timber pier along cove head
  attach(harbour, new THREE.Mesh(new THREE.BoxGeometry(66, 0.42, 7.8), jettyPlankMat), -12, 2.22, -426)
  for (let x = -42; x <= 14; x += 6.2) {
    attach(harbour, new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.31, 6.2, 10), darkPilingMat), x, -0.35, -422.4)
    attach(harbour, new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 6.2, 10), darkPilingMat), x, -0.35, -428.8)
    // Diagonal timber cross-brace between piers (adds authentic wooden wharf structure!)
    if (x <= 8) {
      attach(harbour, new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.18, 0.14), darkPilingMat), x + 3.1, 0.9, -422.4, 0, 0, 0.24)
    }
    attach(harbour, new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.62, 10), ironMat), x, 2.72, -422.4)
    attach(harbour, new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 10), ironMat), x, 3.02, -422.4)
    quayPilings.push(vec3(x, 2.84, -422.4))
  }

  // Varied authentic Nordic Rorbuer (well-spaced roofs, shingled slate slopes, recessed windows, zero cliff clip!)
  const rorbuSpecs = [
    { x: 28.4, z: -370.5, w: 8.4, h: 5.8, d: 10.8, col: '#742821', cols: 3, rows: 2, seed: 401, rot: 0, door: true },
    { x: 29.6, z: -382.5, w: 9.8, h: 7.2, d: 11.4, col: '#ad7f38', cols: 3, rows: 2, seed: 409, rot: Math.PI * 0.5, door: true },
    { x: 28.0, z: -395.0, w: 8.0, h: 5.2, d: 9.6, col: '#3a4c5e', cols: 3, rows: 2, seed: 419, rot: -0.02, door: true },
    { x: 29.8, z: -407.0, w: 10.6, h: 7.8, d: 12.2, col: '#7b2922', cols: 4, rows: 2, seed: 431, rot: 0.03, door: true },
    { x: 28.6, z: -419.5, w: 8.8, h: 6.2, d: 10.0, col: '#b3b1a8', cols: 3, rows: 2, seed: 443, rot: Math.PI * 0.5, door: true },
    // Second hillside tier widely spaced & cleanly behind waterfront row (ZERO roof overlaps!)
    { x: 48.8, z: -371.0, w: 9.6, h: 7.0, d: 10.6, col: '#445360', cols: 3, rows: 2, seed: 457, rot: 0.04, yOff: 3.4, foundation: true },
    { x: 49.4, z: -392.0, w: 9.4, h: 6.6, d: 10.8, col: '#732821', cols: 3, rows: 2, seed: 463, rot: Math.PI * 0.5 - 0.04, yOff: 3.8, foundation: true },
    { x: 49.6, z: -413.0, w: 10.4, h: 7.6, d: 11.2, col: '#a47936', cols: 4, rows: 2, seed: 479, rot: 0.02, yOff: 3.6, foundation: true },
    // Northern cove head stilt boathouses safely set clear of headland slope
    { x: 7.5, z: -434.2, w: 10.2, h: 6.4, d: 9.0, col: '#792921', cols: 3, rows: 2, seed: 491, rot: Math.PI * 0.5, stilts: true, door: true },
    { x: -5.2, z: -434.8, w: 9.0, h: 5.5, d: 8.4, col: '#b0833c', cols: 3, rows: 2, seed: 503, rot: 0.03, stilts: true, door: true },
    { x: -18.2, z: -433.6, w: 10.8, h: 7.4, d: 9.4, col: '#394b5d', cols: 4, rows: 2, seed: 521, rot: Math.PI * 0.5 - 0.02, stilts: true, door: true },
    { x: -31.8, z: -434.8, w: 8.8, h: 5.5, d: 8.6, col: '#742720', cols: 3, rows: 2, seed: 541, rot: Math.PI * 0.5, stilts: true, door: true },
  ]

  for (const spec of rorbuSpecs) {
    const bldg = new THREE.Group()
    const baseY = 2.57 + (spec.yOff || 0)
    attach(harbour, bldg, spec.x, baseY, spec.z, 0, spec.rot, 0)

    const sidingTex = makeWeatheredSidingTex(spec.col, spec.seed)
    const wallMat = new THREE.MeshStandardMaterial({
      map: sidingTex,
      normalMap: textures.timberNorm,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.78,
      metalness: 0.04,
    })

    const body = new THREE.Mesh(new THREE.BoxGeometry(spec.d, spec.h, spec.w), wallMat)
    body.castShadow = true
    body.receiveShadow = true
    attach(bldg, body, 0, spec.h * 0.5, 0)

    // Non-coplanar exterior corner trim boards (proud of wall corners, stopped short of top/bottom -> ZERO flicker!)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        attach(
          bldg,
          new THREE.Mesh(new THREE.BoxGeometry(0.26, spec.h - 0.08, 0.26), trimMutedMat),
          sx * (spec.d * 0.5 + 0.03),
          spec.h * 0.5,
          sz * (spec.w * 0.5 + 0.03),
        )
      }
    }

    addFacadeDetails(bldg, spec.w, spec.h, spec.d * 0.5, 'west', spec.seed + 1, spec.cols, spec.rows, trimMutedMat, litWarmA, litWarmB, darkWindowGlass, doorWoodMat, !!spec.door)
    addFacadeDetails(bldg, spec.w, spec.h, spec.d * 0.5, 'east', spec.seed + 3, spec.cols, spec.rows, trimMutedMat, litWarmA, litWarmB, darkWindowGlass, doorWoodMat, false)
    addFacadeDetails(bldg, spec.d, spec.h, spec.w * 0.5, 'south', spec.seed + 7, spec.cols, spec.rows, trimMutedMat, litWarmA, litWarmB, darkWindowGlass, doorWoodMat, !!spec.door)
    addFacadeDetails(bldg, spec.d, spec.h, spec.w * 0.5, 'north', spec.seed + 11, spec.cols, spec.rows, trimMutedMat, litWarmA, litWarmB, darkWindowGlass, doorWoodMat, !!spec.door)

    const roofH = spec.w * (0.36 + (spec.seed % 3) * 0.04)
    buildPitchedRoof(bldg, spec.w, spec.d, spec.h, roofH, slateRoofMat, roofTrimMat)

    // Matching solid gable triangle ends sitting strictly above body top (ZERO coplanar overlap with walls or roof!)
    const gableMat = new THREE.MeshStandardMaterial({
      map: sidingTex,
      normalMap: textures.timberNorm,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
    const gShape = new THREE.Shape()
    gShape.moveTo(-spec.w * 0.495, 0)
    gShape.lineTo(0, roofH - 0.14)
    gShape.lineTo(spec.w * 0.495, 0)
    gShape.closePath()
    const gGeo = new THREE.ShapeGeometry(gShape)
    for (const s of [-1, 1]) {
      attach(bldg, new THREE.Mesh(gGeo, gableMat), s * (spec.d * 0.5 + 0.03), spec.h + 0.01, 0, 0, s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, 0)
      // 4-piece attic window trim frame surrounding dark glass (no solid trim backing!)
      const ax = s * (spec.d * 0.5 + 0.14)
      const ay = spec.h + roofH * 0.42
      attach(bldg, new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.84), trimMutedMat), ax, ay + 0.40, 0)
      attach(bldg, new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.84), trimMutedMat), ax, ay - 0.40, 0)
      attach(bldg, new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.09), trimMutedMat), ax, ay, 0.37)
      attach(bldg, new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.09), trimMutedMat), ax, ay, -0.37)
      attach(bldg, new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.72), darkWindowGlass), s * (spec.d * 0.5 + 0.16), ay, 0, 0, s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, 0)
    }

    if (spec.foundation) {
      attach(bldg, new THREE.Mesh(new THREE.BoxGeometry(spec.d + 0.7, 8.5, spec.w + 0.7), masonryMat), 0, -4.15, 0)
    } else if (spec.stilts) {
      for (const sx of [-spec.d * 0.44, 0, spec.d * 0.44]) {
        for (const sz of [-spec.w * 0.42, spec.w * 0.42]) {
          attach(bldg, new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.24, 5.4, 8), darkPilingMat), sx, -2.5, sz)
        }
      }
    }

    if (spec.seed % 2 === 1) {
      attach(bldg, new THREE.Mesh(new THREE.BoxGeometry(0.68, 2.2, 0.68), masonryMat), 1.4, spec.h + roofH * 0.65, spec.w * 0.16)
    }
  }

  // Abundant authentic working wharf clutter: barrels, stacked fish boxes, lobster pots, coiled lines!
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x5c402a, roughness: 0.72 })
  const crateMat = new THREE.MeshStandardMaterial({ map: textures.timber, color: 0x947958, roughness: 0.68 })
  const ropePileMat = new THREE.MeshStandardMaterial({ color: 0x9b8662, roughness: 0.9 })
  const netBundleMat = new THREE.MeshStandardMaterial({ color: 0x2a4536, roughness: 0.92 })
  for (const [bx, bz] of [
    [20.2, -365.5],
    [20.8, -370.0],
    [20.4, -378.5],
    [20.6, -386.5],
    [20.2, -395.0],
    [20.8, -403.5],
    [6.5, -424.2],
    [-11.0, -424.0],
  ]) {
    attach(harbour, new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.94, 12), barrelMat), bx, 3.04, bz)
    attach(harbour, new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.58, 0.68), crateMat), bx + 0.9, 2.86, bz + 0.4, 0, 0.28, 0)
    attach(harbour, new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.08, 8, 16), ropePileMat), bx - 0.5, 2.66, bz - 0.8, Math.PI * 0.5, 0, 0)
  }
  attach(harbour, new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 1), netBundleMat), 20.6, 2.85, -362.8).scale.set(1.4, 0.6, 1.2)

  // Hooded maritime quay streetlamps + warm glowing amber halos & light pools
  const lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xffe4aa })
  const poolTex = paintCanvas(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62)
    g.addColorStop(0, 'rgba(255,195,105,0.58)')
    g.addColorStop(0.45, 'rgba(255,165,70,0.22)')
    g.addColorStop(1, 'rgba(255,150,60,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
  })
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const haloSpriteMat = new THREE.SpriteMaterial({ map: poolTex, color: 0xffc878, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false })

  for (const [lx, lz] of [
    [19.6, -372],
    [19.6, -396],
    [19.6, -420],
    [-4.5, -423.6],
    [-26.0, -423.6],
  ]) {
    attach(harbour, new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 4.9, 8), ironMat), lx, 4.85, lz)
    attach(harbour, new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.07, 0.07), ironMat), lx - 0.3, 7.25, lz)
    attach(harbour, new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.22, 12), ironMat), lx - 0.58, 7.16, lz)
    attach(harbour, new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), lampBulbMat), lx - 0.58, 7.04, lz)
    const glow = new THREE.Sprite(haloSpriteMat)
    glow.scale.set(2.8, 2.8, 1)
    attach(harbour, glow, lx - 0.58, 7.02, lz)
    attach(harbour, new THREE.PointLight(0xffb456, 16.0, 34, 1.35), lx - 0.58, 6.7, lz)
    attach(harbour, new THREE.Mesh(new THREE.PlaneGeometry(7.6, 7.6), poolMat), lx - 0.3, 2.6, lz, -Math.PI * 0.5, 0, 0)
  }

  // --- 5. ANIMATED NORTH ATLANTIC SEABIRDS (Storm Petrels at sea + Nordic Gulls soaring over Dawn Harbour!) ---
  const gullWhiteMat = new THREE.MeshStandardMaterial({ color: 0xe6e4dc, roughness: 0.72, side: THREE.DoubleSide })
  const gullWingMat = new THREE.MeshStandardMaterial({ color: 0x8e99a6, roughness: 0.75, side: THREE.DoubleSide })
  const petrelMat = new THREE.MeshStandardMaterial({ color: 0x262e38, roughness: 0.82, side: THREE.DoubleSide })

  const wingShape = new THREE.Shape()
  wingShape.moveTo(0, 0)
  wingShape.lineTo(0.48, 0.09)
  wingShape.lineTo(0.86, -0.05)
  wingShape.lineTo(0.42, -0.14)
  wingShape.lineTo(0, -0.16)
  wingShape.closePath()
  const rightWingGeo = new THREE.ShapeGeometry(wingShape)
  rightWingGeo.rotateX(-Math.PI * 0.5)
  const leftWingGeo = rightWingGeo.clone()
  leftWingGeo.scale(-1, 1, 1)

  const birds = []
  const birdConfigs = [
    // 8 Nordic gulls wheeling gracefully above the fishing village & dawn harbour
    { kind: 'gull', cx: -4, cz: -392, radX: 28, radZ: 22, alt: 16, speed: 0.34, phase: 0.2, scale: 1.05 },
    { kind: 'gull', cx: 12, cz: -380, radX: 24, radZ: 26, alt: 21, speed: -0.29, phase: 1.4, scale: 0.95 },
    { kind: 'gull', cx: -14, cz: -410, radX: 32, radZ: 20, alt: 19, speed: 0.31, phase: 2.7, scale: 1.1 },
    { kind: 'gull', cx: 6, cz: -402, radX: 22, radZ: 18, alt: 25, speed: -0.26, phase: 4.1, scale: 0.92 },
    { kind: 'gull', cx: -22, cz: -378, radX: 26, radZ: 24, alt: 14.5, speed: 0.38, phase: 5.0, scale: 0.98 },
    { kind: 'gull', cx: 18, cz: -396, radX: 20, radZ: 28, alt: 23, speed: 0.28, phase: 0.9, scale: 1.0 },
    { kind: 'gull', cx: -2, cz: -418, radX: 30, radZ: 18, alt: 27, speed: -0.24, phase: 3.3, scale: 1.08 },
    { kind: 'gull', cx: 8, cz: -368, radX: 26, radZ: 22, alt: 17.5, speed: 0.33, phase: 4.8, scale: 0.94 },
    // 4 agile dark North Atlantic storm petrels skimming above storm swells near the headland
    { kind: 'petrel', cx: -14, cz: -145, radX: 36, radZ: 42, alt: 8.5, speed: 0.56, phase: 0.5, scale: 0.78 },
    { kind: 'petrel', cx: 10, cz: -210, radX: 32, radZ: 34, alt: 9.2, speed: -0.52, phase: 2.2, scale: 0.75 },
    { kind: 'petrel', cx: -18, cz: -255, radX: 28, radZ: 36, alt: 11.0, speed: 0.48, phase: 3.9, scale: 0.80 },
    { kind: 'petrel', cx: 6, cz: -95, radX: 38, radZ: 38, alt: 7.8, speed: -0.58, phase: 5.4, scale: 0.72 },
  ]
  for (const cfg of birdConfigs) {
    const g = new THREE.Group()
    const bodyMat = cfg.kind === 'gull' ? gullWhiteMat : petrelMat
    const wMat = cfg.kind === 'gull' ? gullWingMat : petrelMat
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.56, 6), bodyMat)
    body.rotation.x = Math.PI * 0.5
    g.add(body)
    const wingL = new THREE.Mesh(leftWingGeo, wMat)
    const wingR = new THREE.Mesh(rightWingGeo, wMat)
    g.add(wingL)
    g.add(wingR)
    g.scale.setScalar(cfg.scale)
    scene.add(g)
    birds.push({ g, wingL, wingR, cfg })
  }

  function update(state, beamDir) {
    const wt = state.waveTime ?? state.t
    const rough = state.seaRoughness ?? 0.65
    const dl = state.daylight ?? 0
    const tw = state.twilight ?? 0
    const nightVis = Math.max(0, 1 - dl * 1.15 - tw * 0.4)
    const angle = Math.atan2(beamDir.x, beamDir.z)
    opticLens.position.set(Math.sin(angle) * 1.6, towerH + 1.85, Math.cos(angle) * 1.6)
    opticLens.rotation.y = angle
    lanternCore.material.emissiveIntensity = 0.6 + 4.2 * nightVis

    for (const b of birds) {
      const c = b.cfg
      const a = state.t * c.speed + c.phase
      const x = c.cx + Math.cos(a) * c.radX
      const z = c.cz + Math.sin(a) * c.radZ
      const vx = -Math.sin(a) * c.radX * c.speed
      const vz = Math.cos(a) * c.radZ * c.speed
      const glideWave = Math.sin(state.t * 1.1 + c.phase * 2.0) * 1.4
      b.g.position.set(x, c.alt + glideWave, z)
      b.g.rotation.y = Math.atan2(vx, vz)
      b.g.rotation.z = Math.sign(c.speed) * 0.24
      const flapCycle = Math.sin(state.t * 0.7 + c.phase)
      const flapAmp = flapCycle > -0.15 ? 0.52 : 0.08
      const flap = Math.sin(state.t * (c.kind === 'petrel' ? 9.5 : 6.4) + c.phase * 3.0) * flapAmp + 0.10
      b.wingL.rotation.z = -flap
      b.wingR.rotation.z = flap
      b.g.visible = c.kind === 'gull' ? dl > 0.20 || tw > 0.25 : rough > 0.35
    }

    for (const b of buoyObjects) {
      const h = sampleSeaHeight(b.cfg.x, b.cfg.z, wt, 0, rough)
      const hx = sampleSeaHeight(b.cfg.x + 1.5, b.cfg.z, wt, 0, rough) - h
      const hz = sampleSeaHeight(b.cfg.x, b.cfg.z + 1.5, wt, 0, rough) - h
      const targetRz = -Math.atan2(hx, 1.5) * 0.72
      const targetRx = Math.atan2(hz, 1.5) * 0.72
      const dt = b.lastT < 0 || Math.abs(state.t - b.lastT) > 0.25 ? 0 : Math.min(0.05, Math.max(0, state.t - b.lastT))
      b.lastT = state.t

      if (dt === 0) {
        b.y = h - 0.12
        b.vy = 0
        b.rx = targetRx
        b.vrx = 0
        b.rz = targetRz
        b.vrz = 0
      } else {
        b.vy += ((h - 0.12 - b.y) * 24.0 - b.vy * 4.8) * dt
        b.y += b.vy * dt
        b.vrx += ((targetRx - b.rx) * 14.0 - b.vrx * 3.2) * dt
        b.rx += b.vrx * dt
        b.vrz += ((targetRz - b.rz) * 14.0 - b.vrz * 3.2) * dt
        b.rz += b.vrz * dt
      }

      b.g.position.y = b.y
      b.g.rotation.z = b.rz
      b.g.rotation.x = b.rx
      const pulse = 0.15 + 0.85 * Math.pow(0.5 + 0.5 * Math.sin(state.t * 2.0 + b.phase), 8)
      b.lampMat.emissiveIntensity = (0.35 + 1.8 * pulse) * (0.18 + 0.82 * nightVis)
      b.pt.intensity = (0.4 + 1.4 * pulse) * nightVis
    }
  }

  return { update, quayPilings }
}
