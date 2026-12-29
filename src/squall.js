import * as THREE from 'three'
import { createRng } from './common.js'
import { BEACON_POS } from './navigation.js'
import { SWELL_GLSL } from './sea/water.js'

// Photorealistic multi-layer maritime water splashes & squall FX for MV Indus:
// - Ragged wind-sheared liquid bow-wave sheets (natural ocean-lit torn foam & frothy water curtains)
// - Ultra-fine glistening micro-droplet spray arcs (true ballistic g = 9.81 m/s^2, ZERO polka-dot snowballs!)
// - Trailing fine wind-whipped spindrift mist veil breaking off the crests
// - Continuous turbulent stern propeller boil & transom quarter splash when running under power
// - Thin liquid deck scupper runoff + slanted storm rain + rolling sea mist + coastal cliff surf + diesel exhaust
export function createSquall(scene, vesselRoot, skyUniforms, ocean) {
  const rand = createRng(521)
  const uniforms = {
    ...skyUniforms,
    burst: { value: 0 },
    wash: { value: 0 },
    pace: { value: 0 },
    bowSub: { value: 0.4 },
    propPower: { value: 0.8 },
    invHullMat: ocean.uniforms.invHullMat,
    heightMap: ocean.uniforms.dispA,
    noiseMap: ocean.uniforms.foamTex,
    viewportH: { value: 1080 },
  }

  function addSystem(parent, count, vertBody, fragBody, asLines = false, minPx = 3.0) {
    const geo = new THREE.BufferGeometry()
    const pos = []
    const uv = []
    for (let i = 0; i < count; i++) {
      const rx = rand()
      const ry = rand()
      const rz = rand()
      const rw = rand()
      pos.push(rx, ry, rz)
      uv.push(rw, 0)
      if (asLines) {
        pos.push(rx, ry, rz)
        uv.push(rw, 1)
      }
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))

    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader:
        SWELL_GLSL +
        `
        uniform float flash, daylight, twilight, sunsetWarm, burst, wash, pace, bowSub, propPower, viewportH;
        uniform mat4 invHullMat;
        uniform sampler2D heightMap;
        varying vec4 vCol;
        varying float vRot;
        void main() {
          vec3 s = position;
          float k = uv.x;
          vRot = k * 6.28318;
          float pSize = 0.01;
          vec3 pos = vec3(0.0);
          // Natural ocean spray lighting across 24 hours (cool slate night -> warm rose/gold sunrise & sunset -> crisp white noon!)
          vec3 twiSpray = mix(vec3(0.95, 0.74, 0.58), vec3(0.96, 0.62, 0.44), sunsetWarm);
          vec3 sprayTint = mix(mix(vec3(0.46, 0.55, 0.65), vec3(0.90, 0.94, 0.98), daylight), twiSpray, twilight * 0.72)
            + flash * 0.34 * (1.0 - 0.5 * daylight);
          ${vertBody}
          vec4 mv = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(pSize * viewportH / max(0.1, -mv.z), ${minPx.toFixed(1)}, 240.0);
        }
      `,
      fragmentShader: `
        varying vec4 vCol;
        varying float vRot;
        uniform sampler2D noiseMap;
        void main() {
          vec4 col = vCol;
          if (col.a <= 0.003) discard;
          ${fragBody}
          // Output true linear RGB to unified HDR postFX buffer so spray/rain stay rich & natural in night storms!
          col.rgb = pow(max(col.rgb, vec3(0.0)), vec3(2.2));
          gl_FragColor = col;
        }
      `,
    })
    const obj = asLines ? new THREE.LineSegments(geo, mat) : new THREE.Points(geo, mat)
    obj.frustumCulled = false
    parent.add(obj)
  }

  // Soft wispy mist & spindrift cloud sprite
  const mistPuff = `
    vec2 q = gl_PointCoord - 0.5;
    float r2 = dot(q, q);
    float rad = 1.0 - smoothstep(0.01, 0.24, r2);
    float cs = cos(vRot), sn = sin(vRot);
    vec2 rf = mat2(cs, sn, -sn, cs) * q;
    float m = texture2D(noiseMap, rf * 0.65 + vRot).r * 0.62 + texture2D(noiseMap, 2.3 * rf - vRot * 0.5).r * 0.56;
    col.a *= rad * rad * smoothstep(0.36, 0.88, m);
  `

  // Organic torn liquid seawater sheet (multi-scale lacy foam webs & dark-wet water cores — ZERO flat fog or polka dots!)
  const liquidSheet = `
    vec2 q = gl_PointCoord - 0.5;
    float cs = cos(vRot), sn = sin(vRot);
    vec2 rf = mat2(cs, sn, -sn, cs) * q;
    vec2 el = vec2(rf.x * 1.38, rf.y * 0.90);
    float rad = 1.0 - smoothstep(0.01, 0.24, dot(el, el));
    float f1 = texture2D(noiseMap, rf * 0.82 + vRot).r;
    float f2 = texture2D(noiseMap, rf * 2.85 - vRot * 0.7).r;
    float f3 = texture2D(noiseMap, rf * 6.4 + vRot * 1.3).g;
    float cell = f1 * 0.48 + f2 * 0.42 + f3 * 0.28;
    // Ragged organic seawater splash tear with lacy fine holes
    float mask = rad * rad * smoothstep(0.38, 0.80, cell);
    if (mask < 0.008) discard;
    float crestLight = smoothstep(0.56, 0.92, cell);
    // Darker wet-seawater translucent shadow transitioning into crisp sky-lit white foam ridges!
    col.rgb = mix(col.rgb * vec3(0.56, 0.72, 0.78), col.rgb * 1.24, crestLight);
    col.a *= mask;
  `

  // Ultra-fine delicate shattered liquid droplets & wet micro-spray (organic irregular grain, NEVER big polka dots!)
  const fineSpray = `
    vec2 q = gl_PointCoord - 0.5;
    float r2 = dot(q, q);
    float rad = 1.0 - smoothstep(0.0, 0.23, r2);
    float cs = cos(vRot), sn = sin(vRot);
    vec2 rf = mat2(cs, sn, -sn, cs) * q;
    float nFine = texture2D(noiseMap, rf * 3.8 + vRot).g * texture2D(noiseMap, rf * 1.6 - vRot).r;
    float droplets = rad * smoothstep(0.22, 0.56, nFine);
    if (droplets < 0.015) discard;
    col.rgb *= (0.95 + 0.35 * droplets);
    col.a *= droplets;
  `

  // 1. Heavy wind-driven storm gale rain streaks (culled cleanly inside MV Indus's lower deckhouse & upper bridge!)
  addSystem(
    scene,
    26000,
    `
      vec3 wind = vec3(13.5 + k * 4.5, -23.5 - k * 6.0, 7.6);
      pos = mod(s * vec3(48.0, 28.0, 48.0) + wind * time - cameraPosition, vec3(48.0, 28.0, 48.0))
        - vec3(24.0, 14.0, 24.0) + cameraPosition;
      vec3 hp = (invHullMat * vec4(pos, 1.0)).xyz;
      float inLower = step(-1.05, hp.z) * step(hp.z, 3.15) * step(abs(hp.x), 1.98) * step(1.0, hp.y) * step(hp.y, 3.4);
      float inBridge = step(-0.65, hp.z) * step(hp.z, 2.35) * step(abs(hp.x), 1.78) * step(3.1, hp.y) * step(hp.y, 5.7);
      float insideCabin = max(inLower, inBridge);
      float d = distance(cameraPosition, pos);
      pos += wind * (uv.y - 0.5) * (0.010 + 0.014 * k);
      float rainMask = smoothstep(0.55, 1.05, seaRoughness);
      vCol = vec4(sprayTint * (1.08 + 0.25 * flash), (1.0 - insideCabin) * rainMask * smoothstep(2.0, 4.2, d) * (1.0 - smoothstep(10.0, 24.0, d)) * (0.032 + k * 0.13) * (0.25 + 0.75 * uv.y));
    `,
    '',
    true,
  )

  // 2A. Dense curved liquid bow-wave curl & cutwater fan sheets hugging MV Indus's flared steel prow!
  addSystem(
    vesselRoot,
    5200,
    `
      float runMask = smoothstep(0.06, 0.30, pace);
      float age = fract(k + time * (1.28 + 0.62 * s.z));
      float side = s.x > 0.44 ? 1.0 : -1.0;
      float flowBoost = 0.65 + 0.55 * waterFlow;
      float stormMul = (1.0 - 0.64 * dawn) * (0.25 + 0.75 * seaRoughness);
      float energy = runMask * flowBoost * (0.46 + 0.68 * pace + burst * 1.45 * stormMul);
      float t = age * 0.80;
      float z0 = -8.70 + pow(s.z, 1.35) * 5.6;
      float bowT = clamp(-z0 / 9.0, 0.0, 1.0);
      float sternT = clamp(z0 / 7.8, 0.0, 1.0);
      float outerHullX = 2.96 * max(0.0, 1.0 - pow(bowT, 2.08) - 0.18 * pow(sternT, 2.05)) * (1.0 + 0.16 * bowT);
      // Launch right from live bow waterline height + flared outward curl + exact gravity (9.81 m/s^2)!
      float y0 = clamp(0.18 + bowSub * 0.55, -0.15, 1.25);
      float vx0 = side * (1.8 + pace * 1.9 + s.y * 2.1);
      float vy0 = 2.2 + pace * 1.7 + burst * (2.0 + s.y * 1.8) * stormMul + s.y * 1.0;
      float vz0 = 3.2 + 5.6 * pace;
      float x = side * (outerHullX + 0.14) + vx0 * t + 1.1 * t * t * stormMul;
      float y = y0 + vy0 * t - 4.905 * t * t;
      float z = z0 + vz0 * t + 1.2 * t * t * stormMul;
      pos = vec3(x, y, z);
      float hFade = smoothstep(-0.45, 0.12, y) * (1.0 - smoothstep(2.9, 4.4, y));
      float inCab = step(-1.05, z) * step(z, 3.2) * step(abs(x), 2.15);
      pSize = 0.24 + age * (0.68 + 0.52 * s.y);
      vCol = vec4(sprayTint * 1.04, (1.0 - inCab) * hFade * 0.24 * energy * (1.0 - age) * smoothstep(0.0, 0.09, age));
    `,
    liquidSheet,
  )

  // 2B. Fine high-velocity ballistic water-droplet spray fanning delicately out from the bow curl!
  addSystem(
    vesselRoot,
    4200,
    `
      float runMask = smoothstep(0.08, 0.32, pace);
      float age = fract(k + time * (1.32 + 0.68 * s.y));
      float side = s.x > 0.46 ? 1.0 : -1.0;
      float stormMul = 1.0 - 0.65 * dawn;
      float energy = runMask * (0.48 + 0.65 * pace + burst * 1.55 * stormMul);
      float t = age * 0.86;
      float z0 = -8.65 + pow(s.z, 1.25) * 6.8;
      float bowT = clamp(-z0 / 9.0, 0.0, 1.0);
      float sternT = clamp(z0 / 7.8, 0.0, 1.0);
      float outerHullX = 2.96 * max(0.0, 1.0 - pow(bowT, 2.08) - 0.18 * pow(sternT, 2.05)) * (1.0 + 0.16 * bowT);
      float y0 = clamp(0.24 + bowSub * 0.50, -0.10, 1.35);
      float vx0 = side * (2.8 + pace * 2.6 + s.y * 3.8);
      float vy0 = 3.2 + pace * 2.1 + burst * (2.6 + s.y * 2.2) * stormMul + s.y * 1.5;
      float vz0 = 2.6 + 5.2 * pace;
      float x = side * (outerHullX + 0.26) + vx0 * t + 2.0 * t * t * stormMul;
      float y = y0 + vy0 * t - 4.905 * t * t;
      float z = z0 + vz0 * t + 1.6 * t * t * stormMul;
      pos = vec3(x, y, z);
      float hFade = smoothstep(-0.35, 0.15, y) * (1.0 - smoothstep(3.3, 4.8, y));
      float inCab = step(-1.05, z) * step(z, 3.2) * step(abs(x), 2.15);
      // Fine delicate micro-droplet shatter clusters (pure sunlit/moonlit seawater, zero artificial tint!)
      pSize = 0.16 + age * (0.34 + 0.26 * s.y);
      vCol = vec4(sprayTint * 1.10, (1.0 - inCab) * hFade * 0.28 * energy * (1.0 - age) * smoothstep(0.0, 0.08, age));
    `,
    fineSpray,
    false,
    2.2,
  )

  // 2C. Fine wind-whipped airborne sea-spray mist breaking off the bow curl and drifting aft in the gale!
  addSystem(
    vesselRoot,
    2400,
    `
      float age = fract(k + time * (0.86 + 0.38 * s.z));
      float side = s.x > 0.42 ? 1.0 : -1.0;
      float energy = (0.32 + 0.48 * pace + burst * 1.35) * (1.0 - dawn);
      float t = age * 1.05;
      float z0 = -8.60 + s.z * 4.2;
      float bowT = clamp(-z0 / 9.0, 0.0, 1.0);
      float sternT = clamp(z0 / 7.8, 0.0, 1.0);
      float outerHullX = 2.96 * max(0.0, 1.0 - pow(bowT, 2.08) - 0.18 * pow(sternT, 2.05)) * (1.0 + 0.16 * bowT);
      float vx0 = side * (2.1 + s.y * 3.4);
      float vy0 = 3.0 + energy * (1.5 + s.y * 1.3);
      float vz0 = 2.8 + 5.2 * pace;
      float x = side * (outerHullX + 0.42) + vx0 * t + 2.8 * t * t;
      float y = 0.60 + vy0 * t - 3.9 * t * t;
      float z = z0 + vz0 * t + 2.4 * t * t;
      pos = vec3(x, y, z);
      float hFade = smoothstep(-0.25, 0.45, y) * (1.0 - smoothstep(3.0, 4.6, y));
      float inCab = step(-1.05, z) * step(z, 3.2) * step(abs(x), 2.15);
      pSize = 0.48 + age * (1.25 + 0.85 * s.y);
      vCol = vec4(sprayTint * 1.02, (1.0 - inCab) * hFade * 0.14 * energy * (1.0 - age) * smoothstep(0.12, 0.38, age));
    `,
    mistPuff,
  )

  // 2D. Continuous turbulent stern propeller boil & foaming transom wake splash (NO 3-finger lines!)
  addSystem(
    vesselRoot,
    2600,
    `
      float drive = smoothstep(0.08, 0.35, pace) * (0.45 + 0.55 * propPower);
      float age = fract(k + time * (1.35 + 0.65 * s.z));
      float t = age * 0.82;
      // Continuous organic fan spanning the full broad transom (-2.4..+2.4 m) & turbulent lateral spread!
      float uSpan = (s.x - 0.5) * 2.0;
      float x0 = uSpan * 2.35 + (s.y - 0.5) * 0.65;
      float z0 = 7.75 + s.z * 2.2;
      float vx0 = uSpan * (1.8 + 1.6 * pace) + (s.y - 0.5) * 2.8;
      float vy0 = (1.6 + 1.5 * pace + 1.1 * s.y) * (1.0 - 0.45 * dawn);
      float vz0 = 2.8 + 5.8 * pace + (s.y - 0.5) * 1.8;
      pos = vec3(x0 + vx0 * t + 0.7 * t * t * (1.0 - dawn), 0.08 + vy0 * t - 4.905 * t * t, z0 + vz0 * t);
      float hFade = smoothstep(-0.45, 0.02, pos.y) * (1.0 - smoothstep(1.8, 2.9, pos.y));
      vec3 sternWarm = mix(sprayTint * 1.05, vec3(0.92, 0.74, 0.54), (1.0 - dawn) * 0.34 * (1.0 - age));
      pSize = 0.35 + age * (1.05 + 0.65 * s.y);
      vCol = vec4(sternWarm, hFade * 0.24 * drive * (1.0 - age) * smoothstep(0.0, 0.12, age));
    `,
    liquidSheet,
  )

  // 3. Ballistic (g = 9.81 m/s^2) liquid deck scupper runoff streams hugging MV Indus's hull sides
  addSystem(
    vesselRoot,
    1400,
    `
      float age = fract(k + time * (1.48 + s.y));
      float side = sign(s.x - 0.5);
      float t = age * 0.62;
      float z0 = (floor(s.z * 9.0) - 4.0) * 1.4 + (s.y - 0.5) * 0.45;
      float bowT = clamp(-z0 / 9.0, 0.0, 1.0);
      float sternT = clamp(z0 / 7.8, 0.0, 1.0);
      float halfW = 2.96 * max(0.0, 1.0 - pow(bowT, 2.08) - 0.18 * pow(sternT, 2.05)) * (1.0 + 0.12 * bowT);
      pos = vec3(side * (halfW + 0.18 + 1.05 * t) + 0.60 * t * t, 1.44 + 0.28 * t - 4.905 * t * t, z0 + 1.8 * t);
      pSize = 0.14 + 0.26 * age;
      vCol = vec4(sprayTint * 1.05, 0.22 * (0.45 + wash) * (1.0 - age) * (1.0 - dawn));
    `,
    liquidSheet,
  )

  // 4. Wind-torn spindrift & driving storm squall veils blowing visibly off breaking 6-8m wave crests!
  addSystem(
    scene,
    11500,
    `
      float t = fract(k + time * 0.68);
      vec2 q = mod(s.xy * 136.0 - cameraPosition.xz, 136.0) - 68.0 + cameraPosition.xz;
      vec3 w = evalSwell(q);
      float h = w.x + texture2D(heightMap, q / 64.0).y;
      float crestMask = smoothstep(1.35, 3.3, h);
      pos = vec3(q.x, h - 0.10, q.y) + vec3(4.8, s.z * 2.15, 5.4) * t;
      pSize = (1.65 + s.z * 3.4) * (0.52 + t);
      float nearFade = smoothstep(4.5, 11.0, distance(pos, cameraPosition)) * (1.0 - smoothstep(44.0, 68.0, distance(pos, cameraPosition)));
      float spinMask = (1.0 - dawn) * smoothstep(0.22, 0.75, seaRoughness) * (0.6 + 0.4 * waterFlow);
      vCol = vec4(sprayTint, spinMask * 0.25 * crestMask * nearFade * (1.0 - t) * smoothstep(0.0, 0.15, t));
    `,
    mistPuff,
  )

  // 5. Rolling low-altitude ocean storm mist / rain squall banks drifting rapidly across the sea (fillrate-friendly!)
  addSystem(
    scene,
    280,
    `
      float driftT = fract(k + time * 0.14);
      vec2 q = mod(s.xy * 190.0 + vec2(time * 9.5, time * 5.2) - cameraPosition.xz, 190.0) - 95.0 + cameraPosition.xz;
      vec3 w = evalSwell(q);
      pos = vec3(q.x, w.x + 2.4 + s.z * 7.0, q.y);
      float d = distance(pos, cameraPosition);
      float distFade = smoothstep(20.0, 40.0, d) * (1.0 - smoothstep(68.0, 95.0, d));
      vec3 mistCol = vec3(0.32, 0.40, 0.50) + flash * vec3(0.34, 0.42, 0.54);
      pSize = 6.5 + s.z * 8.0;
      vCol = vec4(mistCol, (1.0 - dawn) * 0.14 * distFade * sin(driftT * 3.14159));
    `,
    mistPuff,
  )

  // 6. Explosive coastal breaker surf plumes wrapping the entire basalt headland & eastern cliff faces!
  addSystem(
    scene,
    13000,
    `
      float t = fract(time * (0.50 + 0.15 * s.z) + k);
      float a = s.x * 6.283185;
      vec2 center = s.y < 0.52 ? vec2(${BEACON_POS[0].toFixed(1)} + 4.5, ${BEACON_POS[2].toFixed(1)} + 1.5) : vec2(86.0, -256.0);
      vec2 radXZ = s.y < 0.52 ? vec2(32.5, 37.5) : vec2(40.5, 49.0);
      float swellPulse = 0.55 + 1.45 * pow(0.5 + 0.5 * sin(a * 7.0 - time * 1.25), 2.0);
      float slam = pow(0.5 + 0.5 * sin(a * 5.0 + time * 2.1), 4.0);
      vec2 ring = center + vec2(cos(a), sin(a)) * radXZ * (0.90 + 0.14 * fract(s.y * 5.0) + 0.04 * sin(a * 9.0));
      pos = vec3(ring.x, (swellPulse + slam * 6.4) * (0.06 + 0.94 * s.z * s.z) * 4.0 * t * (1.0 - t) - 0.55, ring.y)
        + vec3(0.8 + t * 2.3, 0.35 * t, 2.6) * t;
      vec3 surfWhite = vec3(0.72, 0.80, 0.88) + flash * 0.32;
      pSize = (0.75 + 2.2 * t) * (0.45 + 0.65 * k);
      vCol = vec4(surfWhite, (1.0 - dawn) * 0.32 * (1.0 - t) * smoothstep(0.0, 0.14, t) * (0.58 + slam));
    `,
    mistPuff,
  )

  // 7. Organic turbulent buoyant diesel exhaust vapour curling naturally from MV Indus's funnel stack!
  addSystem(
    vesselRoot,
    220,
    `
      float age = fract(k + time * (0.48 + 0.14 * pace));
      float t = age * 1.9;
      float windDrift = 1.0 - 0.72 * dawn;
      float spread = 0.22 + 1.35 * age * age;
      float swirlX = (s.x - 0.5) * spread + sin(t * 3.2 + k * 19.0) * 0.45 * age;
      float swirlY = (s.y - 0.5) * spread * 0.75;
      float swirlZ = (s.z - 0.5) * spread + cos(t * 2.7 + k * 13.0) * 0.45 * age;
      float x = 1.04 + swirlX + t * (2.2 * windDrift);
      float y = 7.64 + swirlY + t * (1.45 + 1.15 * (1.0 - windDrift)) - 0.18 * t * t;
      float z = 1.77 + swirlZ + t * (1.4 + 3.4 * pace);
      pos = vec3(x, y, z);
      vec3 smokeCol = vec3(0.22, 0.26, 0.32) + flash * vec3(0.28, 0.34, 0.42) + dawn * vec3(0.32, 0.24, 0.18);
      pSize = 0.65 + age * 3.6;
      vCol = vec4(smokeCol, (0.065 + 0.065 * pace) * (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.14, age));
    `,
    mistPuff,
  )

  // 8. Soft drifting harbour village chimney woodsmoke rising into the crisp Nordic dawn air!
  addSystem(
    scene,
    210,
    `
      float age = fract(k + time * 0.18);
      float t = age * 5.2;
      float pick = floor(s.x * 3.0);
      // Exact world chimney coordinates of 3 rorbuer cottages along the waterfront & cove head
      vec3 base = pick < 0.5 ? vec3(29.8, 12.6, -369.0) : pick < 1.5 ? vec3(31.2, 15.2, -405.5) : vec3(-16.8, 14.5, -432.2);
      float drift = 1.0 - 0.55 * dawn;
      vec3 swirl = vec3(
        (s.y - 0.5) * (0.25 + 1.2 * age) + sin(t * 1.2 + k * 14.0) * 0.45 * age,
        0.0,
        (s.z - 0.5) * (0.25 + 1.2 * age) + cos(t * 1.0 + k * 11.0) * 0.45 * age
      );
      pos = base + swirl + vec3(t * (1.2 + 1.6 * drift), t * (1.45 + 0.65 * dawn), t * 0.65 * drift);
      vec3 woodSmoke = mix(vec3(0.28, 0.32, 0.38), vec3(0.86, 0.74, 0.66), dawn);
      pSize = 0.55 + age * 3.2;
      vCol = vec4(woodSmoke, (0.04 + 0.13 * dawn) * (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.18, age));
    `,
    mistPuff,
  )

  return function updateSquall(state, viewportHeight) {
    uniforms.burst.value = state.impact
    uniforms.wash.value = state.wet
    uniforms.pace.value = Math.max(0, state.speed) / 9.0
    uniforms.bowSub.value = state.bowSubmerge || 0
    uniforms.propPower.value = Math.abs(state.throttle)
    uniforms.viewportH.value = viewportHeight
  }
}
