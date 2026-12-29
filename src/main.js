import * as THREE from 'three'
import { loadAssets, textures } from './common.js'
import { createVoyage, stepVoyage } from './navigation.js'
import { createAtmosphere } from './sky.js'
import { createOcean } from './sea/water.js'
import { createTrawler } from './trawler.js'
import { createCoast } from './coast.js'
import { createMooredFleet } from './fleet.js'
import { createSquall } from './squall.js'
import {
  frameCamera,
  getAudioPerspective,
  getOrbitState,
  orbitDelta,
  resetCameraSmoothing,
  resetOrbitView,
  setOrbit,
  zoomDelta,
} from './director.js'
import { createAudioSystem } from './audio.js'
import { createPostFX } from './postfx.js'
import { createGameUI } from './game-ui.js'

const qs = new URLSearchParams(location.search)
const showHud = qs.get('hud') !== '0'

const renderer = new THREE.WebGLRenderer({
  antialias: false, // 4x MSAA runs natively inside HDR PostFX buffer
  powerPreference: 'high-performance',
})
renderer.domElement.id = 'webgl'
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.prepend(renderer.domElement)

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(43, innerWidth / innerHeight, 0.45, 1600)
const postfx = createPostFX(renderer)

function onResize() {
  const pr = Math.min(devicePixelRatio, 2)
  renderer.setPixelRatio(pr)
  renderer.setSize(innerWidth, innerHeight)
  postfx.setSize(innerWidth * pr, innerHeight * pr)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
onResize()
window.addEventListener('resize', onResize)

if (!showHud) {
  const hudEl = document.getElementById('hud')
  if (hudEl) hudEl.style.display = 'none'
}

await loadAssets()

const envCanvas = document.createElement('canvas')
envCanvas.width = 1024
envCanvas.height = 512
envCanvas.getContext('2d').drawImage(textures.clouds.image, 0, 0, 1024, 512)
scene.environment = new THREE.CanvasTexture(envCanvas)
scene.environment.mapping = THREE.EquirectangularReflectionMapping
scene.environment.colorSpace = THREE.SRGBColorSpace

const sky = createAtmosphere(scene, renderer)
const coast = createCoast(scene)
const fleet = createMooredFleet(scene, coast.quayPilings)
const ocean = createOcean(renderer, scene, sky.uniforms)
const trawler = createTrawler(scene)
const squall = createSquall(scene, trawler.root, sky.uniforms, ocean)

let state = createVoyage({ waterFlow: 1.0, seaRoughness: 0.65, sunHour: 15.2 })
let prevState = { ...state }
const renderState = { ...state }
const heldKeys = new Set()

const cinemaFadeEl = document.getElementById('cinemaFade')
let fadeAlpha = 0
function triggerCinemaDip(peak = 0.42) {
  fadeAlpha = Math.max(fadeAlpha, peak)
}

const audio = createAudioSystem(
  () => state,
  () => getAudioPerspective(),
)

audio.unlock()
for (const ev of ['focus', 'pageshow', 'visibilitychange', 'pointerdown', 'click', 'touchstart', 'wheel']) {
  window.addEventListener(ev, () => audio.unlock(), { passive: true })
}

function restartVoyage() {
  state = createVoyage({
    waterFlow: state.waterFlow,
    seaRoughness: state.seaRoughness,
    sunHour: state.sunHour,
    autoCruise: state.autoCruise,
  })
  prevState = { ...state }
  resetOrbitView(state.yaw)
  resetCameraSmoothing()
  triggerCinemaDip(0.5)
}

function toggleAutoCruise() {
  state.autoCruise = !state.autoCruise
  if (state.autoCruise && Math.abs(state.throttle) < 0.15) {
    state.throttle = 0.62
  }
}

const ui = createGameUI({
  onSunHour: (h) => {
    state.sunHour = h
  },
  onWaterFlow: (val) => {
    state.waterFlow = val
  },
  onSeaRoughness: (val) => {
    state.seaRoughness = val
  },
  onToggleAuto: () => {
    audio.unlock()
    toggleAutoCruise()
  },
  onRestart: () => {
    audio.unlock()
    restartVoyage()
  },
})

// --- SILKY-SMOOTH 360° MOUSE & MACBOOK TRACKPAD CAMERA ORBIT + ELEVATION + ZOOM ---
const canvasEl = renderer.domElement
const activePointers = new Map()
let isDragging = false
let lastX = 0
let lastY = 0
let lastPinchDist = 0

canvasEl.addEventListener('pointerdown', (e) => {
  audio.unlock()
  if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'BUTTON')) {
    document.activeElement.blur()
  }
  canvasEl.setPointerCapture(e.pointerId)
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (activePointers.size === 1) {
    isDragging = true
    lastX = e.clientX
    lastY = e.clientY
    canvasEl.classList.add('dragging')
  } else if (activePointers.size === 2) {
    isDragging = false
    const pts = Array.from(activePointers.values())
    lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
  }
})

