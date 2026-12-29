import * as THREE from 'three'
import { WaveCascade } from './ocean-system.js'
import { verifyIFFT } from './fft-pipeline.js'
import { vec3, createRng, buildGrid } from '../common.js'
import { SWELL_COMPONENTS, BEACON_POS, SEA_STACKS } from '../navigation.js'
import { ATMOSPHERE_GLSL } from '../sky.js'

export function buildFoamNoiseTexture() {
  const n = 512
  const rand = createRng(109)
  const data = new Uint8Array(n * n * 4)
  const grid = new Float32Array(n * n)
  for (let i = 0; i < grid.length; i++) grid[i] = rand()

  for (let i = 0; i < grid.length; i++) {
    let sum = 0
    let amp = 0.46
    for (let step = 64; step >= 1; step /= 2) {
      const x = (i % n) / step
      const y = (i >> 9) / step
      const ix = x | 0
      const iy = y | 0
      let u = x - ix
      let v = y - iy
      const s = n / step
      u = u * u * (3 - 2 * u)
      v = v * v * (3 - 2 * v)
      const a = grid[iy * s + ix]
      const b = grid[iy * s + ((ix + 1) % s)]
      const c = grid[((iy + 1) % s) * s + ix]
      const d = grid[((iy + 1) % s) * s + ((ix + 1) % s)]
      sum += amp * ((1 - v) * ((1 - u) * a + u * b) + v * ((1 - u) * c + u * d))
      amp *= 0.69
    }
    data[i * 4] = Math.min(255, sum * 184)
    data[i * 4 + 1] = grid[i] * 255
    data[i * 4 + 2] = rand() * 255
    data[i * 4 + 3] = rand() * 255
  }
  const tex = new THREE.DataTexture(data, n, n)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

export const SWELL_GLSL = `
uniform float time, waveTime, waterFlow, seaRoughness, dawn;
vec3 evalSwell(vec2 p) {
  vec3 w = vec3(0.0);
  ${SWELL_COMPONENTS.map(
    ([kx, kz, omega, amp, phase]) => `{
    vec2 k = vec2(${kx.toFixed(6)}, ${kz.toFixed(6)});
    float a = dot(k, p) - ${omega.toFixed(6)} * waveTime + (${phase.toFixed(5)});
    float c = cos(a);
    w += ${amp.toFixed(5)} * vec3(c + 0.145 * (2.0 * c * c - 1.0), -sin(a) * (1.0 + 0.58 * c) * k);
  }`,
  ).join('\n')}
  float inCoveX = 1.0 - smoothstep(26.0, 68.0, abs(p.x + 8.0));
  float inCoveZ = smoothstep(-305.0, -352.0, p.y) * (1.0 - smoothstep(-435.0, -470.0, p.y));
  float shelter = 1.0 - 0.84 * inCoveX * inCoveZ;
  float roughScale = 0.06 + 0.94 * max(0.0, seaRoughness);
  return w * shelter * roughScale;
}
`

const OCEAN_VERT =
  SWELL_GLSL +
  `
uniform sampler2D dispA, dispB;
varying vec3 worldPos, swellData;
varying vec2 baseXZ;

void main() {
  baseXZ = position.xz + floor(cameraPosition.xz * 4.0) * 0.25;
  swellData = evalSwell(baseXZ);
  float dist = length(cameraPosition.xz - baseXZ);
  float inCoveX = 1.0 - smoothstep(26.0, 68.0, abs(baseXZ.x + 8.0));
  float inCoveZ = smoothstep(-305.0, -352.0, baseXZ.y) * (1.0 - smoothstep(-435.0, -470.0, baseXZ.y));
  float roughScale = 0.08 + 0.92 * max(0.0, seaRoughness);
  float calm = (1.0 - 0.56 * inCoveX * inCoveZ) * roughScale;
  float chopFade = 1.0 - 0.68 * smoothstep(24.0, 95.0, dist);
  vec3 dA = texture2D(dispA, baseXZ / 64.0).xyz;
  dA.xz *= chopFade;
  vec3 dB = (1.0 - smoothstep(14.0, 42.0, dist)) * texture2D(dispB, baseXZ / 9.2).xyz;
  worldPos = vec3(baseXZ.x, swellData.x, baseXZ.y) + (dA + dB) * calm;
  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
`

const OCEAN_FRAG =
  ATMOSPHERE_GLSL +
  `
uniform sampler2D dispA, dispB, slopeA, slopeB, foamTex, mirrorTex;
uniform vec3 vesselPos, lampPos, cabinGlowPos;
uniform mat4 invHullMat, mirrorVP;
uniform vec2 headingDir;
uniform float vesselSpeed, hullImpact, searchlightOn;
uniform vec4 wakeTrail[20];
varying vec3 worldPos, swellData;
varying vec2 baseXZ;

float fNoise(vec2 p) { return texture2D(foamTex, p).r; }

void main() {
  // Exact 17.8m MV Indus flared steel hull & two-tier deckhouse interior water exclusion (ZERO interior clipping, ZERO waterline gap!)
  vec3 h = (invHullMat * vec4(worldPos, 1.0)).xyz;
  float zEst = clamp(h.z, -9.0, 7.8);
  float vEst = clamp((h.y + 1.45) / 3.85, 0.0, 1.0);
  float bf0 = pow(clamp(-zEst / 9.0, 0.0, 1.0), 2.15);
  float zBase = h.z + bf0 * (1.05 * vEst * vEst - 0.35 * (1.0 - vEst));
  float bowT = clamp(-zBase / 9.0, 0.0, 1.0);
  float sternT = clamp(zBase / 7.8, 0.0, 1.0);
  float keelY = -1.45 + pow(bowT, 2.4) * 1.05;
  float topY = 2.18 + pow(bowT, 1.72) * 1.48 + pow(sternT, 2.0) * 0.28;
  float vH = clamp((h.y - keelY) / max(0.25, topY - keelY), 0.0, 1.0);
  float bf1 = pow(bowT, 2.15);
  zBase = h.z + bf1 * (1.05 * vH * vH - 0.35 * (1.0 - vH));
  bowT = clamp(-zBase / 9.0, 0.0, 1.0);
  sternT = clamp(zBase / 7.8, 0.0, 1.0);
  keelY = -1.45 + pow(bowT, 2.4) * 1.05;
  topY = 2.18 + pow(bowT, 1.72) * 1.48 + pow(sternT, 2.0) * 0.28;
  vH = clamp((h.y - keelY) / max(0.25, topY - keelY), 0.0, 1.0);
  float hullW = 2.95 * max(0.0, 1.0 - pow(bowT, 2.08) - 0.18 * pow(sternT, 2.05));
  float flareW = hullW * (1.0 + vH * 0.16 * bowT) * pow(sin(vH * 1.570796), 0.56);
  // Watertight hull interior exclusion (extends above gunwale strictly inside inner bulwark so 8m swells NEVER clip into aft cockpit!)
  float innerRimW = hullW * (1.0 + 0.16 * bowT) - 0.14;
  if (zBase > -9.04 && zBase < 7.82 && h.y > keelY && h.y <= topY + 0.10 && abs(h.x) < flareW * 0.99) discard;
  if (zBase > -8.92 && zBase < 7.70 && h.y > topY && h.y < topY + 1.55 && abs(h.x) < innerRimW) discard;
  // Also exclude water from inside lower deckhouse & upper navigation bridge during huge wave crests
  if (h.y >= 1.15 && h.y < 3.45 && h.z > -0.95 && h.z < 3.05 && abs(h.x) < 1.92) discard;
  if (h.y >= 3.15 && h.y < 5.55 && h.z > -0.55 && h.z < 2.25 && abs(h.x) < 1.66) discard;

  vec3 delta = worldPos - cameraPosition;
  float dist = length(delta);
  vec3 V = -delta / dist;
  float farFade = smoothstep(32.0, 180.0, dist);
  float inCoveX = 1.0 - smoothstep(26.0, 68.0, abs(worldPos.x + 8.0));
  float inCoveZ = smoothstep(-305.0, -352.0, worldPos.z) * (1.0 - smoothstep(-435.0, -470.0, worldPos.z));
  float roughScale = 0.10 + 0.90 * max(0.0, seaRoughness);
  float windMask = (1.0 - 0.56 * inCoveX * inCoveZ) * roughScale;

  vec2 uvA = baseXZ / 64.0;
  vec2 uvB = baseXZ / 9.2;
  vec4 sA = texture2D(slopeA, uvA);
  vec4 sB = texture2D(slopeB, uvB);
  float jA = texture2D(dispA, uvA).w;
  float jB = texture2D(dispB, uvB).w;

  vec2 slope = swellData.yz + windMask * (
    sA.xy / max(vec2(0.42), 1.0 + sA.zw)
    + sB.xy * (1.0 - 0.58 * farFade) / max(vec2(0.44), 1.0 + sB.zw)
  );
  // Live Water Flow drives visible ocean surface drift & flowing foam current lines!
  vec2 drift = vec2(0.18, 0.13) * waveTime * (0.65 + 0.65 * waterFlow);
  vec2 p = worldPos.xz;
  vec2 micro = (texture2D(foamTex, (p - drift) * 0.062).gb - 0.5)
    + 0.62 * (texture2D(foamTex, (p + drift * 0.6) * 0.22).gb - 0.5);

  float harbourRip = sin(p.y * 4.2 + p.x * 0.5 - time * 1.7 + fNoise(p * 0.35) * 3.8) * 0.048
    + sin(p.y * 9.2 - p.x * 1.0 + time * 2.2) * 0.022;

  vec2 offset = p - vesselPos.xz;
  vec2 local = vec2(dot(offset, vec2(headingDir.y, -headingDir.x)), dot(offset, headingDir));
  float ax = abs(local.x);
  float lz = local.y;

  // Dynamic physical Kelvin V-wave bow curl & stern-quarter wave slope (strictly aft of bow tip lz >= -9.15!)
  float aftOfBow = smoothstep(-9.20, -8.30, lz);
  float fwdRun = smoothstep(0.05, 0.35, vesselSpeed);
  float vArm = abs(ax - (2.25 + 0.36 * max(0.0, lz + 4.2)));
  float bowWaveLine = abs(ax - (0.35 + 0.40 * max(0.0, lz + 9.0)));
  float bowCurlEnv = aftOfBow * exp(-bowWaveLine * 0.92) * (1.0 - smoothstep(-1.5, 14.0, lz));
  float bowCurlSlope = sin(bowWaveLine * 3.4 - time * 6.5) * bowCurlEnv * 0.38 * min(1.2, vesselSpeed);
  vec2 sideSign = vec2(local.x >= 0.0 ? 1.0 : -1.0, 1.0);
  // Rotate hull-local Kelvin bow wave slope back into world XZ coordinates
  vec2 rightDir = vec2(headingDir.y, -headingDir.x);
  vec2 kelvinWorldSlope = (rightDir * sideSign.x * 0.85 + headingDir * 0.52) * bowCurlSlope;

  float calmWakeWave = sin(vArm * 5.2 - time * 3.4)
    * exp(-vArm * 0.92)
    * smoothstep(-8.2, -2.0, lz) * (1.0 - smoothstep(8.0, 42.0, lz))
    * 0.22 * dawn;

  slope += micro * (0.14 * windMask + 0.022 * dawn) + kelvinWorldSlope + vec2(0.0, harbourRip * dawn + calmWakeWave);

  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  vec3 R = reflect(-V, N);
  // True physical Schlick Fresnel for seawater (n = 1.333 -> F0 = 0.02)
  float NoV = sat(dot(N, V));
  float fresnel = 0.02 + 0.98 * pow(1.0 - NoV, 5.0);
  float crest = smoothstep(-2.4, 3.8, worldPos.y);

  vec3 toBeacon = normalize(beaconPos - worldPos);
  float inBeam = pow(sat(dot(-toBeacon, beamDir)), 280.0);
  float beaconSpec = pow(sat(dot(R, toBeacon)), 78.0)
    * (0.42 + inBeam * 4.5)
    * min(1.0, 165.0 / length(beaconPos - worldPos));

  float aoShade = 0.48 + 0.52 * crest;
  vec3 skyRefl = evalSky(normalize(vec3(R.x, abs(R.y) + 0.016, R.z)));

  // Authentic Beer-Lambert deep Atlantic ocean optics across all 24 hours:
  // Night: deep slate-indigo -> Sunrise/Sunset: rich oceanic teal-navy -> Day: deep sunlit sapphire-teal + translucent emerald crests!
  vec3 lightDir = normalize(mix(moonDir, vec3(sunDir.x, max(0.08, sunDir.y), sunDir.z), sat(daylight + twilight * 0.85)));
  float sssForward = pow(sat(dot(-V, lightDir)), 2.2);
  vec3 nightDeep = vec3(0.005, 0.022, 0.044) * (0.48 + crest * 0.92 + flash * 1.25);
  vec3 dayDeep = vec3(0.012, 0.082, 0.148) * (0.62 + crest * 0.65);
  vec3 twiDeep = vec3(0.014, 0.046, 0.086) * (0.58 + crest * 0.75);
  vec3 deepWater = mix(mix(nightDeep, dayDeep, daylight), twiDeep, twilight * 0.65);
  vec3 nightSSS = vec3(0.012, 0.115, 0.120) * pow(crest, 2.0) * (1.0 - fresnel) * (0.55 + 0.45 * sssForward + flash * 1.35);
  vec3 daySSS = vec3(0.036, 0.30, 0.31) * pow(crest, 1.85) * (1.0 - fresnel) * (0.50 + 0.72 * sssForward);
  vec3 twiSSS = vec3(0.08, 0.16, 0.15) * pow(crest, 1.9) * (1.0 - fresnel) * (0.5 + 0.65 * sssForward);
  deepWater += mix(mix(nightSSS, daySSS, daylight), twiSSS, twilight * 0.6);

  // Crisp bubbly aerated sea-foam + wind-driven foam veins + submerged turquoise entrained wake bubbles!
  vec2 warp = vec2(fNoise(p * 0.08 + 3.1), fNoise(p * 0.08 - 5.7)) - 0.5;
  vec2 pw = p + warp * 2.4;
  float n1 = fNoise((pw - drift) * 0.14);
  float bubble = fNoise((pw - drift * 2.0) * 0.88 + vec2(n1 * 0.16));
  float lace = fNoise(pw * 3.2 - drift * 0.85);
  float fineWeb = fNoise(p * 8.6 + vec2(lace * 0.25));
  float windStreak = fNoise(vec2(pw.x - 0.42 * pw.y - waveTime * 1.4, pw.y - waveTime * 2.2) * vec2(0.46, 0.046) + n1 * 0.18);

  // Powerful curved persistent world-space wake trail (curves naturally in water whenever MV Indus turns!)
  float trailWake = 0.0;
  float trailCore = 0.0;
  float dawnTrailRipple = 0.0;
  if (length(offset) < 64.0) {
    float bestD = 999.0;
    float bestAge = 5.0;
    float bestSpd = 0.0;
    for (int i = 0; i < 19; i++) {
      vec4 a = wakeTrail[i];
      vec4 b = wakeTrail[i + 1];
      vec2 ab = b.xy - a.xy;
      float len2 = dot(ab, ab);
      if (len2 > 0.01) {
        float proj = clamp(dot(p - a.xy, ab) / len2, 0.0, 1.0);
        vec2 q = a.xy + ab * proj;
        float d = length(p - q);
        if (d < bestD) {
          bestD = d;
          bestAge = mix(a.w, b.w, proj);
          bestSpd = mix(a.z, b.z, proj);
        }
      }
    }
    if (bestD < 18.0 && bestSpd > 0.05) {
      float ageFade = exp(-bestAge * 0.52) * smoothstep(4.6, 3.3, bestAge);
      float armW = 2.35 + bestAge * 1.12;
      float swirlWarp = 1.65 * (n1 - 0.5) + 0.85 * (bubble - 0.5);
      float edgeDist = abs(bestD - armW) + swirlWarp;
      // Organic frothy Kelvin arms & lacy aerated propeller core (breaks up naturally into sea pockets — ZERO solid paint ribbon!)
      float lacyBreak = smoothstep(0.24, 0.78, n1 * 0.55 + bubble * 0.55 + lace * 0.35);
      trailWake = exp(-abs(edgeDist) * 1.35 / (1.0 + 0.22 * bestAge)) * ageFade * bestSpd * (0.45 + 0.75 * lacyBreak);
      trailCore = exp(-bestD * (0.42 / (1.0 + 0.16 * bestAge))) * ageFade * bestSpd * (0.38 + 0.62 * lacyBreak);
      dawnTrailRipple = exp(-abs(bestD - armW) * 1.45) * ageFade * bestSpd * 0.55 * dawn;
    }
  }

  // Immediate hull-attached flank wake + stern boil strictly behind the prow (ZERO foam whiskers ahead of bow!)
  float hullTrackW = 0.22 + 2.68 * pow(clamp((lz + 9.0) / 8.5, 0.0, 1.0), 0.72) + 0.22 * max(0.0, lz - 0.5);
  float edge = abs(ax - hullTrackW) + 1.35 * (n1 - 0.5);
  float flankWake = aftOfBow * exp(-abs(edge) * 1.42) * smoothstep(-8.9, -4.2, lz) * (1.0 - smoothstep(5.5, 11.5, lz));
  float propBoil = smoothstep(6.2, 8.8, lz) * exp(-ax * 0.36 - 0.085 * max(0.0, lz - 6.8));
  float wake = max(flankWake * vesselSpeed * 0.85, trailWake * 0.90) + max(propBoil * vesselSpeed, trailCore) * 1.15;

  // Natural cutwater bow foam hugging strictly behind the prow tip (lz >= -9.0) and tapering cleanly aft
  float bowCollar = aftOfBow * exp(-abs(ax - hullTrackW) * 1.55) * exp(-max(0.0, lz + 8.5) * 0.24)
    * (1.05 * min(1.2, vesselSpeed) * fwdRun + hullImpact * 2.2);
  // Churning aerated transom & propeller boil right behind MV Indus's stern
  float transomBoil = exp(-ax * 0.48) * smoothstep(6.6, 8.4, lz) * exp(-max(0.0, lz - 8.4) * 0.18)
    * 1.05 * min(1.2, vesselSpeed);
  bowCollar += transomBoil;

  // Authentic subsurface turquoise micro-bubble plume curving along MV Indus's true wake path!
  float subBubbleMask = sat((max(propBoil * vesselSpeed, trailCore) * 1.25 + wake * 0.42 + bowCollar * 0.32) * (0.55 + 0.65 * n1)) * (1.0 - dawn * 0.72);
  deepWater = mix(deepWater, vec3(0.036, 0.185, 0.195) * (0.62 + flash * 0.9 + dawn * 0.5), subBubbleMask * 0.72);

  vec3 col = mix(deepWater, skyRefl * aoShade * mix(1.12, 0.94, daylight), 0.16 + fresnel * 0.84);
  // Crisp micro-capillary specular shimmer from Sun (Day / Afternoon / Sunset / Sunrise), Moon (Night), and Lighthouse!
  float overcastDim = 1.0 - 0.50 * smoothstep(0.42, 1.20, seaRoughness);
  float sunAbove = smoothstep(-0.05, 0.09, sunDir.y);
  vec3 sunSpecTint = mix(vec3(1.0, 0.96, 0.88), mix(vec3(1.0, 0.64, 0.34), vec3(1.0, 0.46, 0.20), sunsetWarm), twilight);
  col += sunSpecTint * (pow(sat(dot(R, sunDir)), 240.0) * (1.8 + 1.4 * twilight) + pow(sat(dot(R, sunDir)), 24.0) * (0.16 + 0.24 * twilight)) * sunAbove * overcastDim;
  // Cool silver moonlight ocean shimmer at night
  float nightMask = sat(1.0 - daylight * 1.15 - twilight * 0.5);
  col += vec3(0.68, 0.80, 0.96) * (pow(sat(dot(R, moonDir)), 140.0) * 0.65 + pow(sat(dot(R, moonDir)), 22.0) * 0.08) * nightMask * overcastDim;
  col += vec3(0.72, 0.86, 1.0) * pow(sat(dot(R, strikeDir)), 58.0) * flash * 1.45;
  col += vec3(1.0, 0.86, 0.58) * (beaconSpec + inBeam * 0.18) * nightMask;

  float foam = sat(((0.57 - jA) * 2.15 + (0.48 - jB) * 0.92 + (crest - 0.72) * 0.62) * (0.28 + 0.72 * roughScale) * (0.7 + 0.3 * waterFlow));
  foam *= smoothstep(0.20, 0.64, n1 + 0.38 * bubble);
  float breaker = smoothstep(2.15, 4.15, worldPos.y + (n1 - 0.5) * 2.8) * smoothstep(0.32, 0.62, bubble) * roughScale;
  foam = max(foam, breaker);

  // Tight crisp boiling surf collar around basalt headlands AND all 6 outlying sea stacks!
  float dLighthouse = length((p - vec2(${BEACON_POS[0].toFixed(1)} + 4.5, ${BEACON_POS[2].toFixed(1)} + 1.5)) * vec2(1.0, 0.88)) - 31.0;
  float dEastCliff = length((p - vec2(86.0, -256.0)) * vec2(1.0, 0.80)) - 39.0;
  float dFarEast = length((p - vec2(134.0, -286.0)) * vec2(1.0, 0.80)) - 52.0;
  float dWestCliff = length((p - vec2(-98.0, -314.0)) * vec2(1.0, 1.25)) - 60.0;
  float shoreDist = min(min(dLighthouse, dEastCliff), min(dFarEast, dWestCliff));
  if (p.y < -30.0 && p.y > -280.0 && abs(p.x) < 235.0) {
    ${SEA_STACKS.map(([sx, sz, rx, rz]) => `shoreDist = min(shoreDist, length((p - vec2(${sx.toFixed(1)}, ${sz.toFixed(1)})) * vec2(1.0, ${(rx / rz).toFixed(2)})) - ${(rx * 0.94).toFixed(1)});`).join('\n    ')}
  }
  float shoreBoil = (1.6 + 0.65 * waterFlow) * exp(-abs(shoreDist) * 0.31) * smoothstep(0.22, 0.70, bubble * 0.65 + lace * 0.55) * (1.0 - dawn) * (0.35 + 0.65 * roughScale);

  // Crisp visible dawn arrival V-ripple froth & curved wake rings trailing MV Indus into the cove
  float dawnWakeFroth = max(
    exp(-vArm * 1.65) * smoothstep(-6.0, 1.0, lz) * (1.0 - smoothstep(8.0, 34.0, lz)) * 0.52 * dawn,
    dawnTrailRipple
  );

  foam += (wake * 0.78 + bowCollar * 0.82) * (n1 * 0.85 + 0.62 * bubble + 0.18) + shoreBoil;

  // Preserve crisp lacy dark-water perforations inside foam mats so steep slopes NEVER flatten into grey slush!
  float filigree = (windStreak - 0.48) * 0.66 + (bubble - 0.50) * 0.60 + (lace - 0.48) * 0.66 + (fineWeb - 0.50) * 0.52;
  foam = sat(foam + filigree);
  foam = foam * smoothstep(0.20, 0.58, foam);
  float foamWebMask = 0.42 + 0.58 * smoothstep(0.18, 0.78, lace * 0.65 + fineWeb * 0.55);

  vec3 frothTint = mix(mix(vec3(0.58, 0.68, 0.78), vec3(0.92, 0.95, 0.98), daylight), mix(vec3(0.95, 0.76, 0.62), vec3(0.95, 0.64, 0.46), sunsetWarm), twilight * 0.75);
  vec3 frothCol = frothTint
    * (0.56 + flash * 0.75 + inBeam * 0.45 * nightMask + daylight * 0.42 + twilight * 0.28)
    * (0.50 + 0.90 * lace * (0.68 + 0.64 * fineWeb))
    * (0.72 + 0.36 * crest);
  col = mix(col, frothCol, sat(foam * foamWebMask + dawnWakeFroth));

  float hullAO = length(vec2(ax * 0.36, lz * 0.12));
  col *= 0.48 + 0.52 * smoothstep(0.84, 1.85, hullAO);

  // Subtle authentic maritime ship-light glint ONLY at night (NO loud neon red/green blobs painted on the sea!)
  float nightVis = nightMask;
  float nightLampMask = nightVis * smoothstep(-1.0, 3.8, lz);
  vec3 toLamp = lampPos - worldPos;
  col += vec3(1.0, 0.62, 0.26)
    * (0.05 + pow(sat(dot(normalize(toLamp), R)), 54.0) * 1.45 + foam * 0.14)
    / (1.0 + dot(toLamp, toLamp) * 0.32) * nightLampMask;

  // Very subtle port/starboard maritime glint right next to hull strictly at dark night
  float navFade = nightVis * exp(-((lz - 0.4) * (lz - 0.4)) * 0.032);
  float portSide = smoothstep(0.5, -3.5, local.x) * exp(-max(0.0, -local.x - 2.6) * 0.36);
  float stbdSide = smoothstep(-0.5, 3.5, local.x) * exp(-max(0.0, local.x - 2.6) * 0.36);
  float navSpec = 0.20 + 0.90 * pow(sat(dot(N, normalize(vec3(-sign(local.x) * 0.4, 0.85, 0.1)))), 18.0);
  col += vec3(0.90, 0.18, 0.12) * portSide * navFade * navSpec * 0.065;
  col += vec3(0.12, 0.82, 0.38) * stbdSide * navFade * navSpec * 0.058;

  vec3 toCab = cabinGlowPos - worldPos;
  col += vec3(1.0, 0.66, 0.28)
    * (0.03 + pow(sat(dot(normalize(toCab), R)), 38.0) * 0.85)
    / (1.0 + dot(toCab, toCab) * 0.25) * nightVis;

  float bowBeam = exp(-ax * ax * 0.042) * smoothstep(-6.0, -14.0, lz) * exp(-max(0.0, -lz - 12.0) * 0.048) * nightVis * searchlightOn;
  col += vec3(0.90, 0.95, 1.0) * bowBeam * (0.09 + 0.26 * foam + 0.12 * crest);

  float mist = 1.0 - exp(-dist * (0.0020 + 0.0010 * (1.0 - crest)) * (1.0 - 0.32 * daylight));
  col = mix(col, hazeCol, mist);

  if (dawn > 0.001) {
    vec4 proj = mirrorVP * vec4(worldPos.x, 0.0, worldPos.z, 1.0);
    vec2 baseST = proj.xy / proj.w * 0.5 + 0.5;
    vec2 rip = vec2(slope.x * 0.014 + micro.x * 0.003, slope.y * 0.14 + harbourRip * 0.36 + calmWakeWave * 0.32);
    vec2 st = baseST + rip;
    vec2 lo = vec2(0.003);
    vec2 hi = vec2(0.997);
    vec4 s0 = texture2D(mirrorTex, clamp(st, lo, hi));
    vec4 s1 = texture2D(mirrorTex, clamp(st + vec2(0.001, 0.0038), lo, hi));
    vec4 s2 = texture2D(mirrorTex, clamp(st - vec2(0.001, 0.0038), lo, hi));
    vec4 s3 = texture2D(mirrorTex, clamp(st + vec2(0.002, 0.0076), lo, hi));
    vec4 s4 = texture2D(mirrorTex, clamp(st - vec2(0.002, 0.0076), lo, hi));
    vec4 refSample = 0.34 * s0 + 0.20 * (s1 + s2) + 0.13 * (s3 + s4);
    vec3 reflLin = pow(max(refSample.rgb, vec3(0.0)), vec3(0.47));
    float reflWeight = dawn * refSample.a * (0.44 + 0.44 * fresnel);
    col = mix(col, reflLin * vec3(0.84, 0.85, 0.89), reflWeight);
  }

  col += beamShaft(-V, dist);
  // Output true linear HDR to unified postFX pipeline (deep moody dark storm ocean + crisp HDR specular glints!)
  gl_FragColor = vec4(pow(max(col, vec3(0.0)), vec3(2.2)), 1.0);
}
`

export function createOcean(renderer, scene, skyUniforms) {
  const validation = verifyIFFT(renderer)
  if (!validation.pass) throw new Error('GPU IFFT verification failed: ' + JSON.stringify(validation))

  const windCfg = {
    windSpeed: 18,
    fetch: 38000,
    gamma: 2.9,
    swell: 0.35,
    directionDeg: -108,
    scale: 1.15,
    shortFade: 0.012,
    directionality: 0.94,
  }

  const cascades = [64, 9.2].map(
    (patchLength, i) =>
      new WaveCascade(renderer, {
        patchLength,
        resolution: 256,
        seed: 211 + i * 37,
        cutoffLow: (Math.PI * 2) / (i ? 1.15 : 8.1),
        cutoffHigh: (Math.PI * 2) / (i ? 0.08 : 1.151),
        gravity: 9.81,
        depth: 500,
        amplitude: 0.64,
        choppiness: 1.35,
        foamRecovery: 0.62,
        windSea: windCfg,
        crossSwell: { ...windCfg, scale: 0.36, directionDeg: -56 },
      }),
  )

  const mirrorTarget = new THREE.WebGLRenderTarget(1920, 1080, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  })
  const mirrorCam = new THREE.PerspectiveCamera()
  const mirrorClip = [new THREE.Plane(vec3(0, 1, 0), 0)]

  const WAKE_COUNT = 20
  const wakeTrail = Array.from({ length: WAKE_COUNT }, () => new THREE.Vector4(0, 0, 0, 10))
  let wakeAccum = 0

  function seedWakeTrail(state) {
    const sinY = Math.sin(state.yaw)
    const cosY = Math.cos(state.yaw)
    const spdNorm = Math.min(1.3, Math.abs(state.speed) / 8.8)
    for (let i = 0; i < WAKE_COUNT; i++) {
      const age = i * 0.22
      const back = 7.2 + age * Math.max(2.0, Math.abs(state.speed))
      wakeTrail[i].set(state.x + sinY * back, state.z + cosY * back, spdNorm, age)
    }
    wakeAccum = 0
  }

  const uniforms = {
    ...skyUniforms,
    foamTex: { value: buildFoamNoiseTexture() },
    vesselPos: { value: vec3() },
    lampPos: { value: vec3() },
    cabinGlowPos: { value: vec3() },
    invHullMat: { value: new THREE.Matrix4() },
    headingDir: { value: new THREE.Vector2() },
    vesselSpeed: { value: 0 },
    hullImpact: { value: 0 },
    searchlightOn: { value: 1 },
    wakeTrail: { value: wakeTrail },
    dispA: { value: null },
    dispB: { value: null },
    slopeA: { value: cascades[0].derivTarget.texture },
    slopeB: { value: cascades[1].derivTarget.texture },
    mirrorTex: { value: mirrorTarget.texture },
    mirrorVP: { value: new THREE.Matrix4() },
  }

  const stretch = (u) => {
    const v = u * 2 - 1
    return v * (28 + 54 * v * v + 435 * v ** 8)
  }

  const mesh = new THREE.Mesh(
    buildGrid(512, 512, (u, v) => [stretch(u), 0, stretch(v)]),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: OCEAN_VERT,
      fragmentShader: OCEAN_FRAG,
      side: THREE.DoubleSide,
    }),
  )
  mesh.frustumCulled = false
  scene.add(mesh)

  let lastT = -2

  let lastWaveT = -2

  function update(state, lightPoints, hullGroup) {
    uniforms.invHullMat.value.copy(hullGroup.matrixWorld).invert()
    const wt = state.waveTime ?? state.t
    const wdt = wt - lastWaveT
    const dt = state.t - lastT
    if (dt < 0 || dt > 0.35 || wdt < 0 || wdt > 0.8) {
      for (const c of cascades) {
        c.resetHistory()
        for (let k = 5; k > 0; k--) c.update(wt - k / 14, 1 / 14)
      }
      seedWakeTrail(state)
    }
    if (dt > 0 && dt <= 0.35) {
      const clampedDt = Math.min(0.1, dt)
      const clampedWdt = Math.min(0.16, Math.max(0.0005, wdt))
      for (const c of cascades) c.update(wt, clampedWdt)
      // Advance persistent world-space wake ages + physically advect wake points with live tidal Water Flow!
      const advX = (state.currentVx || 0) * 0.42 * clampedDt
      const advZ = (state.currentVz || 0) * 0.42 * clampedDt
      for (let i = 0; i < WAKE_COUNT; i++) {
        wakeTrail[i].x += advX
        wakeTrail[i].y += advZ
        wakeTrail[i].w += clampedDt
      }
      wakeAccum += clampedDt
      const sternX = state.x + Math.sin(state.yaw) * 7.2
      const sternZ = state.z + Math.cos(state.yaw) * 7.2
      const spdNorm = Math.min(1.3, Math.abs(state.speed) / 8.8)
      if (wakeAccum >= 0.20) {
        wakeAccum -= 0.20
        for (let i = WAKE_COUNT - 1; i > 0; i--) wakeTrail[i].copy(wakeTrail[i - 1])
      }
      wakeTrail[0].set(sternX, sternZ, spdNorm, 0)
    }
    lastT = state.t
    lastWaveT = wt

    uniforms.dispA.value = cascades[0].displacement
    uniforms.dispB.value = cascades[1].displacement
    uniforms.vesselPos.value.set(state.x, state.y, state.z)
    uniforms.headingDir.value.set(Math.sin(state.yaw), Math.cos(state.yaw))
    uniforms.lampPos.value.copy(lightPoints.deckLamp)
    uniforms.cabinGlowPos.value.copy(lightPoints.cabinGlow)
    uniforms.vesselSpeed.value = Math.abs(state.speed) / 8.8
    uniforms.hullImpact.value = state.impact
    uniforms.searchlightOn.value = state.searchlightOn ? 1 : 0
  }

  function renderReflection(cam, state, skyDome) {
    if (state.dawn <= 0.001) return
    mirrorCam.copy(cam)
    mirrorCam.position.y = -cam.position.y
    const up = vec3(0, 1, 0).applyQuaternion(cam.quaternion)
    mirrorCam.up.set(up.x, -up.y, up.z)
    const fwd = cam.getWorldDirection(vec3())
    fwd.y *= -1
    mirrorCam.lookAt(mirrorCam.position.clone().add(fwd))
    mirrorCam.updateMatrixWorld()
    uniforms.mirrorVP.value.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse)

    renderer.setRenderTarget(mirrorTarget)
    renderer.setClearAlpha(0)
    mesh.visible = false
    skyDome.visible = false
    renderer.clippingPlanes = mirrorClip
    renderer.shadowMap.autoUpdate = false
    renderer.render(scene, mirrorCam)
    renderer.clippingPlanes = []
    renderer.shadowMap.autoUpdate = true
    renderer.setClearAlpha(1)
    renderer.setRenderTarget(null)
    mesh.visible = true
    skyDome.visible = true
  }

  return { update, renderReflection, validation, uniforms }
}
