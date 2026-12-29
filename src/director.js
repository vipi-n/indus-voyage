import * as THREE from 'three'
import { vec3 } from './common.js'
import { BEACON_POS, SEA_STACKS, sampleSeaHeight } from './navigation.js'

// Safety envelopes for basalt headlands & sea stacks so orbit camera never clips inside rocks
const COASTAL_ROCK_VOLUMES = [
  [BEACON_POS[0] + 4.5, BEACON_POS[2] + 1.5, 46.0, 50.0, 18.0],
  [86.0, -256.0, 52.0, 62.0, 25.0],
  [132.0, -288.0, 64.0, 76.0, 29.0],
  [-98.0, -314.0, 76.0, 56.0, 22.0],
  [-158.0, -280.0, 66.0, 62.0, 28.0],
  [-76.0, -492.0, 80.0, 54.0, 27.0],
  [-16.0, -498.0, 74.0, 52.0, 25.0],
  [56.0, -494.0, 72.0, 54.0, 26.0],
  [98.0, -394.0, 56.0, 64.0, 25.0],
  ...SEA_STACKS.map(([sx, sz, rx, rz, h]) => [sx, sz, rx * 1.24, rz * 1.24, h + 3.0]),
]

const MIN_PITCH = 0.055
const MAX_PITCH = 1.42
const MIN_DIST = 11.5
const MAX_DIST = 135.0

// Spherical camera orbit relative to MV Indus's heading:
// yawOffset = 0 -> behind stern looking forward; PI -> directly in front of bow; ±PI/2 -> port/starboard broadside!
const orbit = {
  targetYaw: -0.18,
  targetPitch: 0.27,
  targetDist: 30.5,
  yaw: -0.18,
  pitch: 0.27,
  dist: 30.5,
}

const desiredPos = vec3()
const desiredTarget = vec3()
const smoothPos = vec3()
const smoothTarget = vec3()
const tmpUp = vec3(0, 1, 0)
let hasSmooth = false

function clamp(x, lo, hi) {
  return Math.max(lo, Math.min(hi, x))
}

function keepClearOfRocks(pos) {
  for (let i = 0; i < COASTAL_ROCK_VOLUMES.length; i++) {
    const [cx, cz, rx, rz, maxH] = COASTAL_ROCK_VOLUMES[i]
    const dx = (pos.x - cx) / rx
    const dz = (pos.z - cz) / rz
    const d = Math.hypot(dx, dz)
    if (d < 1.0 && pos.y < maxH) {
      if (d > 0.001) {
        pos.x = cx + (dx / d) * rx * 1.04
        pos.z = cz + (dz / d) * rz * 1.04
      } else {
        pos.y = maxH + 2.5
      }
    }
  }
}

export function orbitDelta(dYaw, dPitch) {
  orbit.targetYaw += dYaw
  orbit.targetPitch = clamp(orbit.targetPitch + dPitch, MIN_PITCH, MAX_PITCH)
}

export function zoomDelta(factor) {
  orbit.targetDist = clamp(orbit.targetDist * factor, MIN_DIST, MAX_DIST)
}

export function setOrbit(yaw, pitch, dist) {
  if (typeof yaw === 'number') {
    orbit.targetYaw = yaw
    orbit.yaw = yaw
  }
  if (typeof pitch === 'number') {
    orbit.targetPitch = clamp(pitch, MIN_PITCH, MAX_PITCH)
    orbit.pitch = orbit.targetPitch
  }
  if (typeof dist === 'number') {
    orbit.targetDist = clamp(dist, MIN_DIST, MAX_DIST)
    orbit.dist = orbit.targetDist
  }
  hasSmooth = false
}

export function resetOrbitView(shipYaw = 0) {
  orbit.targetYaw = shipYaw - 0.18
  orbit.targetPitch = 0.27
  orbit.targetDist = 30.5
}

export function getOrbitState() {
  return {
    yaw: orbit.yaw,
    pitch: orbit.pitch,
    dist: orbit.dist,
    targetYaw: orbit.targetYaw,
    targetPitch: orbit.targetPitch,
    targetDist: orbit.targetDist,
  }
}

