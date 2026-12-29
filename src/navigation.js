// MV INDUS — Real Open-Sea Hydrodynamic Captaincy Engine
// Features:
// - True 9-station Archimedes buoyancy + Newton F=ma / tau=I*alpha hydrodynamics
// - Boundless open ocean sailing (no invisible walls!) with solid coastal headlands, harbour piers & outer sea stacks
// - Crisp forward & reverse propulsion (W/↑ Ahead, S/↓ Brake & Full Reverse Astern, A/D or ←/→ Rudder)
// - Continuous live Water Flow (0.0x .. 2.5x) via integrated waveTime (zero wave teleport) + real tidal current drift
// - Continuous live Wave / Sea State (0% .. 130%) & continuous 24-hour Solar Cycle (sunHour 0 .. 24)

export const GRAVITY = 9.81
export const SEAWATER_DENSITY = 1025

export const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x))

export function smoothstep(a, b, x) {
  const u = clamp((x - a) / (b - a))
  return u * u * (3 - 2 * u)
}

export const BEACON_POS = [42, 36.5, -278]

// Natural basalt sea stacks & outer volcanic skerry islets spaced naturally across the wide bay (cx, cz, rx, rz, peakH, seed)
export const SEA_STACKS = [
  [-58, -68, 16, 17, 13.5, 201],
  [66, -88, 19, 18, 16.0, 213],
  [-92, -196, 22, 24, 18.5, 241],
  [98, -172, 20, 22, 15.8, 257],
  [-175, -120, 26, 24, 21.0, 271],
  [185, -140, 28, 25, 22.5, 289],
]

// Just 2 understated, realistic weathered steel maritime buoys marking the natural harbour entrance
export const CHANNEL_BUOYS = [
  { x: -24, z: -316, color: 0xc93b30, kind: 'port' },
  { x: 18, z: -318, color: 0x2ca85c, kind: 'starboard' },
]

// World coastal shoals (headlands + sea stacks) for authentic hull & camera collision
export const SHOALS = [
  [46.5, -276.5, 34, 38, 15],
  [86, -256, 40, 48, 22],
  [132, -288, 52, 62, 26],
  [-98, -314, 62, 46, 18],
  [-158, -280, 54, 52, 25],
  [-76, -492, 66, 44, 24],
  [-16, -498, 60, 42, 22],
  [56, -494, 58, 44, 24],
  [98, -394, 46, 54, 22],
  ...SEA_STACKS.map(([x, z, rx, rz, h]) => [x, z, rx * 0.92, rz * 0.92, h]),
]

export const LIGHTNING_SCHEDULE = [0.0, 6.4, 14.1, 21.3, 29.4, 35.8, 43.2, 49.6, 56.5, 62.4]
const LIGHTNING_BEARINGS = [-0.14, 0.24, -0.06, -0.82, 0.42, 0.96, -0.38, -0.16, 1.35, -0.45]

export function stormWeather(t, seaRoughness = 0.65) {
  const cycle = ((t % 68) + 68) % 68
  let idx = 0
  for (let i = LIGHTNING_SCHEDULE.length - 1; i >= 0; i--) {
    if (LIGHTNING_SCHEDULE[i] <= cycle) {
      idx = i
      break
    }
  }
  const age = cycle - LIGHTNING_SCHEDULE[idx]
  // Lightning only triggers in genuine heavy storms (waves > 68%)
  const stormGate = smoothstep(0.62, 1.05, seaRoughness)
  const flash =
    stormGate *
    (Math.exp(-age * 5.6) +
      0.72 * Math.exp(-Math.abs(age - 0.19) * 32) +
      0.32 * Math.exp(-Math.abs(age - 0.38) * 44))
  return {
    index: idx,
    age,
    flash,
    bearing: LIGHTNING_BEARINGS[idx],
  }
}

