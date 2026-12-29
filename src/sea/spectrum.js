import * as THREE from 'three'
import { createRng } from '../common.js'

const TAU = Math.PI * 2

function boxMuller(rand) {
  const u1 = Math.max(rand(), 1e-7)
  const u2 = rand()
  const r = Math.sqrt(-2 * Math.log(u1))
  return [r * Math.cos(TAU * u2), r * Math.sin(TAU * u2)]
}

function omegaDispersion(k, g, depth) {
  return Math.sqrt(g * k * Math.tanh(Math.min(k * depth, 20)))
}

function dOmegaDk(k, g, depth) {
  const kh = Math.min(k * depth, 20)
  const th = Math.tanh(kh)
  const ch = Math.cosh(kh)
  const w = omegaDispersion(k, g, depth)
  return (g * (th + (depth * k) / (ch * ch))) / Math.max(2 * w, 1e-6)
}

function tmaFactor(omega, g, depth) {
  const x = omega * Math.sqrt(depth / g)
  if (x <= 1) return 0.5 * x * x
  if (x < 2) return 1 - 0.5 * (2 - x) * (2 - x)
  return 1
}

function prepareBand(cfg, g) {
  return {
    ...cfg,
    angle: THREE.MathUtils.degToRad(cfg.directionDeg),
    alpha: 0.076 * Math.pow((g * cfg.fetch) / (cfg.windSpeed * cfg.windSpeed), -0.22),
    peakOmega: 22 * Math.pow((cfg.windSpeed * cfg.fetch) / (g * g), -0.33),
  }
}

function jonswapDensity(omega, g, depth, p) {
  const w = Math.max(omega, 1e-4)
  const sigma = w <= p.peakOmega ? 0.07 : 0.09
  const z = (w - p.peakOmega) / Math.max(sigma * p.peakOmega * Math.SQRT2, 1e-5)
  const peak = Math.exp(-z * z)
  const ratio = p.peakOmega / w
  return (
    p.scale *
    tmaFactor(w, g, depth) *
    p.alpha *
    g *
    g *
    Math.pow(w, -5) *
    Math.exp(-1.25 * Math.pow(ratio, 4)) *
    Math.pow(p.gamma, peak)
  )
}

function spreadNorm(s) {
  const s2 = s * s
  const s3 = s2 * s
  const s4 = s3 * s
  if (s < 5) return -0.000564 * s4 + 0.00776 * s3 - 0.044 * s2 + 0.192 * s + 0.163
  return -4.8e-8 * s4 + 1.07e-5 * s3 - 9.53e-4 * s2 + 0.059 * s + 0.393
}

function directionalWeight(theta, omega, p) {
  const r = Math.max(omega / p.peakOmega, 1e-4)
  const s =
    (r <= 1 ? 6.97 * Math.pow(r, 5) : 9.77 * Math.pow(r, -2.5)) +
    16 * Math.tanh(Math.min(r, 20)) * p.swell * p.swell
  const wide = (2 / Math.PI) * Math.cos(theta) ** 2
  const focused = spreadNorm(s) * Math.pow(Math.abs(Math.cos((theta - p.angle) * 0.5)), 2 * s)
  return THREE.MathUtils.lerp(wide, focused, p.directionality)
}

function waveEnergy(k, theta, g, depth, p) {
  const w = omegaDispersion(k, g, depth)
  const damp = Math.exp(-p.shortFade * p.shortFade * k * k)
  return jonswapDensity(w, g, depth, p) * directionalWeight(theta, w, p) * damp
}

export function buildSpectrumTexture({
  resolution,
  patchLength,
  cutoffLow,
  cutoffHigh,
  seed,
  gravity,
  depth,
  windSea,
  crossSwell,
}) {
  const rand = createRng(seed)
  const dk = TAU / patchLength
  const h0 = new Float32Array(resolution * resolution * 2)
  const pWind = prepareBand(windSea, gravity)
  const pSwell = prepareBand(crossSwell, gravity)

  for (let y = 0; y < resolution; y++) {
    for (let x = 0; x < resolution; x++) {
      const idx = y * resolution + x
      const kx = (x - resolution * 0.5) * dk
      const kz = (y - resolution * 0.5) * dk
      const k = Math.hypot(kx, kz)
      if (k < cutoffLow || k > cutoffHigh) continue

      const theta = Math.atan2(kz, kx)
      const E =
        waveEnergy(k, theta, gravity, depth, pWind) + waveEnergy(k, theta, gravity, depth, pSwell)
      const dwd = Math.abs(dOmegaDk(k, gravity, depth))
      const amp = Math.sqrt(Math.max((E * 2 * dwd * dk * dk) / Math.max(k, 1e-4), 0))
      const [gr, gi] = boxMuller(rand)
      h0[idx * 2] = gr * amp
      h0[idx * 2 + 1] = gi * amp
    }
  }

  const packed = new Float32Array(resolution * resolution * 4)
  for (let y = 0; y < resolution; y++) {
    for (let x = 0; x < resolution; x++) {
      const idx = y * resolution + x
      const mx = (resolution - x) % resolution
      const my = (resolution - y) % resolution
      const mir = my * resolution + mx
      packed[idx * 4] = h0[idx * 2]
      packed[idx * 4 + 1] = h0[idx * 2 + 1]
      packed[idx * 4 + 2] = h0[mir * 2]
      packed[idx * 4 + 3] = -h0[mir * 2 + 1]
    }
  }

  const tex = new THREE.DataTexture(packed, resolution, resolution, THREE.RGBAFormat, THREE.FloatType)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.minFilter = THREE.NearestFilter
  tex.magFilter = THREE.NearestFilter
  tex.needsUpdate = true
  return tex
}