canvasEl.addEventListener('pointermove', (e) => {
  if (!activePointers.has(e.pointerId)) return
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (activePointers.size === 2) {
    const pts = Array.from(activePointers.values())
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
    if (lastPinchDist > 4 && dist > 4) {
      zoomDelta(lastPinchDist / dist)
    }
    lastPinchDist = dist
    return
  }
  if (!isDragging) return
  const dx = e.clientX - lastX
  const dy = e.clientY - lastY
  lastX = e.clientX
  lastY = e.clientY
  orbitDelta(-dx * 0.0068, dy * 0.0052)
})

function releasePointer(e) {
  activePointers.delete(e.pointerId)
  if (activePointers.size < 2) lastPinchDist = 0
  if (activePointers.size === 0) {
    isDragging = false
    canvasEl.classList.remove('dragging')
  } else if (activePointers.size === 1) {
    const pt = activePointers.values().next().value
    lastX = pt.x
    lastY = pt.y
    isDragging = true
  }
}
canvasEl.addEventListener('pointerup', releasePointer)
canvasEl.addEventListener('pointercancel', releasePointer)

// Double-click anywhere on water smoothly centers camera back behind MV Indus's current heading
canvasEl.addEventListener('dblclick', () => {
  resetOrbitView(state.yaw)
})

// Right-click menu disabled on canvas so right-drag also orbits effortlessly!
canvasEl.addEventListener('contextmenu', (e) => e.preventDefault())

// Mouse scroll wheel + MacBook trackpad pinch-zoom & 2-finger swipe orbit!
canvasEl.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    audio.unlock()
    if (e.ctrlKey) {
      // MacBook trackpad pinch-to-zoom (smooth exponential zoom!)
      zoomDelta(Math.exp(e.deltaY * 0.011))
      return
    }
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.35) {
      // Trackpad horizontal 2-finger swipe -> smooth 360° horizontal orbit around MV Indus!
      orbitDelta(-e.deltaX * 0.0045, 0)
    } else {
      // Mouse scroll wheel or vertical trackpad scroll -> smooth zoom in/out!
      zoomDelta(Math.exp(e.deltaY * 0.0014))
    }
  },
  { passive: false },
)

const DRIVE_AND_ACTION_KEYS = new Set([
  'KeyW',
  'KeyS',
  'KeyA',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'KeyF',
  'KeyH',
  'KeyP',
  'KeyR',
])

// Capture-phase keydown guarantees Arrow keys & W/S/A/D ALWAYS drive MV Indus even right after dragging a slider!
window.addEventListener(
  'keydown',
  (e) => {
    if (DRIVE_AND_ACTION_KEYS.has(e.code)) {
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault()
      if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'BUTTON')) {
        document.activeElement.blur()
      }
    }
    audio.unlock()
    heldKeys.add(e.code)
    if (e.repeat) return

    if (e.code === 'Space') {
      audio.triggerShipHorn()
    } else if (e.code === 'KeyF') {
      state.searchlightOn = !state.searchlightOn
    } else if (e.code === 'KeyH') {
      const hudEl = document.getElementById('hud')
      if (hudEl) hudEl.classList.toggle('hidden')
    } else if (e.code === 'KeyP') {
      toggleAutoCruise()
    } else if (e.code === 'BracketLeft' || e.code === 'Minus') {
      state.waterFlow = Math.max(0, Math.round((state.waterFlow - 0.25) * 20) / 20)
    } else if (e.code === 'BracketRight' || e.code === 'Equal') {
      state.waterFlow = Math.min(2.5, Math.round((state.waterFlow + 0.25) * 20) / 20)
    } else if (e.code === 'KeyR') {
      restartVoyage()
    }
  },
  true,
)
window.addEventListener('keyup', (e) => heldKeys.delete(e.code))
window.addEventListener('blur', () => heldKeys.clear())

const FIXED_DT = 1 / 60