// Compute continuous solar astronomy & smooth lighting factors for any 24-hour value (0..24)
export function evalSolarCycle(sunHour) {
  const h = ((sunHour % 24) + 24) % 24
  // 06:00 sunrise (0 rad), 12:00 zenith (pi/2), 18:00 sunset (pi), 00:00 nadir (3pi/2)
  const ang = ((h - 6.0) / 24.0) * Math.PI * 2
  const sinEl = Math.sin(ang)
  const cosAz = Math.cos(ang)

  // Sun sweeps smoothly East (+X) -> high South/North sky -> West (-X)
  const sx = cosAz * 0.88
  const sy = sinEl * 0.78
  const sz = -0.42 - Math.abs(sinEl) * 0.22
  const len = Math.hypot(sx, sy, sz) || 1

  const dayAmt = smoothstep(-0.10, 0.30, sinEl)
  const sunUp = smoothstep(-0.04, 0.14, sinEl)
  const twilightAmt = Math.exp(-Math.pow((sinEl - 0.015) / 0.17, 2))
  // Slightly deeper crimson-amber warmth during sunset (h > 12) vs rose-peach at sunrise (h < 12)
  const isSunset = smoothstep(11.0, 15.0, h)
  const nightAmt = 1.0 - dayAmt

  return {
    hour: h,
    sinEl,
    sunDir: [sx / len, sy / len, sz / len],
    dayAmt,
    sunUp,
    twilightAmt,
    isSunset,
    nightAmt,
  }
}

// Nine directional deep-water North Atlantic ocean swell harmonics obeying exact dispersion omega = sqrt(g * k).
export const SWELL_COMPONENTS = [
  [0.24, 58, 2.28, 0.72],
  [-0.42, 39, 1.15, 1.42],
  [0.58, 82, 1.02, -0.58],
  [-0.16, 28, 0.62, 1.12],
  [0.98, 21, 0.34, -0.44],
  [-1.12, 18, 0.25, 2.9],
  [0.14, 14.5, 0.20, 2.18],
  [0.78, 11.2, 0.14, 1.45],
  [-0.56, 9.6, 0.11, 4.02],
].map(([dir, wavelength, amp, phase]) => {
  const k = (Math.PI * 2) / wavelength
  return [Math.sin(dir) * k, Math.cos(dir) * k, Math.sqrt(k * GRAVITY), amp, phase]
})

// Sheltered harbour cove mask (strictly inside the little cove [-50..40, -430..-310], ZERO dampening out in open sea!)
function harbourShelterAt(x, z) {
  const inX = 1 - smoothstep(26, 68, Math.abs(x + 8))
  const inZ = smoothstep(-305, -352, z) * (1 - smoothstep(-435, -470, z))
  return inX * inZ
}

// World tidal ocean current vector (m/s) across the boundless sea
export function sampleWaterCurrent(x, z, waterFlow = 1.0) {
  const shelter = 1 - 0.85 * harbourShelterAt(x, z)
  const scale = waterFlow * shelter
  if (scale <= 0.001) return { vx: 0, vz: 0 }
  const eddy = Math.sin(z * 0.012 + x * 0.007)
  const vx = (1.15 + 0.55 * eddy) * scale
  const vz = (-0.52 + 0.34 * Math.cos(x * 0.011 - z * 0.008)) * scale
  return { vx, vz }
}

export function sampleSeaHeight(x, z, waveTime, dawn = 0, seaRoughness = 0.65, count = SWELL_COMPONENTS.length) {
  let h = 0
  for (let i = 0; i < count; i++) {
    const [kx, kz, omega, amp, phase] = SWELL_COMPONENTS[i]
    const a = kx * x + kz * z - omega * waveTime + phase
    const c = Math.cos(a)
    h += amp * (c + 0.145 * (2 * c * c - 1))
  }
  const shelter = 1 - 0.84 * harbourShelterAt(x, z)
  const roughScale = 0.06 + 0.94 * Math.max(0, seaRoughness)
  return h * shelter * roughScale
}

