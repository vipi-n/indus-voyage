import * as THREE from 'three'
import { vec3, attach, createRng, paintCanvas, buildGrid, textures } from './common.js'

// MV INDUS — Heavy 17.8 m ocean-going steel trawler / North Atlantic expedition cutter (~1.55x larger, rugged industrial realism!)
// Longitudinal span: bow stem z = -9.2 m to broad transom z = +7.8 m (17.0 m hull, 17.8 m LOA w/ raked prow), beam ~5.9 m.
export function hullHalfBeam(z) {
  const bowT = Math.max(0, -z) / 9.0
  const sternT = Math.max(0, z) / 7.8
  return Math.max(0.0, 2.95 * (1 - Math.pow(bowT, 2.08) - 0.18 * Math.pow(sternT, 2.05)))
}

function sheerHeight(z) {
  const bowRise = Math.pow(Math.max(0, -z) / 9.0, 1.72) * 1.48
  const sternRise = Math.pow(Math.max(0, z) / 7.8, 2.0) * 0.28
  return 2.18 + bowRise + sternRise
}

// Heavy weathered industrial steel paint built over real photographic surface grain (ZERO toy plastic!)
function makeWeatheredSteelTex(baseHex, grimeAlpha = 0.22, seed = 17) {
  const rand = createRng(seed)
  const grainSrc = textures.basalt.image
  return paintCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = baseHex
    ctx.fillRect(0, 0, w, h)
    // Subtle real micro-grain blended into steel paint
    ctx.save()
    ctx.globalAlpha = 0.16
    ctx.drawImage(grainSrc, 0, 0, w, h)
    ctx.restore()

    // Welded steel hull/superstructure plate seams & rivet dots
    ctx.strokeStyle = 'rgba(10,14,18,0.26)'
    ctx.lineWidth = 2
    for (let y = 0; y < h; y += 128) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(w, y)
      ctx.stroke()
    }
    for (let x = 0; x < w; x += 256) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, h)
      ctx.stroke()
    }
    // Organic rain-wash grime & rust weeping down welds
    for (let i = 0; i < 280; i++) {
      const rx = rand() * w
      const ry = rand() * h
      const len = 24 + Math.pow(rand(), 1.5) * 130
      const g = ctx.createLinearGradient(rx, ry, rx, ry + len)
      g.addColorStop(0, `rgba(64,28,12,${grimeAlpha * (0.4 + rand() * 0.9)})`)
      g.addColorStop(1, 'rgba(64,28,12,0)')
      ctx.fillStyle = g
      ctx.fillRect(rx, ry, 1.5 + rand() * 4.5, len)
    }
    const g = ctx.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, 'rgba(8,12,16,0.28)')
    g.addColorStop(0.45, 'rgba(0,0,0,0)')
    g.addColorStop(1, 'rgba(8,12,16,0.38)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
  }, true)
}

// Rugged dark ocean-going naval-slate & oxidized rust-red steel hull for MV INDUS!
function makeHullPaintTexture(isStarboard = false) {
  const grainSrc = textures.basalt.image
  return paintCanvas(1024, 512, (ctx, w, h) => {
    // Deep industrial steel-slate upper topsides & high flared bulwark (real heavy North Sea vessel palette!)
    ctx.fillStyle = '#24323f'
    ctx.fillRect(0, 0, w, h * 0.64)
    // Weathered dull ochre/cream maritime sheer stripe near upper gunwale
    ctx.fillStyle = '#a89c86'
    ctx.fillRect(0, h * 0.14, w, h * 0.036)
    // Heavy anti-fouling oxidized iron-oxide red lower hull & waterline boot
    ctx.fillStyle = '#5e1d18'
    ctx.fillRect(0, h * 0.64, w, h * 0.36)
    ctx.fillStyle = '#cfc7b8'
    ctx.fillRect(0, h * 0.635, w, h * 0.022)

    // Overlay real photographic surface roughness grain
    ctx.save()
    ctx.globalAlpha = 0.22
    ctx.drawImage(grainSrc, 0, 0, w, h)
    ctx.restore()

    // Heavy welded hull plate courses & vertical framing ribs
    ctx.strokeStyle = 'rgba(10,14,18,0.32)'
    ctx.lineWidth = 2
    for (let x = 0; x < w; x += 48) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, h)
      ctx.stroke()
    }
    for (let y = 80; y < h; y += 90) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(w, y)
      ctx.stroke()
    }

    // Authentic North Sea rust streaks weeping from anchor hawsepipe, scupper ports & caprail
    const rand = createRng(41)
    for (let i = 0; i < 240; i++) {
      const rx = rand() * w
      const ry = h * (0.04 + rand() * 0.66)
      const len = 16 + Math.pow(rand(), 1.6) * 120
      const g = ctx.createLinearGradient(rx, ry, rx, ry + len)
      g.addColorStop(0, `rgba(98,42,18,${0.22 + rand() * 0.34})`)
      g.addColorStop(1, 'rgba(98,42,18,0)')
      ctx.fillStyle = g
      ctx.fillRect(rx, ry, 2 + rand() * 5, len)
    }
    // Dark anchor-chain scrape scar near the bow hawsepipe
    const hx = isStarboard ? w * 0.89 : w * 0.11
    const hGrad = ctx.createLinearGradient(hx, h * 0.2, hx, h * 0.72)
    hGrad.addColorStop(0, 'rgba(110,44,16,0.75)')
    hGrad.addColorStop(0.5, 'rgba(72,32,14,0.45)')
    hGrad.addColorStop(1, 'rgba(72,32,14,0)')
    ctx.fillStyle = hGrad
    ctx.fillRect(hx - 14, h * 0.2, 28, h * 0.52)

    // Bold weathered bow vessel name INDUS + registry (unobstructed above lower rub-rail!)
    ctx.save()
    if (isStarboard) {
      ctx.translate(w, 0)
      ctx.scale(-1, 1)
    }
    ctx.fillStyle = '#ece5d6'
    ctx.font = 'bold 44px "Helvetica Neue", Arial, sans-serif'
    ctx.textAlign = 'center'
    const tx = isStarboard ? w * 0.80 : w * 0.20
    ctx.fillText('INDUS', tx, h * 0.275)
    ctx.font = '600 22px "Helvetica Neue", Arial, sans-serif'
    ctx.fillStyle = '#c4bcb0'
    ctx.fillText('IN-04', tx, h * 0.345)
    ctx.restore()
  })
}

function makeTransomTexture() {
  const grainSrc = textures.basalt.image
  return paintCanvas(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#22303c'
    ctx.fillRect(0, 0, w, h * 0.66)
    ctx.fillStyle = '#a49882'
    ctx.fillRect(0, h * 0.14, w, 10)
    ctx.fillStyle = '#5c1d18'
    ctx.fillRect(0, h * 0.66, w, h * 0.34)
    ctx.save()
    ctx.globalAlpha = 0.2
    ctx.drawImage(grainSrc, 0, 0, w, h)
    ctx.restore()

    const rand = createRng(63)
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = `rgba(68,30,14,${0.08 + rand() * 0.16})`
      ctx.fillRect(rand() * w, 24, 2 + rand() * 5, 40 + rand() * 130)
    }
    ctx.fillStyle = '#ece5d6'
    ctx.font = 'bold 64px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.fillText('INDUS', w * 0.5, 118)
    ctx.font = '600 22px "Helvetica Neue", Arial, sans-serif'
    ctx.fillStyle = '#c8c0b2'
    ctx.fillText('NORTHWATCH  ·  IN-04', w * 0.5, 156)
  })
}

function makeCompassDial() {
  return paintCanvas(256, 256, (ctx, w, h) => {
    const cx = w / 2
    const cy = h / 2
    const bg = ctx.createRadialGradient(cx, cy, 18, cx, cy, 124)
    bg.addColorStop(0, '#161b22')
    bg.addColorStop(1, '#090c10')
    ctx.fillStyle = bg
    ctx.beginPath()
    ctx.arc(cx, cy, 124, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#b99652'
    ctx.lineWidth = 5
    ctx.stroke()

    for (let a = 0; a < 360; a += 5) {
      const r = (a * Math.PI) / 180
      const major = a % 30 === 0
      const med = a % 10 === 0
      const inner = major ? 80 : med ? 95 : 104
      ctx.strokeStyle = a % 90 === 0 ? '#ebd8ae' : '#8592a0'
      ctx.lineWidth = major ? 2.8 : 1.2
      ctx.beginPath()
      ctx.moveTo(cx + Math.sin(r) * inner, cy - Math.cos(r) * inner)
      ctx.lineTo(cx + Math.sin(r) * 114, cy - Math.cos(r) * 114)
      ctx.stroke()
    }
    ctx.font = 'bold 26px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const [label, deg, col] of [
      ['N', 0, '#d94538'],
      ['E', 90, '#e6d6b4'],
      ['S', 180, '#e6d6b4'],
      ['W', 270, '#e6d6b4'],
    ]) {
      const r = (deg * Math.PI) / 180
      ctx.fillStyle = col
      ctx.fillText(label, cx + Math.sin(r) * 58, cy - Math.cos(r) * 58)
    }
    ctx.fillStyle = '#d94034'
    ctx.beginPath()
    ctx.moveTo(cx, cy - 42)
    ctx.lineTo(cx + 8, cy)
    ctx.lineTo(cx - 8, cy)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#bcc8d4'
    ctx.beginPath()
    ctx.moveTo(cx, cy + 36)
    ctx.lineTo(cx + 7, cy)
    ctx.lineTo(cx - 7, cy)
    ctx.closePath()
    ctx.fill()
  })
}