function drainGameEvents() {
  while (state.events.length > 0) {
    const ev = state.events.shift()
    if (ev.type === 'rockHit') {
      audio.triggerRockHit((ev.damage || 6) / 12)
    }
  }
}

function stepLive() {
  Object.assign(prevState, state)
  const key = (a, b) => Number(heldKeys.has(a) || heldKeys.has(b))
  const gas = key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown')
  const steer = key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft')
  stepVoyage(state, FIXED_DT, gas, steer)
  drainGameEvents()
}

function interpolatePose(alpha) {
  const a = Math.max(0, Math.min(1, alpha))
  const lerp = (p, c) => p + (c - p) * a
  let dYaw = state.yaw - prevState.yaw
  while (dYaw > Math.PI) dYaw -= Math.PI * 2
  while (dYaw < -Math.PI) dYaw += Math.PI * 2

  renderState.x = lerp(prevState.x, state.x)
  renderState.y = lerp(prevState.y, state.y)
  renderState.z = lerp(prevState.z, state.z)
  renderState.t = lerp(prevState.t, state.t)
  renderState.waveTime = lerp(prevState.waveTime, state.waveTime)
  renderState.waterFlow = state.waterFlow
  renderState.seaRoughness = state.seaRoughness
  renderState.sunHour = state.sunHour
  renderState.daylight = lerp(prevState.daylight, state.daylight)
  renderState.twilight = lerp(prevState.twilight, state.twilight)
  renderState.dawn = 0
  renderState.searchlightOn = state.searchlightOn
  renderState.yaw = prevState.yaw + dYaw * a
  renderState.pitch = lerp(prevState.pitch, state.pitch)
  renderState.roll = lerp(prevState.roll, state.roll)
  renderState.speed = lerp(prevState.speed, state.speed)
  renderState.throttle = lerp(prevState.throttle, state.throttle)
  renderState.rudder = lerp(prevState.rudder, state.rudder)
  renderState.vy = lerp(prevState.vy, state.vy)
  renderState.vp = lerp(prevState.vp, state.vp)
  renderState.vr = lerp(prevState.vr, state.vr)
  renderState.impact = lerp(prevState.impact, state.impact)
  renderState.wet = lerp(prevState.wet, state.wet)
  renderState.bowSubmerge = lerp(prevState.bowSubmerge, state.bowSubmerge)
  renderState.currentVx = state.currentVx
  renderState.currentVz = state.currentVz
  renderState.cameraShake = state.cameraShake
  return renderState
}

function renderFrame(s = state, frameDt = FIXED_DT) {
  scene.environmentIntensity = 0.22 + (s.daylight ?? 0) * 0.78 + (s.twilight ?? 0) * 0.35
  sky.update(s)
  coast.update(s, sky.uniforms.beamDir.value)
  fleet.update(s)
  const lights = trawler.update(s, frameDt)
  ocean.update(s, lights, trawler.root)
  squall(s, renderer.domElement.height)
  frameCamera(camera, trawler.root, s, true, frameDt)
  ocean.renderReflection(camera, s, sky.dome)
  postfx.render(scene, camera, s, sky.uniforms.flash.value, true)

  if (cinemaFadeEl) {
    if (fadeAlpha > 0.004) {
      fadeAlpha *= Math.exp(-7.2 * Math.min(0.05, frameDt))
      cinemaFadeEl.style.opacity = fadeAlpha.toFixed(3)
    } else if (fadeAlpha !== 0) {
      fadeAlpha = 0
      cinemaFadeEl.style.opacity = '0'
    }
  }
}

renderFrame(state, FIXED_DT)

window.indusGame = {
  get state() {
    return { ...state, orbit: getOrbitState() }
  },
  setWaterFlow: (v) => {
    state.waterFlow = v
  },
  setSeaRoughness: (v) => {
    state.seaRoughness = v
  },
  setSunHour: (h) => {
    state.sunHour = h
  },
  setOrbit: (yaw, pitch, dist) => setOrbit(yaw, pitch, dist),
  validation: ocean.validation,
}

let prevNow = performance.now()
let accumulator = 0

function animate(now) {
  const rawDt = Math.max(0, Math.min(0.1, (now - prevNow) / 1000))
  accumulator += rawDt
  while (accumulator >= FIXED_DT) {
    stepLive()
    accumulator -= FIXED_DT
  }
  const interp = interpolatePose(accumulator / FIXED_DT)
  renderFrame(interp, rawDt || FIXED_DT)
  if (showHud) ui.update(state)
  prevNow = now
  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)