function sampleFluidState(x, z, vx, vz, waveTime, waterFlow, dawn, seaRoughness, count = SWELL_COMPONENTS.length) {
  let h = 0
  let vy = 0
  const flowRate = Math.max(0.05, waterFlow)
  for (let i = 0; i < count; i++) {
    const [kx, kz, omega, amp, phase] = SWELL_COMPONENTS[i]
    const a = kx * x + kz * z - omega * waveTime + phase
    const c = Math.cos(a)
    const s = Math.sin(a)
    h += amp * (c + 0.145 * (2 * c * c - 1))
    const daDt = kx * vx + kz * vz - omega * flowRate
    vy += amp * (-s - 0.58 * c * s) * daDt
  }
  const shelter = 1 - 0.84 * harbourShelterAt(x, z)
  const roughScale = 0.06 + 0.94 * Math.max(0, seaRoughness)
  const scale = shelter * roughScale
  return { h: h * scale, vy: vy * scale }
}

const HULL_STATIONS = [
  [0.0, -7.2, 6.8, 0.95, 3.3],
  [-1.7, -4.0, 10.6, 1.18, 2.55],
  [1.7, -4.0, 10.6, 1.18, 2.55],
  [-2.35, 0.0, 14.2, 1.28, 2.18],
  [2.35, 0.0, 14.2, 1.28, 2.18],
  [-2.15, 3.6, 11.4, 1.24, 2.25],
  [2.15, 3.6, 11.4, 1.24, 2.25],
  [-1.55, 6.6, 4.6, 1.15, 2.42],
  [1.55, 6.6, 4.6, 1.15, 2.42],
]
const BLOCK_COEFF = 0.68
const VESSEL_MASS = HULL_STATIONS.reduce((sum, s) => sum + s[2] * s[3] * BLOCK_COEFF * SEAWATER_DENSITY, 0)
const EFF_MASS_Y = VESSEL_MASS * 1.48
const I_PITCH = VESSEL_MASS * 15.5
const I_ROLL = VESSEL_MASS * 4.8

export function createVoyage(options = {}) {
  const waterFlow = options.waterFlow ?? 1.0
  const seaRoughness = options.seaRoughness ?? 0.65
  const sunHour = options.sunHour ?? 15.2 // Rich sunlit open afternoon sea by default; slide 0..24 freely!
  const autoCruise = options.autoCruise ?? true // Auto Cruise ON by default: set speed once and MV Indus keeps running smoothly!

  const solar = evalSolarCycle(sunHour)
  const state = {
    x: 0,
    z: 35,
    y: sampleSeaHeight(0, 35, 0, 0, seaRoughness),
    t: 0,
    waveTime: 0,
    waterFlow,
    seaRoughness,
    sunHour,
    autoCruise,
    daylight: solar.dayAmt,
    twilight: solar.twilightAmt,
    dawn: 0,
    searchlightOn: true,
    yaw: 0,
    pitch: 0,
    roll: 0,
    speed: 5.0,
    throttle: 0.55,
    rudder: 0,
    vy: 0,
    vp: 0,
    vr: 0,
    impact: 0.1,
    wet: 0.25,
    bowRelVel: 0,
    bowSubmerge: 0.2,
    currentVx: 0,
    currentVz: 0,
    hull: 100,
    hitCooldown: 0,
    cameraShake: 0,
    heelWarning: false,
    events: [],
  }
  stepVoyage(state, 0, 0, 0, true)
  return state
}