function makeGaugeFace(isClock) {
  return paintCanvas(256, 256, (ctx) => {
    const cx = 128
    const cy = 128
    const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, 122)
    g.addColorStop(0, '#b5a486')
    g.addColorStop(0.75, '#968362')
    g.addColorStop(1, '#584933')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(cx, cy, 122, 0, Math.PI * 2)
    ctx.fill()

    ctx.strokeStyle = 'rgba(14,10,6,0.72)'
    ctx.lineWidth = 14
    ctx.beginPath()
    ctx.arc(cx, cy, 114, 0, Math.PI * 2)
    ctx.stroke()

    const ticks = isClock ? 60 : 48
    for (let i = 0; i < ticks; i++) {
      const a = (i / ticks) * Math.PI * 2
      const maj = i % (isClock ? 5 : 6) === 0
      ctx.beginPath()
      ctx.moveTo(cx + Math.sin(a) * (maj ? 84 : 95), cy - Math.cos(a) * (maj ? 84 : 95))
      ctx.lineTo(cx + Math.sin(a) * 104, cy - Math.cos(a) * 104)
      ctx.lineWidth = maj ? 3.5 : 1.5
      ctx.strokeStyle = '#181410'
      ctx.stroke()
    }

    ctx.fillStyle = '#181410'
    ctx.font = 'bold 20px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (isClock) {
      const nums = ['XII', 'III', 'VI', 'IX']
      nums.forEach((n, idx) => {
        const a = (idx * Math.PI) / 2
        ctx.fillText(n, cx + Math.sin(a) * 64, cy - Math.cos(a) * 64)
      })
      ctx.font = '600 13px "Helvetica Neue", sans-serif'
      ctx.fillText('INDUS', cx, cy + 36)
      ctx.strokeStyle = '#14110e'
      ctx.lineWidth = 6
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      ctx.lineTo(cx - 40, cy - 34)
      ctx.stroke()
      ctx.lineWidth = 3.8
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      ctx.lineTo(cx + 56, cy - 46)
      ctx.stroke()
    } else {
      ctx.font = 'bold 13px "Helvetica Neue", sans-serif'
      ctx.fillText('STORM', cx - 46, cy - 36)
      ctx.fillText('RAIN', cx, cy - 64)
      ctx.fillText('FAIR', cx + 46, cy - 36)
      ctx.fillText('hPa', cx, cy + 44)
      ctx.strokeStyle = '#14110e'
      ctx.lineWidth = 4.2
      ctx.beginPath()
      ctx.moveTo(cx + 20, cy + 16)
      ctx.lineTo(cx - 62, cy - 48)
      ctx.stroke()
    }
    ctx.fillStyle = '#8d6a2d'
    ctx.beginPath()
    ctx.arc(cx, cy, 8, 0, Math.PI * 2)
    ctx.fill()
  })
}

function makeTelegraphDial() {
  return paintCanvas(512, 512, (ctx) => {
    const c = 256
    const bg = ctx.createRadialGradient(c, c, 24, c, c, 244)
    bg.addColorStop(0, '#1f2329')
    bg.addColorStop(1, '#0d1014')
    ctx.fillStyle = bg
    ctx.beginPath()
    ctx.arc(c, c, 244, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#a47d38'
    ctx.lineWidth = 18
    ctx.stroke()

    const sectors = [
      ['FULL', -1.42, '#ded6c2'],
      ['HALF', -0.72, '#ded6c2'],
      ['SLOW', 0.0, '#ded6c2'],
      ['STOP', 0.72, '#d14a39'],
      ['ASTERN', 1.42, '#c87e34'],
    ]
    ctx.strokeStyle = 'rgba(170,136,68,0.42)'
    ctx.lineWidth = 3
    for (const ang of [-1.76, -1.07, -0.36, 0.36, 1.07, 1.76]) {
      ctx.beginPath()
      ctx.moveTo(c + Math.sin(ang) * 95, c - Math.cos(ang) * 95)
      ctx.lineTo(c + Math.sin(ang) * 228, c - Math.cos(ang) * 228)
      ctx.stroke()
    }
    ctx.font = 'bold 28px "Helvetica Neue", Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const [label, ang, col] of sectors) {
      ctx.save()
      ctx.translate(c, c)
      ctx.rotate(ang)
      ctx.fillStyle = col
      ctx.fillText(label, 0, -162)
      ctx.restore()
    }
    ctx.fillStyle = '#9aa4b0'
    ctx.font = '600 20px Georgia, serif'
    ctx.fillText('ENGINE', c, c + 122)

    ctx.strokeStyle = '#cfa24e'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.moveTo(c, c)
    ctx.lineTo(c - 95, c - 95)
    ctx.stroke()
    ctx.fillStyle = '#a87f38'
    ctx.beginPath()
    ctx.arc(c, c, 26, 0, Math.PI * 2)
    ctx.fill()
  })
}

function makeForwardGlassTex() {
  const rand = createRng(101)
  return paintCanvas(1024, 512, (ctx, w, h) => {
    const glare = ctx.createLinearGradient(0, 0, w, h)
    glare.addColorStop(0, 'rgba(145,178,208,0.16)')
    glare.addColorStop(0.32, 'rgba(85,112,140,0.05)')
    glare.addColorStop(0.55, 'rgba(218,176,125,0.14)')
    glare.addColorStop(1, 'rgba(155,186,215,0.15)')
    ctx.fillStyle = glare
    ctx.fillRect(0, 0, w, h)

    for (let i = 0; i < 85; i++) {
      const rx = rand() * w
      const ry = rand() * h * 0.72
      const len = 35 + rand() * 140
      const g = ctx.createLinearGradient(rx, ry, rx + 4, ry + len)
      g.addColorStop(0, 'rgba(210,228,244,0)')
      g.addColorStop(0.5, 'rgba(210,228,244,0.18)')
      g.addColorStop(1, 'rgba(235,245,255,0.3)')
      ctx.strokeStyle = g
      ctx.lineWidth = 1.4 + rand() * 1.4
      ctx.beginPath()
      ctx.moveTo(rx, ry)
      ctx.quadraticCurveTo(rx + (rand() - 0.5) * 14, ry + len * 0.5, rx + 5, ry + len)
      ctx.stroke()
    }
  })
}

function makeSideGlassTex() {
  const rand = createRng(107)
  return paintCanvas(512, 256, (ctx, w, h) => {
    const glare = ctx.createLinearGradient(0, 0, w, h)
    glare.addColorStop(0, 'rgba(135,165,195,0.14)')
    glare.addColorStop(0.5, 'rgba(195,158,112,0.08)')
    glare.addColorStop(1, 'rgba(120,152,182,0.14)')
    ctx.fillStyle = glare
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 38; i++) {
      const rx = rand() * w
      const ry = rand() * h * 0.7
      const len = 25 + rand() * 90
      ctx.strokeStyle = 'rgba(200,220,238,0.16)'
      ctx.lineWidth = 1.2 + rand()
      ctx.beginPath()
      ctx.moveTo(rx, ry)
      ctx.lineTo(rx + 8, ry + len)
      ctx.stroke()
    }
  })
}

function makeTarpTex() {
  const rand = createRng(77)
  return paintCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#8e3818'
    ctx.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y += 6) {
      ctx.fillStyle = `rgba(22,10,6,${0.05 + rand() * 0.07})`
      ctx.fillRect(0, y, w, 2)
    }
    ctx.strokeStyle = '#4e1d0c'
    ctx.lineWidth = 22
    ctx.strokeRect(11, 11, w - 22, h - 22)
    for (let i = 0; i < 85; i++) {
      ctx.fillStyle = `rgba(18,14,12,${0.08 + rand() * 0.14})`
      ctx.beginPath()
      ctx.arc(rand() * w, rand() * h, 14 + rand() * 44, 0, Math.PI * 2)
      ctx.fill()
    }
  })
}

function makePortholeGlassTex() {
  return paintCanvas(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 74, 6, 64, 64, 62)
    g.addColorStop(0, '#e8ad5c')
    g.addColorStop(0.55, '#8c4c1c')
    g.addColorStop(1, '#1e1008')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
  })
}