export function resetCameraSmoothing() {
  hasSmooth = false
}

export function getAudioPerspective() {
  if (orbit.dist > 54 || orbit.pitch > 0.85) return 'heli'
  const normYaw = Math.abs((((orbit.yaw + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) - Math.PI)
  if (normYaw > 2.1 && orbit.dist < 32) return 'bowcam'
  return 'chase'
}

export function frameCamera(cam, hull, state, liveSmooth = true, frameDt = 1 / 60) {
  const dtClamped = Math.min(0.05, Math.max(0.001, frameDt))
  const orbEase = 1 - Math.exp(-11.0 * dtClamped)
  orbit.yaw += (orbit.targetYaw - orbit.yaw) * orbEase
  orbit.pitch += (orbit.targetPitch - orbit.pitch) * orbEase
  orbit.dist += (orbit.targetDist - orbit.dist) * orbEase

  if (Math.abs(cam.near - 0.45) > 0.01) cam.near = 0.45

  // Pure world-space camera azimuth: steering A/D turns ONLY the boat, NEVER rotates the whole world!
  const worldYaw = orbit.yaw
  const cosP = Math.cos(orbit.pitch)
  const sinP = Math.sin(orbit.pitch)
  const sinY = Math.sin(worldYaw)
  const cosY = Math.cos(worldYaw)

  const baseY = state.y * 0.55 + 2.2
  // Smooth gentle framing on MV Indus with subtle motion lead along her current heading
  const overheadFade = 1 - clamp((orbit.pitch - 0.55) / 0.55, 0, 1)
  const leadAhead = overheadFade * Math.min(4.5, Math.max(0, state.speed) * 0.42)
  const shipFwdX = -Math.sin(state.yaw)
  const shipFwdZ = -Math.cos(state.yaw)

  desiredTarget.set(
    state.x + shipFwdX * leadAhead,
    state.y * 0.68 + 2.4,
    state.z + shipFwdZ * leadAhead,
  )

  desiredPos.set(
    state.x + sinY * cosP * orbit.dist,
    baseY + sinP * orbit.dist,
    state.z + cosY * cosP * orbit.dist,
  )

  keepClearOfRocks(desiredPos)
  const waterY = sampleSeaHeight(desiredPos.x, desiredPos.z, state.waveTime ?? state.t, 0, state.seaRoughness ?? 0.65)
  const minClear = 1.65 + clamp((orbit.dist - 12) * 0.03, 0, 2.5)
  if (desiredPos.y < waterY + minClear) desiredPos.y = waterY + minClear

  if (state.cameraShake > 0.01) {
    const sh = state.cameraShake * 0.45
    desiredPos.x += Math.sin(state.t * 47.0) * sh
    desiredPos.y += Math.cos(state.t * 53.0) * sh * 0.7
  }

  cam.fov = 43 + clamp((orbit.dist - 30) * 0.08, -2, 6)
  cam.up.copy(tmpUp)

  if (liveSmooth && hasSmooth) {
    const alphaPos = 1 - Math.exp(-12.5 * dtClamped)
    const alphaTgt = 1 - Math.exp(-14.0 * dtClamped)
    smoothPos.lerp(desiredPos, alphaPos)
    keepClearOfRocks(smoothPos)
    const sw = sampleSeaHeight(smoothPos.x, smoothPos.z, state.waveTime ?? state.t, 0, state.seaRoughness ?? 0.65)
    if (smoothPos.y < sw + 1.45) smoothPos.y = sw + 1.45
    smoothTarget.lerp(desiredTarget, alphaTgt)
    cam.position.copy(smoothPos)
    cam.lookAt(smoothTarget)
  } else {
    smoothPos.copy(desiredPos)
    smoothTarget.copy(desiredTarget)
    hasSmooth = true
    cam.position.copy(desiredPos)
    cam.lookAt(desiredTarget)
  }
  cam.updateProjectionMatrix()
}