export function stepVoyage(state, dt, gas = 0, steer = 0, init = false) {
  state.t += dt
  state.waveTime += dt * Math.max(0.05, state.waterFlow)
  if (state.hitCooldown > 0) state.hitCooldown = Math.max(0, state.hitCooldown - dt)
  if (state.cameraShake > 0) state.cameraShake = Math.max(0, state.cameraShake * Math.exp(-6.5 * dt))

  const solar = evalSolarCycle(state.sunHour)
  state.daylight = solar.dayAmt
  state.twilight = solar.twilightAmt
  state.dawn = 0 // Pure unified 24-hour solar cycle drives all lighting cleanly!

  // Engine Telegraph:
  // - AUTO mode ON: Cruise-hold! Tap W/S to adjust speed and MV Indus keeps running smoothly at that speed indefinitely!
  // - AUTO mode OFF: Direct throttle! Hold W to drive forward, hold S to brake/reverse, release to coast smoothly down!
  if (gas > 0) {
    const rate = state.throttle < 0 ? 3.2 : 1.35
    state.throttle = clamp(state.throttle + rate * dt, -0.85, 1.15)
  } else if (gas < 0) {
    const rate = state.throttle > 0 ? 3.2 : 1.65
    state.throttle = clamp(state.throttle - rate * dt, -0.85, 1.15)
  } else if (!state.autoCruise) {
    // Manual direct mode: release W/S -> eases cleanly back to idle stop
    state.throttle *= Math.exp(-1.6 * dt)
    if (Math.abs(state.throttle) < 0.02) state.throttle = 0
  } else if (Math.abs(state.throttle) < 0.03) {
    state.throttle = 0
  }

  // Gentle hands-off rock avoidance ONLY when AUTO is ON, moving forward, and user is not actively steering
  let effectiveSteer = steer
  if (!init && state.autoCruise && steer === 0 && state.speed > 1.0) {
    const fwdX = -Math.sin(state.yaw)
    const fwdZ = -Math.cos(state.yaw)
    const rightX = Math.cos(state.yaw)
    const rightZ = -Math.sin(state.yaw)
    const lookDist = 34 + state.speed * 3.8
    const probeX = state.x + fwdX * lookDist
    const probeZ = state.z + fwdZ * lookDist
    let avoidTurn = 0
    for (let i = 0; i < SHOALS.length; i++) {
      const [sx, sz, rx, rz] = SHOALS[i]
      const pad = 16.0
      const dx = (probeX - sx) / (rx + pad)
      const dz = (probeZ - sz) / (rz + pad)
      const d = Math.hypot(dx, dz)
      if (d < 1.15) {
        const relX = sx - state.x
        const relZ = sz - state.z
        const side = relX * rightX + relZ * rightZ
        const strength = (1.15 - d) * 1.4
        avoidTurn += (side >= 0 ? -1 : 1) * strength
      }
    }
    effectiveSteer = clamp(avoidTurn, -0.85, 0.85)
  }

  const sinP = Math.sin(state.pitch)

  // --- 1. PROPULSION, RUDDER HELM, TIDAL CURRENT FLOW & HYDRODYNAMIC DRAG ---
  const cur = sampleWaterCurrent(state.x, state.z, state.waterFlow)
  state.currentVx = cur.vx
  state.currentVz = cur.vz

  if (!init) {
    // Crisp hydraulic helm steering with smooth return
    state.rudder += (effectiveSteer - state.rudder) * (1 - Math.exp(-5.0 * dt))
    // When actively reversing, flip rudder turn direction just like a real vessel backing astern
    const steerDir = state.speed < -0.45 ? -1 : 1
    const lowSpeedAuthority = 0.42 + 0.56 * Math.min(1, Math.abs(state.speed) / 6.5)
    const turnRate = state.rudder * lowSpeedAuthority * steerDir
    state.yaw -= turnRate * dt

    // Real F = m*a surge equation with snappy forward drive & crisp active reverse braking/backing!
    const brakingBoost = (state.throttle < -0.05 && state.speed > 0.2) || (state.throttle > 0.05 && state.speed < -0.2) ? 2.1 : 1.0
    const thrustN = state.throttle * 240000 * brakingBoost
    const revDragMul = state.speed < 0 ? 3.1 : 1.0
    const hullDragN = (2850 * revDragMul) * state.speed * Math.abs(state.speed) + 1800 * state.speed
    const rudderDragN = 320 * state.rudder * state.rudder * state.speed * Math.abs(state.speed)
    const slopeGravityN = -VESSEL_MASS * GRAVITY * sinP * 0.20
    const slamDragN = -state.impact * 10500 * Math.sign(state.speed)
    const surgeAccel = (thrustN - hullDragN - rudderDragN + slopeGravityN + slamDragN) / (VESSEL_MASS * 1.02)
    state.speed += surgeAccel * dt
    if (Math.abs(state.throttle) < 0.01 && Math.abs(state.speed) < 0.08) state.speed *= Math.exp(-3.5 * dt)

    // Vessel world velocity = hull propulsion velocity + physical ocean water-flow drift!
    const curSinY = Math.sin(state.yaw)
    const curCosY = Math.cos(state.yaw)
    const driftFactor = 0.46
    state.x += (-curSinY * state.speed + cur.vx * driftFactor) * dt
    state.z += (-curCosY * state.speed + cur.vz * driftFactor) * dt

    // Effectively boundless open ocean (16 km x 16 km — zero frustrating invisible walls!)
    state.x = clamp(state.x, -8000, 8000)
    state.z = clamp(state.z, -8000, 8000)

    // Harbour stone seawall & northern wooden pier solid collision (strictly around the piers only!)
    if (state.z < -354 && state.z > -432 && state.x > 13.5 && state.x < 58) {
      const hitSpd = Math.abs(state.speed)
      state.x = 13.5
      if (hitSpd > 3.2 && state.hitCooldown <= 0) applyHullBump(state, hitSpd * 1.5)
      state.speed *= -0.25
    }
    if (state.x > -48 && state.x < 22 && state.z < -414 && state.z > -444) {
      state.z = -414
      state.speed *= -0.25
    }

    // Coastal headlands & basalt sea stacks solid collision
    for (let i = 0; i < SHOALS.length; i++) {
      const [sx, sz, rx, rz] = SHOALS[i]
      const pad = 5.4
      const dx = (state.x - sx) / (rx + pad)
      const dz = (state.z - sz) / (rz + pad)
      const d = Math.hypot(dx, dz)
      if (d < 1 && d > 1e-5) {
        state.x = sx + (dx / d) * (rx + pad)
        state.z = sz + (dz / d) * (rz + pad)
        const impactSpd = Math.abs(state.speed) + Math.hypot(cur.vx, cur.vz) * 0.35
        if (state.hitCooldown <= 0 && impactSpd > 1.8) {
          applyHullBump(state, Math.min(20, Math.max(4, impactSpd * 2.0)))
        }
        state.speed *= 0.32
      }
    }

    // Gentle passive hull self-repair when cruising cleanly out of danger
    if (state.hull < 100 && state.hitCooldown <= 0) {
      state.hull = Math.min(100, state.hull + 1.4 * dt)
    }
  }

  // --- 2. TRUE 9-STATION ARCHIMEDES BUOYANCY & HYDROSTATIC RESTORING TORQUES ---
  const curSinY = Math.sin(state.yaw)
  const curCosY = Math.cos(state.yaw)
  const shipVx = -curSinY * state.speed + cur.vx * 0.46
  const shipVz = -curCosY * state.speed + cur.vz * 0.46

  if (init) {
    let sumArea = 0, sumH = 0, bowH = 0, sternH = 0, portH = 0, stbdH = 0
    for (const [lx, lz, area] of HULL_STATIONS) {
      const wx = state.x + curCosY * lx + curSinY * lz
      const wz = state.z - curSinY * lx + curCosY * lz
      const f = sampleFluidState(wx, wz, shipVx, shipVz, state.waveTime, state.waterFlow, 0, state.seaRoughness, 7)
      sumArea += area
      sumH += f.h * area
      if (lz < -2) bowH += f.h * area
      if (lz > 2) sternH += f.h * area
      if (lx < -0.5) portH += f.h * area
      if (lx > 0.5) stbdH += f.h * area
    }
    state.y = sumH / sumArea
    state.pitch = Math.atan2(bowH / 28.0 - sternH / 32.0, 9.6)
    state.roll = Math.atan2(stbdH / 40.8 - portH / 40.8, 4.4) * 0.65
    state.vy = 0
    state.vp = 0
    state.vr = 0
    return
  }

  const subSteps = 2
  const hdt = dt / subSteps
  let maxBowSlamVel = 0
  let bowDraftLatest = 0.35

  for (let sub = 0; sub < subSteps; sub++) {
    let totalForceY = -VESSEL_MASS * GRAVITY
    let pitchTorque = 0
    let rollTorque = 0

    for (let i = 0; i < HULL_STATIONS.length; i++) {
      const [lx, lz, area, keelDepth, freeboard] = HULL_STATIONS[i]
      const wx = state.x + curCosY * lx + curSinY * lz
      const wz = state.z - curSinY * lx + curCosY * lz
      const fluid = sampleFluidState(wx, wz, shipVx, shipVz, state.waveTime, state.waterFlow, 0, state.seaRoughness, 7)

      const stationY = state.y - lz * state.pitch + lx * state.roll
      const stationVy = state.vy - lz * state.vp + lx * state.vr

      const rawDraft = fluid.h - (stationY - keelDepth)
      let effSubmerged = 0
      if (rawDraft > 0) {
        const dNorm = rawDraft / keelDepth
        if (dNorm <= 1.0) {
          effSubmerged = keelDepth * BLOCK_COEFF * Math.pow(dNorm, 1.38)
        } else {
          const excess = Math.min(rawDraft - keelDepth, freeboard)
          const over = Math.max(0, rawDraft - keelDepth - freeboard)
          effSubmerged = keelDepth * BLOCK_COEFF + excess * 1.18 + over * 0.45
        }
      }

      const fBuoy = SEAWATER_DENSITY * GRAVITY * area * effSubmerged
      const relVy = stationVy - fluid.vy
      const wetFactor = clamp(rawDraft / keelDepth, 0.0, 1.5)
      const fDamp = -wetFactor * area * (13500 * relVy + 2200 * relVy * Math.abs(relVy))

      const fStation = fBuoy + fDamp
      totalForceY += fStation
      pitchTorque += -lz * fStation
      rollTorque += lx * fStation

      if (i === 0) {
        const rawBow = sampleFluidState(wx, wz, shipVx, shipVz, state.waveTime, state.waterFlow, 0, state.seaRoughness, 9)
        bowDraftLatest = rawBow.h - stationY
        if (rawDraft > 0.35) {
          const slamV = rawBow.vy - stationVy + Math.max(0, rawBow.h - stationY - 0.25) * 1.2
          if (slamV > maxBowSlamVel) maxBowSlamVel = slamV
        }
      }
    }

    const gmRoll = 1.85
    const gmPitch = 6.5
    rollTorque += -VESSEL_MASS * GRAVITY * gmRoll * Math.sin(state.roll)
    pitchTorque += -VESSEL_MASS * GRAVITY * gmPitch * Math.sin(state.pitch) * 0.22

    pitchTorque += VESSEL_MASS * 0.14 * state.speed
    rollTorque += -VESSEL_MASS * 1.72 * state.rudder * Math.abs(state.speed)

    pitchTorque += -I_PITCH * (3.6 * state.vp + 1.1 * state.vp * Math.abs(state.vp))
    rollTorque += -I_ROLL * (2.9 * state.vr + 2.0 * state.vr * Math.abs(state.vr))

    state.vy += (totalForceY / EFF_MASS_Y) * hdt
    state.vp += (pitchTorque / I_PITCH) * hdt
    state.vr += (rollTorque / I_ROLL) * hdt

    state.y += state.vy * hdt
    state.pitch = clamp(state.pitch + state.vp * hdt, -0.44, 0.44)
    state.roll = clamp(state.roll + state.vr * hdt, -0.48, 0.48)
  }

  state.bowRelVel = maxBowSlamVel
  state.bowSubmerge += (clamp(bowDraftLatest, -0.6, 2.2) - state.bowSubmerge) * (1 - Math.exp(-10.0 * dt))
  const slamEnergy = clamp((maxBowSlamVel * maxBowSlamVel) / 28.0) * (0.35 + 0.65 * state.seaRoughness)
  state.impact = Math.max(state.impact * Math.exp(-dt * 2.2), slamEnergy)
  state.wet = Math.max(state.impact, state.wet * Math.exp(-dt * 1.05))
  state.heelWarning = Math.abs(state.roll) > 0.36
}

function applyHullBump(state, amount) {
  state.hitCooldown = 1.25
  state.cameraShake = Math.min(1.0, amount / 12)
  state.hull = Math.max(15, state.hull - amount)
  state.events.push({ type: 'rockHit', damage: Math.round(amount) })
}