export function createTrawler(scene) {
  const root = new THREE.Group()
  scene.add(root)

  const timberMap = textures.timber.clone()
  timberMap.repeat.set(4.8, 7.2)
  timberMap.needsUpdate = true
  const timberNorm = textures.timberNorm.clone()
  timberNorm.repeat.set(4.8, 7.2)
  timberNorm.needsUpdate = true

  const ceilingWoodMap = textures.timber.clone()
  ceilingWoodMap.repeat.set(2.8, 2.8)
  ceilingWoodMap.needsUpdate = true

  const steelBump = textures.basalt.clone()
  steelBump.repeat.set(4, 2)
  steelBump.needsUpdate = true

  // Rain-drenched industrial ocean-vessel finishes (true wet clearcoat steel & timber — NEVER plastic!)
  const deckMat = new THREE.MeshPhysicalMaterial({
    map: timberMap,
    normalMap: timberNorm,
    normalScale: new THREE.Vector2(1.1, 1.1),
    color: 0xd4bea0,
    roughness: 0.24,
    metalness: 0.12,
    clearcoat: 0.80,
    clearcoatRoughness: 0.12,
  })
  const mahoganyMat = new THREE.MeshStandardMaterial({
    map: textures.timber,
    normalMap: textures.timberNorm,
    normalScale: new THREE.Vector2(0.6, 0.6),
    color: 0x6f3e21,
    roughness: 0.26,
    metalness: 0.08,
  })
  const darkOakMat = new THREE.MeshStandardMaterial({
    map: textures.timber,
    normalMap: textures.timberNorm,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: 0x4c2d18,
    roughness: 0.38,
    metalness: 0.05,
  })
  const ceilingPlankMat = new THREE.MeshStandardMaterial({
    map: ceilingWoodMap,
    normalMap: textures.timberNorm,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: 0x7c5736,
    roughness: 0.44,
    metalness: 0.04,
  })
  const hullPortMat = new THREE.MeshPhysicalMaterial({
    map: makeHullPaintTexture(false),
    bumpMap: steelBump,
    bumpScale: 0.045,
    roughness: 0.28,
    metalness: 0.36,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    side: THREE.FrontSide,
  })
  const hullStbdMat = new THREE.MeshPhysicalMaterial({
    map: makeHullPaintTexture(true),
    bumpMap: steelBump,
    bumpScale: 0.045,
    roughness: 0.28,
    metalness: 0.36,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    side: THREE.FrontSide,
  })
  const bulwarkInnerTex = makeWeatheredSteelTex('#47525c', 0.24, 37)
  bulwarkInnerTex.repeat.set(4, 1)
  const bulwarkInnerMat = new THREE.MeshStandardMaterial({
    map: bulwarkInnerTex,
    bumpMap: steelBump,
    bumpScale: 0.03,
    roughness: 0.38,
    metalness: 0.28,
    side: THREE.DoubleSide,
  })
  const superWhiteMat = new THREE.MeshPhysicalMaterial({
    map: makeWeatheredSteelTex('#a29f95', 0.26, 11),
    bumpMap: steelBump,
    bumpScale: 0.028,
    roughness: 0.40,
    metalness: 0.20,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
  })
  const superSteelMat = new THREE.MeshPhysicalMaterial({
    map: makeWeatheredSteelTex('#303d49', 0.28, 23),
    bumpMap: steelBump,
    bumpScale: 0.032,
    roughness: 0.38,
    metalness: 0.34,
    clearcoat: 0.72,
    clearcoatRoughness: 0.16,
  })
  const rustRedMat = new THREE.MeshPhysicalMaterial({
    map: makeWeatheredSteelTex('#6a221b', 0.24, 47),
    roughness: 0.42,
    metalness: 0.24,
    clearcoat: 0.62,
    clearcoatRoughness: 0.2,
  })
  const roofGripMat = new THREE.MeshStandardMaterial({
    map: makeWeatheredSteelTex('#3c4248', 0.24, 59),
    roughness: 0.48,
    metalness: 0.26,
  })
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x20252d,
    roughness: 0.36,
    metalness: 0.78,
  })
  const galvSteelMat = new THREE.MeshStandardMaterial({
    color: 0x6f7984,
    roughness: 0.38,
    metalness: 0.72,
  })
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0x9c7634,
    roughness: 0.38,
    metalness: 0.80,
  })
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x16181c,
    roughness: 0.84,
    metalness: 0.04,
  })
  const ropeMat = new THREE.MeshStandardMaterial({
    color: 0x8a7450,
    roughness: 0.92,
    metalness: 0.02,
  })
  const windowGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffd088,
    emissive: 0xff9434,
    emissiveIntensity: 1.35,
    roughness: 0.2,
  })
  const portholeTex = makePortholeGlassTex()
  const portholeGlassMat = new THREE.MeshStandardMaterial({
    map: portholeTex,
    emissive: 0xb86e28,
    emissiveMap: portholeTex,
    emissiveIntensity: 0.72,
    roughness: 0.14,
    metalness: 0.24,
  })
  const fwdGlassMat = new THREE.MeshPhysicalMaterial({
    map: makeForwardGlassTex(),
    color: 0xcce0f2,
    roughness: 0.08,
    metalness: 0.12,
    transparent: true,
    opacity: 0.54,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const sideGlassMat = new THREE.MeshPhysicalMaterial({
    map: makeSideGlassTex(),
    color: 0xc0d6ea,
    roughness: 0.08,
    metalness: 0.12,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const domeGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdcecf8,
    roughness: 0.06,
    metalness: 0.05,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  })

  // --- 1. MASSIVE 17.8m FLARED OCEAN-GOING STEEL HULL (MV INDUS) ---
  function buildHullSide(side) {
    const geo = buildGrid(52, 18, (u, v) => {
      const uu = side < 0 ? 1 - u : u
      const zBase = -9.0 + uu * 16.8
      const bowFactor = Math.pow(Math.max(0, -zBase) / 9.0, 2.15)
      // Sweeping raked North Atlantic trawler bow overhang!
      const z = zBase - bowFactor * (1.05 * v * v - 0.35 * (1 - v))
      const topY = sheerHeight(zBase)
      const keelY = -1.45 + Math.pow(Math.max(0, -zBase) / 9.0, 2.4) * 1.05
      const y = keelY + (topY - keelY) * v
      const halfW = hullHalfBeam(zBase)
      const flare = 1 + v * 0.16 * Math.max(0, -zBase / 9.0)
      const bilge = Math.pow(Math.sin(v * Math.PI * 0.5), 0.56)
      const x = side * halfW * flare * bilge
      return [x, y, z]
    })
    if (side < 0) {
      const uvAttr = geo.attributes.uv
      for (let i = 0; i < uvAttr.count; i++) uvAttr.setX(i, 1 - uvAttr.getX(i))
    }
    const m = new THREE.Mesh(geo, side < 0 ? hullPortMat : hullStbdMat)
    m.castShadow = true
    m.receiveShadow = true
    return m
  }
  root.add(buildHullSide(1))
  root.add(buildHullSide(-1))

  // Inner weathered dark steel bulwark lining
  function buildInnerBulwark(side) {
    const geo = buildGrid(48, 6, (u, v) => {
      const zBase = -8.98 + u * 16.75
      const bowFactor = Math.pow(Math.max(0, -zBase) / 9.0, 2.15)
      const z = zBase - bowFactor * (1.0 * (0.55 + 0.45 * v) ** 2)
      const topY = sheerHeight(zBase)
      const y = 1.15 + (topY - 1.15) * v
      const bowT = Math.max(0, -zBase) / 9.0
      const flare = 1 + v * 0.16 * bowT
      const inset = 0.12 * Math.min(1, (zBase + 8.98) / 0.85)
      const w = Math.max(0.0, hullHalfBeam(zBase) * flare - inset)
      return [side * w, y, z]
    })
    const m = new THREE.Mesh(geo, bulwarkInnerMat)
    m.receiveShadow = true
    return m
  }
  root.add(buildInnerBulwark(1))
  root.add(buildInnerBulwark(-1))

  // Broad stern transom proudly bearing INDUS · NORTHWATCH · IN-04
  const transomGeo = buildGrid(14, 10, (u, v) => {
    const uu = 1 - u
    const x = (uu * 2 - 1) * hullHalfBeam(7.8) * Math.pow(Math.sin(v * Math.PI * 0.5), 0.52)
    const y = -1.35 + (sheerHeight(7.8) - -1.35) * v
    return [x, y, 7.8]
  })
  const tUv = transomGeo.attributes.uv
  for (let i = 0; i < tUv.count; i++) tUv.setX(i, 1 - tUv.getX(i))
  const transom = new THREE.Mesh(
    transomGeo,
    new THREE.MeshStandardMaterial({
      map: makeTransomTexture(),
      bumpMap: steelBump,
      bumpScale: 0.03,
      roughness: 0.28,
      metalness: 0.3,
      side: THREE.FrontSide,
    }),
  )
  transom.castShadow = true
  transom.receiveShadow = true
  root.add(transom)
  attach(root, new THREE.Mesh(new THREE.BoxGeometry(hullHalfBeam(7.7) * 1.85, 1.35, 0.14), bulwarkInnerMat), 0, 1.78, 7.65)

  // Wet planked working deck (normals strictly +Y upward!)
  const deckGeo = buildGrid(44, 14, (u, v) => {
    const z = -8.85 + u * 16.58
    const vv = 1 - v
    const x = (vv * 2 - 1) * Math.max(0.0, hullHalfBeam(z) - 0.08)
    const camber = 0.06 * (1 - (vv * 2 - 1) ** 2)
    const bowRise = Math.pow(Math.max(0, -z - 3.6) / 5.4, 1.75) * 0.72
    return [x, 1.18 + camber + bowRise, z]
  })
  const deckMesh = new THREE.Mesh(deckGeo, deckMat)
  deckMesh.receiveShadow = true
  root.add(deckMesh)

  // Raised steel forecastle turtleback deck at bow (authentic North Atlantic deep-sea trawler feature!)
  const focsleGeo = buildGrid(16, 10, (u, v) => {
    const z = -8.9 + u * 3.1
    const vv = 1 - v
    const x = (vv * 2 - 1) * Math.max(0.0, hullHalfBeam(z) * 1.04 - 0.06)
    const crown = 0.12 * (1 - (vv * 2 - 1) ** 2)
    const rise = Math.pow(Math.max(0, -z - 5.8) / 3.2, 1.4) * 0.52
    return [x, 2.25 + crown + rise, z]
  })
  attach(root, new THREE.Mesh(focsleGeo, roofGripMat), 0, 0, 0)
  // Forecastle break bulkhead wall
  attach(root, new THREE.Mesh(new THREE.BoxGeometry(hullHalfBeam(-5.8) * 1.92, 1.15, 0.18), superSteelMat), 0, 1.72, -5.8)

  // Heavy steel gunwale caprail, twin heavy rubber fender rub-rails, structural bulwark ribs, bow anchors & swinging tire fenders
  const swingingFenders = []
  for (const side of [-1, 1]) {
    const railPts = []
    const rubPts = []
    for (let i = 0; i <= 40; i++) {
      const zBase = -9.0 + (i / 40) * 16.8
      const bowFactor = Math.pow(Math.max(0, -zBase) / 9.0, 2.15)
      const z = zBase - bowFactor * 1.05
      const bowT = Math.max(0, -zBase) / 9.0
      const w = hullHalfBeam(zBase) * (1 + 0.16 * bowT)
      const sy = sheerHeight(zBase)
      railPts.push(vec3(side * w, sy + 0.03, z))
      const rubW = hullHalfBeam(zBase) * (1 + 0.06 * bowT) + 0.05
      rubPts.push(vec3(side * rubW, sy - 1.52, zBase - bowFactor * 0.25))
    }
    root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 48, 0.105, 8, false), darkIronMat))
    root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rubPts), 48, 0.085, 8, false), rubberMat))

    // Steel bulwark structural ribs & white top forecastle guard rail
    for (let z = -5.4; z <= 7.0; z += 1.3) {
      const sy = sheerHeight(z)
      const w = Math.max(0.3, hullHalfBeam(z) - 0.22)
      const hRib = sy - 1.25
      attach(root, new THREE.Mesh(new THREE.BoxGeometry(0.1, hRib, 0.12), bulwarkInnerMat), side * w, 1.25 + hRib * 0.5, z)
    }

    // Heavy ship stockless bow anchor tucked in steel hawsepipe pocket!
    const anchor = new THREE.Group()
    attach(anchor, new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.95, 0.18), darkIronMat), 0, 0, 0)
    attach(anchor, new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.55, 0.45), darkIronMat), 0, -0.32, 0.18, 0.35, 0, 0)
    attach(anchor, new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.55, 0.45), darkIronMat), 0, -0.32, -0.18, -0.35, 0, 0)
    const aw = hullHalfBeam(-7.2) * 1.12
    attach(root, anchor, side * aw, 2.05, -7.45, 0.15, side * -0.25, side * 0.18)

    // Heavy black workship tire fenders hung from gunwale chains with real pendulum swing physics!
    for (const [fz, sc] of [
      [-2.2, 1.0],
      [1.8, 1.12],
      [5.4, 0.96],
    ]) {
      const fw = hullHalfBeam(fz) + 0.14
      const sy = sheerHeight(fz)
      const chainLen = Math.max(0.4, sy - 1.28)
      const pivot = new THREE.Group()
      attach(root, pivot, side * (fw - 0.03), sy - 0.04, fz)
      attach(pivot, new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, chainLen, 6), darkIronMat), 0, -chainLen * 0.5, 0)
      attach(pivot, new THREE.Mesh(new THREE.TorusGeometry(0.32 * sc, 0.12 * sc, 10, 18), rubberMat), side * 0.03, -chainLen, 0, 0, Math.PI * 0.5, 0)
      swingingFenders.push({ pivot, side, len: chainLen, ax: 0, vax: 0, az: 0, vaz: 0 })
    }
  }

  // Heavy hydraulic anchor windlass on raised forecastle deck
  const windlass = new THREE.Group()
  attach(windlass, new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.25, 14), darkIronMat), 0, 0.38, 0, 0, 0, Math.PI * 0.5)
  attach(windlass, new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.58), superSteelMat), 0, 0.28, 0)
  attach(windlass, new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.06, 8, 16), darkIronMat), -0.52, 0.38, 0, 0, Math.PI * 0.5, 0)
  attach(windlass, new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.06, 8, 16), darkIronMat), 0.52, 0.38, 0, 0, Math.PI * 0.5, 0)
  attach(root, windlass, 0, 2.38, -6.75)

  // --- 2. LARGE FORWARD CARGO HOLD WITH WEATHERED LASHED CANVAS TARP ---
  const hatchCoaming = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.72, 3.25), superSteelMat)
  hatchCoaming.castShadow = true
  hatchCoaming.receiveShadow = true
  attach(root, hatchCoaming, 0, 1.54, -3.55)

  const tarpGeo = buildGrid(18, 20, (u, v) => {
    const nx = u * 2 - 1
    const nz = v * 2 - 1
    const x = nx * 1.48
    const z = nz * 1.72
    const overX = Math.max(0, Math.abs(nx) - 0.88) / 0.12
    const overZ = Math.max(0, Math.abs(nz) - 0.9) / 0.1
    const foldDrop = Math.max(overX, overZ) * 0.45
    const subtleSag = -0.04 * Math.cos(nx * Math.PI * 0.5) * Math.cos(nz * Math.PI * 0.5)
    return [x, 0.06 + subtleSag - foldDrop, z]
  })
  const tarpBaseY = new Float32Array(tarpGeo.attributes.position.count)
  for (let i = 0; i < tarpBaseY.length; i++) tarpBaseY[i] = tarpGeo.attributes.position.getY(i)

  const tarpMesh = new THREE.Mesh(
    tarpGeo,
    new THREE.MeshStandardMaterial({
      map: makeTarpTex(),
      roughness: 0.4,
      metalness: 0.06,
      side: THREE.DoubleSide,
    }),
  )
  tarpMesh.castShadow = true
  tarpMesh.receiveShadow = true
  attach(root, tarpMesh, 0, 1.92, -3.55)

  for (const lz of [-1.1, 0, 1.1]) {
    const lashPts = [
      vec3(-1.46, 1.46, -3.55 + lz),
      vec3(-1.42, 1.98, -3.55 + lz),
      vec3(0, 1.95, -3.55 + lz),
      vec3(1.42, 1.98, -3.55 + lz),
      vec3(1.46, 1.46, -3.55 + lz),
    ]
    root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lashPts), 16, 0.028, 6, false), ropeMat))
  }

  // --- 3. TWO-TIER OCEAN SHIP DECKHOUSE + RAISED ENCLOSED STEEL BRIDGE! ---
  // Lower deckhouse (accommodation / galley / engine casing) at y = 1.18..3.18, z = -0.8..+3.1
  const deckHouse = new THREE.Group()
  attach(root, deckHouse, 0, 1.18, 1.05)
  const dhW = 3.72
  const dhH = 1.95
  const dhD = 3.9
  const lowerHouse = new THREE.Mesh(new THREE.BoxGeometry(dhW, dhH, dhD), superWhiteMat)
  lowerHouse.castShadow = true
  lowerHouse.receiveShadow = true
  attach(deckHouse, lowerHouse, 0, dhH * 0.5, 0)
  // Dark steel base kickplate & heavy recessed bulkhead doors + glowing brass portholes along lower deckhouse!
  attach(deckHouse, new THREE.Mesh(new THREE.BoxGeometry(dhW + 0.06, 0.28, dhD + 0.06), superSteelMat), 0, 0.14, 0)
  for (const side of [-1, 1]) {
    for (const pz of [-1.0, 0.1, 1.2]) {
      attach(deckHouse, new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 10, 20), brassMat), side * (dhW * 0.5 + 0.02), 1.25, pz, 0, side * Math.PI * 0.5, 0)
      attach(deckHouse, new THREE.Mesh(new THREE.CircleGeometry(0.21, 20), portholeGlassMat), side * (dhW * 0.5 + 0.015), 1.25, pz, 0, side * Math.PI * 0.5, 0)
    }
    // Exterior steel companionway ladder climbing from aft deck up to bridge deck wing
    attach(deckHouse, new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.25, 0.42), darkIronMat), side * (dhW * 0.5 + 0.15), 1.05, 1.55, -0.32, 0, 0)
  }
  // Aft watertight steel bulkhead door with heavy dog handles & warm overhead bulkhead light
  attach(deckHouse, new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.68, 0.12), superSteelMat), 0, 0.9, dhD * 0.5 + 0.03)
  attach(deckHouse, new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 8, 16), brassMat), 0, 1.38, dhD * 0.5 + 0.1)
  attach(deckHouse, new THREE.Mesh(new THREE.CircleGeometry(0.15, 16), portholeGlassMat), 0, 1.38, dhD * 0.5 + 0.095)
  // Bridge deck cantilevered wing walkways wrapping lower deckhouse top
  attach(deckHouse, new THREE.Mesh(new THREE.BoxGeometry(dhW + 0.95, 0.16, dhD + 0.65), roofGripMat), 0, dhH + 0.06, -0.05)

  // Upper Navigation Bridge / Wheelhouse perched high at y = 3.24 (commanding view over the 18m bow!)
  const cabin = new THREE.Group()
  attach(root, cabin, 0, 3.22, 0.85)

  const wallH = 1.02
  const cabW = 3.24
  const cabD = 2.65
  const winH = 1.05
  const roofY = wallH + winH

  // Forward & side steel bridge walls (dark oak wainscoting inside, weathered white/slate steel outside!)
  attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(cabW, wallH, 0.12), superWhiteMat), 0, wallH * 0.5, -cabD * 0.5 - 0.02)
  attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(cabW - 0.1, wallH, 0.06), darkOakMat), 0, wallH * 0.5, -cabD * 0.5 + 0.07)
  attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.06, 0.2, 0.04), superSteelMat), 0, wallH - 0.1, -cabD * 0.5 - 0.09)

  for (const side of [-1, 1]) {
    attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(0.1, wallH, cabD), superWhiteMat), side * (cabW * 0.5 - 0.05), wallH * 0.5, 0)
    attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(0.06, wallH, cabD - 0.1), darkOakMat), side * (cabW * 0.5 - 0.13), wallH * 0.5, 0)
    attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, cabD + 0.02), mahoganyMat), side * (cabW * 0.5 - 0.09), wallH + 0.04, 0)
    attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, cabD + 0.06), superSteelMat), side * (cabW * 0.5 - 0.07), roofY - 0.04, 0)
    attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(0.14, winH + 0.04, 0.12), superSteelMat), side * (cabW * 0.5 - 0.07), wallH + winH * 0.5, -cabD * 0.5 + 0.06, -0.1, 0, 0)
    attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(0.11, winH + 0.04, 0.11), superSteelMat), side * (cabW * 0.5 - 0.07), wallH + winH * 0.5, 0.06)

    // Enclosed aft bridge wings with recessed portholes (leaves center doorway cleanly open for bridge cam!)
    attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(0.95, roofY, 0.1), superWhiteMat), side * (cabW * 0.5 - 0.48), roofY * 0.5, cabD * 0.5 - 0.05)
    attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(0.9, roofY - 0.06, 0.06), darkOakMat), side * (cabW * 0.5 - 0.48), roofY * 0.5, cabD * 0.5 - 0.12)
    attach(cabin, new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.028, 10, 22), brassMat), side * (cabW * 0.5 - 0.48), wallH + 0.44, cabD * 0.5 + 0.01)
    attach(cabin, new THREE.Mesh(new THREE.CircleGeometry(0.165, 22), portholeGlassMat), side * (cabW * 0.5 - 0.48), wallH + 0.44, cabD * 0.5 + 0.005)
  }

  // Forward raked heavy dark-slate steel bridge mullions + mahogany interior sill
  attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.06, 0.1, 0.15), superSteelMat), 0, roofY - 0.01, -cabD * 0.5 + 0.06)
  attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.08, 0.08, 0.24), mahoganyMat), 0, wallH + 0.04, -cabD * 0.5 + 0.04)

  for (const mx of [-1.54, -0.52, 0.52, 1.54]) {
    attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(0.095, winH + 0.06, 0.12), superSteelMat), mx, wallH + winH * 0.5, -cabD * 0.5 + 0.04, -0.11, 0, 0)
    attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(0.12, winH + 0.02, 0.03), rubberMat), mx, wallH + winH * 0.5, -cabD * 0.5 + 0.06, -0.11, 0, 0)
  }

  // Heavy marine pantograph wipers on all 3 forward panoramic bridge panes
  const wipers = []
  for (const wx of [-1.03, 0.0, 1.03]) {
    attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.06), darkIronMat), wx, roofY - 0.04, -cabD * 0.5 + 0.02)
    const wPivot = new THREE.Group()
    attach(cabin, wPivot, wx, roofY - 0.05, -cabD * 0.5 - 0.02, -0.11, 0, 0)
    attach(wPivot, new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.007, 0.46, 6), darkIronMat), -0.014, -0.23, 0)
    attach(wPivot, new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.46, 6), darkIronMat), 0.014, -0.23, 0)
    attach(wPivot, new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.022), darkIronMat), 0, -0.44, 0.006)
    attach(wPivot, new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.4, 0.016), rubberMat), 0, -0.44, 0.016)
    wipers.push(wPivot)
  }

  for (const side of [-1, 1]) {
    attach(cabin, new THREE.Mesh(new THREE.PlaneGeometry(cabD - 0.34, winH - 0.08), sideGlassMat), side * (cabW * 0.5 - 0.04), wallH + winH * 0.5, -0.05, 0, side * Math.PI * 0.5, 0)
  }
  attach(cabin, new THREE.Mesh(new THREE.PlaneGeometry(cabW - 0.16, winH - 0.06), fwdGlassMat), 0, wallH + winH * 0.5, -cabD * 0.5 + 0.05, -0.11, 0, 0)

  // Warm planked timber bridge ceiling + transverse oak beams + brass chart lamp
  attach(cabin, new THREE.Mesh(new THREE.PlaneGeometry(cabW - 0.12, cabD - 0.12), ceilingPlankMat), 0, roofY - 0.015, -0.02, Math.PI * 0.5, 0, 0)
  for (const bz of [-0.78, 0.0, 0.78]) {
    attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(cabW - 0.16, 0.085, 0.095), mahoganyMat), 0, roofY - 0.048, bz)
  }

  const bridgeLamp = new THREE.Group()
  attach(cabin, bridgeLamp, 0, roofY - 0.06, -0.32)
  attach(bridgeLamp, new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.105, 0.055, 18), brassMat), 0, 0, 0)
  attach(bridgeLamp, new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), windowGlowMat), 0, -0.055, 0)
  attach(bridgeLamp, new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.008, 8, 20), brassMat), 0, -0.055, 0, Math.PI * 0.5, 0, 0)
  const interiorLight = attach(cabin, new THREE.PointLight(0xffa74c, 5.2, 16.0, 1.35), 0, roofY - 0.24, -0.14)

  // Steel compass-deck bridge roof, heavy safety railing, twin Viking liferafts, searchlights & twin nav boards
  const roof = new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.42, 0.16, cabD + 0.46), superWhiteMat)
  roof.castShadow = true
  roof.receiveShadow = true
  attach(cabin, roof, 0, roofY + 0.08, -0.05)
  attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(cabW - 0.1, 0.03, cabD - 0.04), roofGripMat), 0, roofY + 0.165, -0.04)
  attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.44, 0.09, 0.44), superSteelMat), 0, roofY + 0.01, -cabD * 0.5 - 0.24, 0.22, 0, 0)

  const rW = cabW * 0.5 + 0.14
  const rD = cabD * 0.5 + 0.12
  const rH = roofY + 0.58
  for (const s of [-1, 1]) {
    attach(cabin, new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, cabD + 0.26, 6), galvSteelMat), s * rW, rH, -0.04, Math.PI * 0.5, 0, 0)
    for (const rz of [-rD + 0.04, 0, rD - 0.12]) {
      attach(cabin, new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.44, 6), galvSteelMat), s * rW, roofY + 0.36, rz)
    }
    // Twin cylindrical Viking liferaft canisters mounted on roof deck flanks
    const raft = new THREE.Group()
    attach(cabin, raft, s * 1.15, roofY + 0.38, 0.55)
    attach(raft, new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.56, 10, 16), superWhiteMat), 0, 0, 0, Math.PI * 0.5, 0, 0)
    attach(raft, new THREE.Mesh(new THREE.TorusGeometry(0.226, 0.02, 6, 16), darkIronMat), 0, 0, -0.18)
    attach(raft, new THREE.Mesh(new THREE.TorusGeometry(0.226, 0.02, 6, 16), darkIronMat), 0, 0, 0.18)
  }
  attach(cabin, new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, cabW + 0.28, 6), galvSteelMat), 0, rH, -rD + 0.04, 0, 0, Math.PI * 0.5)

  // Forward marine bridge searchlight + volumetric misty light cone slicing forward into the storm rain!
  attach(cabin, new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.34, 10), darkIronMat), -0.82, roofY + 0.28, -1.02)
  attach(cabin, new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.34, 14), brassMat), -0.82, roofY + 0.5, -1.02, Math.PI * 0.5, 0, 0)
  const foreSpot = new THREE.SpotLight(0xffe4b8, 30, 46, 0.60, 0.65, 1.25)
  attach(cabin, foreSpot, -0.82, roofY + 0.5, -1.2)
  const foreSpotTarget = new THREE.Object3D()
  attach(root, foreSpotTarget, 0, 1.2, -14.0)
  foreSpot.target = foreSpotTarget

  // Photorealistic volumetric Fresnel-feathered searchlight beam (ZERO hard cone edges, fades invisibly at grazing angles!)
  const searchConeUniforms = {
    uOpacity: { value: 0.36 },
    uTime: { value: 0 },
  }
  const searchConeMat = new THREE.ShaderMaterial({
    uniforms: searchConeUniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vPosV;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vPosV = mv.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform float uTime;
      varying vec3 vNormalV;
      varying vec3 vPosV;
      varying vec2 vUv;
      void main() {
        vec3 V = normalize(-vPosV);
        // Soft gaseous Fresnel edge falloff eliminates ALL hard geometric cone silhouettes!
        float edge = pow(max(0.0, dot(normalize(vNormalV), V)), 2.8);
        // vUv.y = 1.0 at lamp tip, 0.0 at far 22m end
        float along = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.90, vUv.y);
        float mist = 0.82 + 0.18 * sin(vUv.y * 18.0 - uTime * 4.5 + vUv.x * 6.28);
        float a = edge * along * mist * uOpacity;
        if (a < 0.002) discard;
        vec3 col = mix(vec3(0.55, 0.74, 0.96), vec3(1.0, 0.88, 0.64), vUv.y);
        gl_FragColor = vec4(col, a);
      }
    `,
  })
  const coneGeo = new THREE.ConeGeometry(2.8, 20, 28, 1, true)
  coneGeo.translate(0, -10, 0)
  coneGeo.rotateX(Math.PI * 0.5)
  const searchCone = new THREE.Mesh(coneGeo, searchConeMat)
  attach(cabin, searchCone, -0.82, roofY + 0.5, -1.24, -0.22, 0.04, 0)

  // Soft additive maritime light-halo texture for navigation lights, masthead lamp & aft floodlights!
  const glowHaloTex = paintCanvas(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62)
    g.addColorStop(0, 'rgba(255,255,255,0.92)')
    g.addColorStop(0.25, 'rgba(255,255,255,0.36)')
    g.addColorStop(0.65, 'rgba(255,255,255,0.06)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
  })
  const portHaloMat = new THREE.SpriteMaterial({ map: glowHaloTex, color: 0xff3b28, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
  const stbdHaloMat = new THREE.SpriteMaterial({ map: glowHaloTex, color: 0x26e870, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
  const warmHaloMat = new THREE.SpriteMaterial({ map: glowHaloTex, color: 0xffcb78, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false })

  const portNavMat = new THREE.MeshStandardMaterial({ color: 0xff3b2f, emissive: 0xff261a, emissiveIntensity: 3.8 })
  const stbdNavMat = new THREE.MeshStandardMaterial({ color: 0x2de06e, emissive: 0x1fd15e, emissiveIntensity: 3.8 })
  attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, 0.44), darkIronMat), -cabW * 0.5 - 0.14, roofY + 0.24, -0.62)
  attach(cabin, new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), portNavMat), -cabW * 0.5 - 0.14, roofY + 0.24, -0.82)
  const portHalo = new THREE.Sprite(portHaloMat)
  portHalo.scale.set(1.15, 1.15, 1)
  attach(cabin, portHalo, -cabW * 0.5 - 0.14, roofY + 0.24, -0.86)

  attach(cabin, new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, 0.44), darkIronMat), cabW * 0.5 + 0.14, roofY + 0.24, -0.62)
  attach(cabin, new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), stbdNavMat), cabW * 0.5 + 0.14, roofY + 0.24, -0.82)
  const stbdHalo = new THREE.Sprite(stbdHaloMat)
  stbdHalo.scale.set(1.15, 1.15, 1)
  attach(cabin, stbdHalo, cabW * 0.5 + 0.14, roofY + 0.24, -0.86)

  // --- 4. HEAVY INDUSTRIAL STEEL EXHAUST FUNNEL + TRIPOD RADAR MAST + OPEN-ARRAY SCANNER ---
  const funnel = new THREE.Group()
  attach(cabin, funnel, 0.96, roofY + 0.12, 0.92)
  attach(funnel, new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 1.85, 18), rustRedMat), 0, 0.92, 0)
  attach(funnel, new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.42, 18), darkIronMat), 0, 1.72, 0)
  attach(funnel, new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.5, 10), darkIronMat), 0.08, 2.04, 0)

  const mastGroup = new THREE.Group()
  attach(cabin, mastGroup, 0, roofY + 0.16, -0.22)
  attach(mastGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.145, 5.2, 14), galvSteelMat), 0, 2.6, 0)
  for (const s of [-1, 1]) {
    attach(mastGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.056, 2.65, 8), galvSteelMat), s * 0.52, 1.24, 0.5, -0.34, 0, s * 0.34)
  }
  for (let ry = 0.55; ry <= 3.5; ry += 0.42) {
    attach(mastGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.38, 6), darkIronMat), 0, ry, 0.14, 0, 0, Math.PI * 0.5)
  }
  // Dual signal yards + open-array Furuno marine radar scanner + SATCOM radome!
  attach(mastGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.046, 3.6, 10), galvSteelMat), 0, 3.55, 0, 0, 0, Math.PI * 0.5)
  attach(mastGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.034, 2.2, 8), galvSteelMat), 0, 4.45, 0, 0, 0, Math.PI * 0.5)
  attach(mastGroup, new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.68), darkIronMat), 0, 2.25, -0.36)
  attach(mastGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 18), superWhiteMat), 0, 2.4, -0.36)
  const radarBar = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.085, 0.14), superWhiteMat)
  attach(mastGroup, radarBar, 0, 2.58, -0.36)
  // Twin VHF whip antennas
  attach(mastGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.018, 2.8, 6), galvSteelMat), 1.45, 4.5, 0)
  attach(mastGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.018, 2.4, 6), galvSteelMat), -1.45, 4.3, 0)

  attach(mastGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.24, 12), windowGlowMat), 0, 5.05, 0)
  attach(mastGroup, new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.12, 12), darkIronMat), 0, 5.24, 0)
  const mastHalo = new THREE.Sprite(warmHaloMat)
  mastHalo.scale.set(1.5, 1.5, 1)
  attach(mastGroup, mastHalo, 0, 5.05, 0)
  const mastLight = attach(mastGroup, new THREE.PointLight(0xffcb80, 6.0, 32, 1.35), 0, 3.4, -0.9)

  // Fluttering crimson maritime ensign pennant
  const flagGeo = buildGrid(18, 6, (u, v) => [0, (v - 0.5) * 0.4 * (1 - u * 0.5), u * 1.35])
  const flagMesh = new THREE.Mesh(
    flagGeo,
    new THREE.MeshStandardMaterial({ color: 0x9c221b, roughness: 0.78, side: THREE.DoubleSide }),
  )
  attach(mastGroup, flagMesh, 0, 4.78, 0.08)

  const stayMat = new THREE.LineBasicMaterial({ color: 0x2e3742 })
  const mastTopY = 3.22 + roofY + 0.16 + 4.85
  const mastZ = 0.85 - 0.22
  const stayEndpoints = [
    [vec3(-0.12, mastTopY, mastZ), vec3(-2.1, 2.7, -5.6)],
    [vec3(0.12, mastTopY, mastZ), vec3(2.1, 2.7, -5.6)],
    [vec3(-1.7, mastTopY - 1.3, mastZ), vec3(-2.85, 2.25, 0.65)],
    [vec3(1.7, mastTopY - 1.3, mastZ), vec3(2.85, 2.25, 0.65)],
    [vec3(-0.12, mastTopY - 0.2, mastZ), vec3(-2.25, 5.0, 6.45)],
    [vec3(0.12, mastTopY - 0.2, mastZ), vec3(2.25, 5.0, 6.45)],
  ]
  const stays = stayEndpoints.map(([top, bot]) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9 * 3), 3))
    root.add(new THREE.Line(g, stayMat))
    return { g, top, bot }
  })

  // --- 5. BRIDGE HELM CONSOLE (INSIDE UPPER WHEELHOUSE) ---
  const helmConsole = new THREE.Group()
  attach(cabin, helmConsole, 0, 0, -0.72)

  attach(helmConsole, new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.9, 0.68), darkOakMat), 0, 0.45, 0)
  attach(helmConsole, new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.065, 0.78), mahoganyMat), 0, 0.92, 0.02)

  const wheelGroup = new THREE.Group()
  attach(helmConsole, wheelGroup, 0, 0.88, 0.5)
  attach(wheelGroup, new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.026, 18, 48), mahoganyMat))
  attach(wheelGroup, new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.012, 14, 48), brassMat))
  attach(wheelGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.094, 0.13, 32), brassMat), 0, 0, 0, Math.PI * 0.5, 0, 0)
  attach(wheelGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.2, 20), darkIronMat), 0, 0, -0.08, Math.PI * 0.5, 0, 0)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8
    attach(wheelGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.5, 12), mahoganyMat), Math.sin(a) * 0.24, Math.cos(a) * 0.24, 0, 0, 0, -a)
    attach(wheelGroup, new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 12), brassMat), Math.sin(a) * 0.47, Math.cos(a) * 0.47, 0)
  }

  const binnacle = new THREE.Group()
  attach(helmConsole, binnacle, 0, 0.95, -0.04)
  attach(binnacle, new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.175, 0.17, 36), brassMat), 0, 0.085, 0)
  attach(binnacle, new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.016, 14, 36), brassMat), 0, 0.175, 0, Math.PI * 0.5, 0, 0)
  const compTex = makeCompassDial()
  const compassDial = new THREE.Mesh(
    new THREE.CircleGeometry(0.132, 36),
    new THREE.MeshStandardMaterial({
      map: compTex,
      emissive: 0xffc874,
      emissiveMap: compTex,
      emissiveIntensity: 0.48,
      roughness: 0.2,
    }),
  )
  attach(binnacle, compassDial, 0, 0.182, 0.01, -Math.PI * 0.5 + 0.34, 0, 0)
  attach(binnacle, new THREE.Mesh(new THREE.SphereGeometry(0.138, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), domeGlassMat), 0, 0.175, 0)

  const clockTex = makeGaugeFace(true)
  const baroTex = makeGaugeFace(false)
  const gaugeStand = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.26, 0.12), mahoganyMat)
  attach(helmConsole, gaugeStand, -0.62, 1.08, -0.14, -0.14, 0.22, 0)
  for (const [gx, tex] of [
    [-0.135, clockTex],
    [0.135, baroTex],
  ]) {
    attach(gaugeStand, new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.018, 14, 32), brassMat), gx, 0.01, 0.068)
    attach(
      gaugeStand,
      new THREE.Mesh(
        new THREE.CircleGeometry(0.094, 32),
        new THREE.MeshStandardMaterial({ map: tex, emissive: 0xc89852, emissiveMap: tex, emissiveIntensity: 0.12, roughness: 0.22 }),
      ),
      gx,
      0.01,
      0.062,
    )
  }

  // Glowing green Furuno-style marine radar CRT display in matte charcoal housing with rubber glare hood!
  const radarBodyMat = new THREE.MeshStandardMaterial({ color: 0x15191f, roughness: 0.72, metalness: 0.25 })
  const radarCanvas = document.createElement('canvas')
  radarCanvas.width = 256
  radarCanvas.height = 256
  const radarCtx = radarCanvas.getContext('2d')
  const radarTex = new THREE.CanvasTexture(radarCanvas)
  radarTex.colorSpace = THREE.SRGBColorSpace
  const radarHousing = new THREE.Group()
  attach(helmConsole, radarHousing, -1.06, 1.07, 0.08, -0.18, 0.42, 0)
  attach(radarHousing, new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.24), radarBodyMat), 0, 0, 0)
  attach(
    radarHousing,
    new THREE.Mesh(
      new THREE.CircleGeometry(0.112, 28),
      new THREE.MeshBasicMaterial({ map: radarTex }),
    ),
    0,
    0.005,
    0.122,
  )
  // Recessed cylindrical rubber CRT viewing hood around the radar screen
  attach(radarHousing, new THREE.Mesh(new THREE.CylinderGeometry(0.122, 0.122, 0.055, 28, 1, true), radarBodyMat), 0, 0.005, 0.145, Math.PI * 0.5, 0, 0)
  attach(radarHousing, new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.011, 10, 28), radarBodyMat), 0, 0.005, 0.17)

  function paintRadar(state) {
    const c = 128
    radarCtx.fillStyle = '#04140b'
    radarCtx.fillRect(0, 0, 256, 256)
    radarCtx.strokeStyle = 'rgba(42,215,112,0.28)'
    radarCtx.lineWidth = 1.5
    for (const r of [34, 68, 102]) {
      radarCtx.beginPath()
      radarCtx.arc(c, c, r, 0, Math.PI * 2)
      radarCtx.stroke()
    }
    radarCtx.beginPath()
    radarCtx.moveTo(c - 110, c)
    radarCtx.lineTo(c + 110, c)
    radarCtx.moveTo(c, c - 110)
    radarCtx.lineTo(c, c + 110)
    radarCtx.stroke()

    const sweep = (state.t * 2.8) % (Math.PI * 2)
    for (let k = 0; k < 14; k++) {
      const a = sweep - k * 0.055
      radarCtx.strokeStyle = `rgba(56,255,140,${(1 - k / 14) * 0.42})`
      radarCtx.lineWidth = 3
      radarCtx.beginPath()
      radarCtx.moveTo(c, c)
      radarCtx.lineTo(c + Math.sin(a) * 108, c - Math.cos(a) * 108)
      radarCtx.stroke()
    }
    const dx = 42 - state.x
    const dz = -278 - state.z
    const rx = (dx * Math.cos(state.yaw) - dz * Math.sin(state.yaw)) * 0.28
    const ry = (dx * Math.sin(state.yaw) + dz * Math.cos(state.yaw)) * 0.28
    if (Math.hypot(rx, ry) < 104) {
      radarCtx.fillStyle = 'rgba(110,255,168,0.92)'
      radarCtx.beginPath()
      radarCtx.arc(c + rx, c + ry, 8, 0, Math.PI * 2)
      radarCtx.fill()
      radarCtx.fillStyle = 'rgba(72,235,135,0.45)'
      radarCtx.beginPath()
      radarCtx.arc(c + rx + 12, c + ry + 5, 14, 0, Math.PI * 2)
      radarCtx.fill()
    }
    radarTex.needsUpdate = true
  }

  const telegraph = new THREE.Group()
  attach(helmConsole, telegraph, 0.62, 0.95, 0.02, 0, -0.68, 0)
  attach(telegraph, new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.115, 0.16, 24), darkIronMat), 0, 0.08, 0)
  attach(telegraph, new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.015, 10, 24), brassMat), 0, 0.01, 0, Math.PI * 0.5, 0, 0)
  attach(telegraph, new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.09, 36), brassMat), 0, 0.25, 0, Math.PI * 0.5, 0, 0)
  const telDialTex = makeTelegraphDial()
  attach(
    telegraph,
    new THREE.Mesh(
      new THREE.CircleGeometry(0.135, 36),
      new THREE.MeshStandardMaterial({ map: telDialTex, emissive: 0xffc874, emissiveMap: telDialTex, emissiveIntensity: 0.3, roughness: 0.2 }),
    ),
    0,
    0.25,
    0.048,
  )
  const throttleStick = new THREE.Group()
  attach(telegraph, throttleStick, 0, 0.25, -0.055)
  attach(throttleStick, new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.25, 12), brassMat), 0, 0.12, 0)
  attach(throttleStick, new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 12), mahoganyMat), 0, 0.24, 0.03, Math.PI * 0.5, 0, 0)

  // --- 6. MASSIVE AFT WORKING DECK: STEEL TRAWL GALLOWS GANTRY, HYDRAULIC NET WINCH, CRATES & WORK FLOODLIGHTS ---
  const gantry = new THREE.Group()
  attach(root, gantry, 0, 1.2, 6.45)
  for (const side of [-1, 1]) {
    attach(gantry, new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 3.85, 12), superSteelMat), side * 2.15, 1.92, 0, 0, 0, side * 0.14)
    attach(gantry, new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 2.35, 8), superSteelMat), side * 2.18, 1.1, -0.72, 0.56, 0, 0)
  }
  attach(gantry, new THREE.Mesh(new THREE.BoxGeometry(4.05, 0.22, 0.26), superSteelMat), 0, 3.8, 0)
  attach(gantry, new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.45, 0.32), darkIronMat), 0, 3.45, 0)

  // Heavy aft twin trawl net winch drum mounted behind deckhouse!
  const netWinch = new THREE.Group()
  attach(root, netWinch, 0, 1.22, 4.15)
  attach(netWinch, new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 2.15, 18), darkIronMat), 0, 0.72, 0, 0, 0, Math.PI * 0.5)
  attach(netWinch, new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 1.75, 18), new THREE.MeshStandardMaterial({ color: 0x243b2f, roughness: 0.9 })), 0, 0.72, 0, 0, 0, Math.PI * 0.5)
  for (const s of [-1, 1]) {
    attach(netWinch, new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.25, 1.15), superSteelMat), s * 1.18, 0.62, 0)
  }

  // Twin hooded aft deck floodlights bathing the wet teak working deck & net drum in warm industrial tungsten glow!
  const sternLampL = attach(gantry, new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.22), darkIronMat), -0.95, 3.74, 0.18)
  attach(sternLampL, new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.14), windowGlowMat), 0, 0, 0.115)
  const sternLampR = attach(gantry, new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.22), darkIronMat), 0.95, 3.74, 0.18)
  attach(sternLampR, new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.14), windowGlowMat), 0, 0, 0.115)
  const sternLight = attach(gantry, new THREE.PointLight(0xffb45c, 18.0, 26, 1.2), 0, 3.45, -1.25)

  // Port & Starboard orange-and-white SOLAS lifebuoys mounted cleanly on deckhouse flanks
  for (const s of [-1, 1]) {
    const lifebuoy = new THREE.Group()
    lifebuoy.add(new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.1, 14, 28), new THREE.MeshStandardMaterial({ color: 0xc23022, roughness: 0.55 })))
    for (let i = 0; i < 4; i++) {
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.36, 0.104, 10, 8, 0.34),
        new THREE.MeshStandardMaterial({ color: 0xe0dad0, roughness: 0.55 }),
      )
      band.rotation.z = (i / 4) * Math.PI * 2 + Math.PI * 0.25
      lifebuoy.add(band)
    }
    attach(root, lifebuoy, s * (dhW * 0.5 + 0.1), 2.55, 2.35, 0, Math.PI * 0.5, 0)
  }

  // Stacked weathered pine fish boxes & coiled thick deck hawsers
  const pineCrateMat = new THREE.MeshStandardMaterial({ map: textures.timber, normalMap: textures.timberNorm, color: 0xaa8860, roughness: 0.6 })
  for (const [cx, cy, cz, ry] of [
    [-1.75, 1.4, 4.9, 0.14],
    [-1.72, 1.78, 4.86, -0.06],
    [1.76, 1.4, 5.1, -0.22],
    [1.72, 1.78, 5.14, 0.08],
  ]) {
    attach(root, new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.38, 0.68), pineCrateMat), cx, cy, cz, 0, ry, 0)
  }
  for (const [rx, rz] of [
    [-0.95, -6.1],
    [1.45, 6.25],
  ]) {
    for (let k = 0; k < 3; k++) {
      attach(root, new THREE.Mesh(new THREE.TorusGeometry(0.32 - k * 0.05, 0.045, 10, 20), ropeMat), rx, (rz < 0 ? 2.36 : 1.28) + k * 0.055, rz, Math.PI * 0.5, 0, 0)
    }
  }

  const deckLampWorld = vec3()
  const cabinGlowWorld = vec3()

  function update(state, frameDt = 1 / 60) {
    root.position.set(state.x, state.y - 0.42, state.z)
    root.rotation.order = 'YXZ'
    root.rotation.set(state.pitch, state.yaw, state.roll)
    root.updateMatrixWorld(true)

    // Real damped pendulum dynamics for hanging work-hull rubber tire fenders (gravity restores vertical in world space!)
    const fDt = Math.min(0.04, Math.max(0.001, frameDt))
    for (const f of swingingFenders) {
      const targetAx = -state.pitch * 0.85
      const targetAz = -state.roll * 0.85
      f.vax += ((targetAx - f.ax) * (9.81 / f.len) - f.vax * 3.2) * fDt
      f.ax += f.vax * fDt
      f.vaz += ((targetAz - f.az) * (9.81 / f.len) - f.vaz * 3.4) * fDt
      f.az += f.vaz * fDt
      // Prevent fender from swinging inside steel hull plating (authentic physical knock limit against topsides!)
      if (f.side > 0 && f.az < -0.04) {
        f.az = -0.04
        f.vaz = Math.max(0, -f.vaz * 0.25)
      } else if (f.side < 0 && f.az > 0.04) {
        f.az = 0.04
        f.vaz = Math.min(0, -f.vaz * 0.25)
      }
      f.pivot.rotation.set(f.ax, 0, f.az)
    }

    wheelGroup.rotation.z = -state.rudder * 1.9
    compassDial.rotation.z = state.yaw
    throttleStick.rotation.z = state.throttle * 0.82 - 0.32
    radarBar.rotation.y = state.t * 2.8

    const wiperSwing = (-0.28 + Math.sin(state.t * 3.0) * 0.46) * (1 - 0.65 * state.dawn)
    for (const w of wipers) w.rotation.z = wiperSwing

    const windAmp = (0.032 + 0.025 * Math.sin(state.t * 4.2)) * (1 - 0.88 * state.dawn)
    const tPos = tarpGeo.attributes.position
    for (let i = 0; i < tPos.count; i++) {
      const x = tPos.getX(i)
      const z = tPos.getZ(i)
      const interior = Math.max(0, 1 - Math.max(Math.abs(x) / 1.32, Math.abs(z) / 1.54))
      const wave = Math.sin(z * 3.8 - state.t * 13.5 + x * 1.8) * 0.65 + Math.sin(x * 5.6 + state.t * 17.0) * 0.35
      tPos.setY(i, tarpBaseY[i] + interior * windAmp * wave)
    }
    tPos.needsUpdate = true
    tarpGeo.computeVertexNormals()

    // Apparent wind shifts crimson ensign leeward (+X gale + sternward speed) with authentic flutter!
    const leeAngle = (0.34 + 0.08 * Math.sin(state.t * 2.1)) * (1 - 0.78 * state.dawn)
    const fPos = flagGeo.attributes.position
    for (let i = 0; i < fPos.count; i++) {
      const u = fPos.getZ(i) / 1.35
      const flutter = Math.sin(u * 5.8 - state.t * 15.5) * 0.16 * u * (1 - 0.75 * state.dawn)
      fPos.setX(i, u * 1.35 * Math.sin(leeAngle) + flutter)
    }
    fPos.needsUpdate = true
    flagGeo.computeVertexNormals()

    // Dynamic wet deck-wash sheen (glints wettest right after heavy bow slams, drains smoothly & dries at dawn!)
    const stormWet = 1 - state.dawn * 0.72
    const deckWash = Math.min(1, stormWet * (0.68 + 0.45 * state.wet))
    hullPortMat.clearcoat = 0.85 * stormWet
    hullStbdMat.clearcoat = 0.85 * stormWet
    deckMat.clearcoat = 0.96 * deckWash
    deckMat.clearcoatRoughness = 0.06 + (1 - deckWash) * 0.22
    deckMat.roughness = 0.16 + (1 - deckWash) * 0.26
    superWhiteMat.clearcoat = 0.65 * stormWet
    superSteelMat.clearcoat = 0.72 * stormWet

    paintRadar(state)

    const sway = (0.03 + Math.abs(state.vr) * 0.08) * (1 - 0.75 * state.dawn)
    for (let s = 0; s < stays.length; s++) {
      const { g, top, bot } = stays[s]
      const arr = g.attributes.position.array
      for (let k = 0; k < 9; k++) {
        const u = k / 8
        const bowAmt = Math.sin(u * Math.PI) * sway * Math.sin(state.t * (5.2 + s * 0.7) + s)
        arr[k * 3] = THREE.MathUtils.lerp(top.x, bot.x, u) + bowAmt
        arr[k * 3 + 1] = THREE.MathUtils.lerp(top.y, bot.y, u) - Math.sin(u * Math.PI) * 0.05
        arr[k * 3 + 2] = THREE.MathUtils.lerp(top.z, bot.z, u) + bowAmt * 0.5
      }
      g.attributes.position.needsUpdate = true
    }

    const dl = state.daylight ?? 0
    const tw = state.twilight ?? 0
    const nightVis = Math.max(0, 1 - dl * 1.05 - tw * 0.35)
    const spotOn = state.searchlightOn ? 1 : 0
    interiorLight.intensity = 4.6 * (0.2 + 0.8 * nightVis)
    mastLight.intensity = 4.5 * nightVis
    sternLight.intensity = 12.0 * nightVis
    foreSpot.intensity = 22.0 * spotOn * nightVis
    searchConeUniforms.uOpacity.value = 0.11 * spotOn * nightVis
    searchConeUniforms.uTime.value = state.t
    portHaloMat.opacity = 0.55 * nightVis
    stbdHaloMat.opacity = 0.55 * nightVis
    warmHaloMat.opacity = 0.52 * nightVis

    sternLight.getWorldPosition(deckLampWorld)
    interiorLight.getWorldPosition(cabinGlowWorld)
    return { deckLamp: deckLampWorld, cabinGlow: cabinGlowWorld }
  }

  return { root, update }
}
