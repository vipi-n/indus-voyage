import * as THREE from 'three'
import { vec3, createRng, paintCanvas, textures, attach } from './common.js'
import { BEACON_POS, evalSolarCycle, stormWeather } from './navigation.js'

// Natural forked storm lightning bolt (triggers only during heavy night/overcast storms)
function makeBoltTexture(seed) {
  const rand = createRng(seed)
  return paintCanvas(1536, 1024, (ctx) => {
    ctx.globalCompositeOperation = 'lighter'
    function branch(x0, y0, dx, dy, width, depth) {
      let pts = [
        [x0, y0],
        [x0 + dx, y0 + dy],
      ]
      for (let iter = 0; iter < 8; iter++) {
        const next = []
        for (let i = 1; i < pts.length; i++) {
          const [ax, ay] = pts[i - 1]
          const [bx, by] = pts[i]
          const seg = Math.hypot(bx - ax, by - ay)
          next.push(
            [ax, ay],
            [(ax + bx) * 0.5 + (rand() - 0.5) * seg * 0.58, (ay + by) * 0.5 + (rand() - 0.5) * seg * 0.24],
          )
        }
        pts = [...next, pts[pts.length - 1]]
      }
      ctx.beginPath()
      for (let i = 0; i < pts.length; i++) {
        if (i === 0) ctx.moveTo(pts[i][0], pts[i][1])
        else ctx.lineTo(pts[i][0], pts[i][1])
      }
      const passes = [
        [26.0, 0.008],
        [9.5, 0.038],
        [3.2, 0.16],
        [1.25, 0.52],
        [0.68, 0.99],
      ]
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      for (const [mult, alpha] of passes) {
        ctx.lineWidth = width * mult
        ctx.strokeStyle = `rgba(235,244,255,${Math.min(1, (alpha * width) / 1.4)})`
        ctx.stroke()
      }
      if (depth > 0) {
        const count = depth === 2 ? 12 : 3
        for (let i = 0; i < count; i++) {
          const idx = Math.floor(22 + rand() * (pts.length - 48))
          const p = pts[idx]
          branch(
            p[0],
            p[1],
            (rand() - 0.5) * dy * 0.72,
            dy * (0.07 + rand() * 0.28),
            width * (0.26 + rand() * 0.2),
            depth - 1,
          )
        }
      }
    }
    branch(750 + (rand() - 0.5) * 90, 0, (rand() - 0.5) * 210, 1024, 1.55, 2)
  })
}

export const ATMOSPHERE_GLSL = `
uniform float time, waveTime, waterFlow, seaRoughness, flash, dawn, daylight, twilight, sunsetWarm;
uniform vec3 strikeDir, beamDir, beaconPos, sunDir, moonDir, hazeCol;
uniform sampler2D skyMap;

float sat(float x) { return clamp(x, 0.0, 1.0); }

float sHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float sNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(sHash(i), sHash(i + vec2(1.0, 0.0)), f.x),
    mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float cloudFbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 4; i++) {
    v += a * sNoise(p);
    p = p * 2.08 + vec2(13.7, -9.2);
    a *= 0.5;
  }
  return v;
}

vec3 evalSky(vec3 d) {
  float az = atan(d.x, -d.z) * 0.15915494;
  float el = max(0.0, d.y);
  vec2 uv = vec2(0.58 + az + time * 0.0014, 0.505 + asin(min(0.999, el)) * 0.44);
  float low = texture2D(skyMap, uv * vec2(1.0, 1.15) - vec2(time * 0.0024, 0.05)).g;
  float cloudTex = texture2D(skyMap, uv + vec2(low - 0.5) * 0.044).g;

  vec2 domeP = d.xz / (el + 0.18) * 1.18 + vec2(time * 0.016, -time * 0.010);
  float procCloud = cloudFbm(domeP);
  float scud = cloudFbm(domeP * 2.4 + vec2(time * 0.024, 2.7));
  float n = smoothstep(0.22, 0.84, cloudTex * 0.36 + low * 0.18 + procCloud * 0.50);
  float darkUnder = smoothstep(0.42, 0.88, cloudFbm(domeP * 1.75 + vec2(3.1, -1.8)) * 0.72 + scud * 0.34);

  float horizonBand = exp(-el * 6.8);
  float stormOvercast = smoothstep(0.45, 1.20, seaRoughness);

  // 1) Authentic Moonlit North Atlantic Night Sky (subtle silver moon glow + faint stars when calm + storm clouds!)
  vec3 diff = d - strikeDir;
  float anisoDist = length(vec3(diff.x * 0.72, diff.y * 2.15, diff.z * 0.72));
  float sheetGlow = exp(-anisoDist * 2.15) * (0.24 + 0.88 * n) * (1.0 - 0.48 * darkUnder);
  float moonDot = max(dot(d, moonDir), 0.0);
  vec3 night = vec3(0.018, 0.032, 0.058)
    + vec3(0.095, 0.128, 0.175) * n * (1.0 - 0.48 * darkUnder)
    + vec3(0.060, 0.088, 0.128) * horizonBand * (1.0 - 0.52 * n);
  // Natural moon halo & soft disk at night
  float moonVis = (1.0 - daylight) * (1.0 - stormOvercast * 0.75);
  night += vec3(0.62, 0.74, 0.90) * pow(moonDot, 16.0) * 0.14 * moonVis
    + vec3(0.88, 0.93, 1.0) * smoothstep(0.9994, 0.99985, moonDot) * 1.15 * moonVis;
  // Crisp delicate stars strictly high in clear night skies
  vec2 starCell = floor(d.xz / max(0.22, el + 0.08) * 145.0);
  float starRnd = sHash(starCell);
  float starMask = step(0.9955, starRnd) * smoothstep(0.18, 0.55, el) * (1.0 - n * 0.85) * (1.0 - stormOvercast) * (1.0 - daylight) * (1.0 - twilight);
  night += vec3(0.75, 0.84, 1.0) * starMask * (0.35 + 0.65 * fract(starRnd * 97.0));
  night += vec3(0.72, 0.82, 1.0) * flash * (0.032 + 0.16 * n + sheetGlow * 0.92);

  // 2) Continuous Daylight Sky (Morning -> Crisp Blue Noon -> Warm Golden Afternoon!)
  float sunDot = max(dot(d, sunDir), 0.0);
  vec3 clearZenith = mix(vec3(0.16, 0.42, 0.78), vec3(0.19, 0.38, 0.68), sunsetWarm * 0.45);
  vec3 clearHorizon = mix(vec3(0.68, 0.82, 0.93), vec3(0.82, 0.78, 0.74), sunsetWarm * 0.35);
  vec3 stormZenith = vec3(0.22, 0.31, 0.43);
  vec3 stormHorizon = vec3(0.50, 0.60, 0.70);
  vec3 dayGrad = mix(
    mix(clearZenith, stormZenith, stormOvercast * 0.70),
    mix(clearHorizon, stormHorizon, stormOvercast * 0.62),
    exp(-el * 3.0)
  );
  vec3 cloudBright = mix(vec3(0.96, 0.97, 0.99), vec3(0.74, 0.80, 0.86), stormOvercast * 0.72);
  vec3 cloudShadow = mix(vec3(0.46, 0.56, 0.68), vec3(0.26, 0.33, 0.42), stormOvercast * 0.78);
  float cloudCover = smoothstep(0.30 - 0.16 * stormOvercast, 0.86, n);
  vec3 dayCloud = mix(cloudShadow, cloudBright, 1.0 - 0.62 * darkUnder);
  vec3 daySky = mix(dayGrad, dayCloud, cloudCover * (0.48 + 0.36 * stormOvercast));

  // 3) Golden Sunrise & Crimson-Amber Sunset Twilight Sky!
  vec3 twiZenith = mix(vec3(0.14, 0.24, 0.44), vec3(0.16, 0.15, 0.34), sunsetWarm);
  vec3 twiHorizon = mix(vec3(0.96, 0.62, 0.40), vec3(0.98, 0.44, 0.22), sunsetWarm);
  vec3 twiSky = mix(twiZenith, twiHorizon, exp(-el * 4.0));
  vec3 twiCloudLit = mix(vec3(1.0, 0.74, 0.52), vec3(1.0, 0.52, 0.26), sunsetWarm);
  vec3 twiCloudDark = vec3(0.22, 0.20, 0.30);
  vec3 twiCloud = mix(twiCloudDark, twiCloudLit, (1.0 - 0.55 * darkUnder) * (0.45 + 0.55 * pow(sunDot, 2.0)));
  twiSky = mix(twiSky, twiCloud, cloudCover * (0.58 + 0.24 * stormOvercast));

  vec3 col = mix(night, daySky, daylight);
  col = mix(col, twiSky, twilight * (1.0 - stormOvercast * 0.35));

  // Continuous Radiant Solar Disk & Mie Atmospheric Glow across Sunrise -> Noon -> Afternoon -> Sunset!
  float sunAbove = smoothstep(-0.06, 0.08, sunDir.y);
  float sunVis = sunAbove * (1.0 - stormOvercast * 0.62);
  vec3 sunTint = mix(vec3(1.0, 0.96, 0.88), mix(vec3(1.0, 0.66, 0.38), vec3(1.0, 0.48, 0.22), sunsetWarm), twilight);
  col += sunTint * pow(sunDot, 6.0) * (0.20 + 0.36 * twilight) * sunVis
    + sunTint * pow(sunDot, 95.0) * (0.70 + 0.55 * twilight) * sunVis
    + mix(vec3(1.0, 0.98, 0.92), vec3(1.0, 0.82, 0.56), twilight) * smoothstep(0.9992, 0.99985, sunDot) * 1.95 * sunVis;
  col += vec3(0.84, 0.90, 1.0) * flash * 0.22 * stormOvercast * daylight;

  return col;
}

vec3 beamShaft(vec3 rd, float maxDist) {
  float nightMask = sat(1.0 - daylight * 1.15 - twilight * 0.45);
  if (nightMask <= 0.005) return vec3(0.0);
  vec3 oc = cameraPosition - beaconPos;
  float a = dot(oc, beamDir);
  float b = dot(rd, beamDir);
  float denom = max(0.0001, 1.0 - b * b);
  float t = clamp((a * b - dot(oc, rd)) / denom, 0.0, maxDist);
  float along = a + b * t;
  float radius = max(1.05, 1.05 + along * 0.058);
  float q = length(oc + rd * t - beamDir * along) / radius;
  float mistMod = 0.84 + 0.28 * sNoise(vec2(along * 0.08 - time * 1.1, rd.y * 14.0));
  float cone = (0.28 * exp(-q * q * 1.45) + 0.08 * exp(-q * q * 0.22))
    * smoothstep(0.0, 6.0, along)
    * exp(-max(along, 0.0) * 0.0045)
    * mistMod;

  float toLampDist = length(oc);
  float haloDot = dot(rd, normalize(-oc));
  float halo = 0.0;
  if (toLampDist < maxDist + 4.0) {
    halo = (pow(sat(haloDot), 760.0) * 0.80 + pow(sat(haloDot), 96.0) * 0.07)
      * exp(-toLampDist * 0.0024);
  }
  return vec3(1.0, 0.86, 0.58) * (cone + halo) * nightMask * min(1.0, t * 0.12 + 0.18);
}
`

export function createAtmosphere(scene, renderer) {
  const bolts = [29, 53, 73, 91, 113].map(makeBoltTexture)
  const uniforms = {
    skyMap: { value: textures.clouds },
    boltTex: { value: bolts[0] },
    time: { value: 0 },
    waveTime: { value: 0 },
    waterFlow: { value: 1.0 },
    seaRoughness: { value: 0.65 },
    dawn: { value: 0 },
    daylight: { value: 1 },
    twilight: { value: 0 },
    sunsetWarm: { value: 0 },
    flash: { value: 0 },
    strikeDir: { value: vec3() },
    sunDir: { value: vec3(0.4, 0.5, -0.7).normalize() },
    moonDir: { value: vec3(-0.34, 0.42, -0.84).normalize() },
    beaconPos: { value: vec3(...BEACON_POS) },
    beamDir: { value: vec3() },
    hazeCol: { value: vec3() },
  }

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(920, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms,
      vertexShader: `
        varying vec3 viewDir;
        void main() {
          viewDir = position;
          gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position, 1.0);
          gl_Position.z = gl_Position.w * 0.999999;
        }
      `,
      fragmentShader:
        ATMOSPHERE_GLSL +
        `
        uniform sampler2D boltTex;
        varying vec3 viewDir;
        void main() {
          vec3 d = normalize(viewDir);
          vec3 col = evalSky(d);
          float x = dot(d.xz, vec2(-strikeDir.z, strikeDir.x));
          vec2 uv = vec2(0.5 + x * 1.25, d.y * 1.95);
          float strikeAlign = smoothstep(0.55, 0.88, dot(d, strikeDir));
          float horizonFlash = exp(-length(vec2(x * 4.2, max(0.0, d.y) * 8.5))) * 0.48 * strikeAlign;
          col += vec3(0.84, 0.90, 1.0) * horizonFlash * flash;
          if (dot(d, strikeDir) > 0.68 && abs(x) < 0.42 && uv.y > 0.0 && uv.y < 1.0) {
            float edgeFade = smoothstep(0.42, 0.28, abs(x));
            float bolt = texture2D(boltTex, uv).a
              * (1.0 - smoothstep(0.52, 0.99, uv.y))
              * smoothstep(0.0, 0.018, uv.y)
              * edgeFade;
            col += vec3(0.88, 0.94, 1.0) * (bolt * 2.65) * flash;
          }
          col = mix(hazeCol, col, smoothstep(-0.015, 0.095, d.y));
          float dither = (sHash(gl_FragCoord.xy) - 0.5) / 255.0;
          vec3 finalCol = max(vec3(0.0), col + beamShaft(d, 880.0) + dither);
          gl_FragColor = vec4(pow(finalCol, vec3(2.2)), 1.0);
        }
      `,
    }),
  )
  dome.frustumCulled = false
  dome.renderOrder = 20
  scene.add(dome)

  scene.fog = new THREE.FogExp2(0x1a2433, 0.0018)

  const hemi = attach(scene, new THREE.HemisphereLight(0xaacbf4, 0x3b4d64, 1))
  const cliffFill = attach(scene, new THREE.DirectionalLight(0x88aad0, 1.0), 40, 65, 95)

  const key = attach(scene, new THREE.DirectionalLight(0xfff4e2, 1))
  scene.add(key.target)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 0.5, far: 78 })
  key.shadow.normalBias = 0.016
  key.shadow.bias = -0.00022

  const beaconLight = attach(scene, new THREE.DirectionalLight(0xffe1a6, 1), ...BEACON_POS)
  scene.add(beaconLight.target)

  const tempColorNight = new THREE.Color(0x94b8ea)
  const tempColorDay = new THREE.Color(0xfff5e4)
  const tempColorTwilight = new THREE.Color(0xff9c58)
  const tempHazeNight = vec3()
  const tempHazeDay = vec3()
  const tempHazeTwi = vec3()
  const tempKeyDir = vec3()
  const tempAim = vec3()

  function update(state) {
    const rough = state.seaRoughness ?? 0.65
    const solar = evalSolarCycle(state.sunHour ?? 15.2)
    const dl = solar.dayAmt
    const tw = solar.twilightAmt
    const sw = solar.isSunset
    const w = stormWeather(state.t, rough)
    const fl = w.flash * (1 - 0.62 * dl)

    uniforms.time.value = state.t
    uniforms.waveTime.value = state.waveTime ?? state.t
    uniforms.waterFlow.value = state.waterFlow ?? 1.0
    uniforms.seaRoughness.value = rough
    uniforms.dawn.value = 0
    uniforms.daylight.value = dl
    uniforms.twilight.value = tw
    uniforms.sunsetWarm.value = sw
    uniforms.flash.value = fl
    uniforms.boltTex.value = bolts[w.index % bolts.length]
    uniforms.strikeDir.value.set(Math.sin(w.bearing), 0.19, -Math.cos(w.bearing)).normalize()
    uniforms.sunDir.value.set(solar.sunDir[0], solar.sunDir[1], solar.sunDir[2])

    const sweepAngle = -1.32 + 0.56 * state.t
    const dist = Math.hypot(state.x - BEACON_POS[0], state.z - BEACON_POS[2])
    const bDir = uniforms.beamDir.value
      .set(Math.sin(sweepAngle), -28 / Math.max(78, dist), Math.cos(sweepAngle))
      .normalize()

    tempAim.set(state.x, state.y, state.z).sub(uniforms.beaconPos.value).normalize()
    beaconLight.target.position.set(state.x, state.y, state.z)
    beaconLight.intensity = 6.5 * Math.pow(Math.max(0, tempAim.dot(bDir)), 320) * Math.max(0, 1 - dl * 1.15 - tw * 0.45)

    const overcast = Math.min(1, Math.max(0, (rough - 0.42) / 0.85))
    tempHazeNight.set(0.085, 0.118, 0.168).addScaledVector(vec3(0.12, 0.15, 0.20), fl)
    tempHazeDay.set(0.64 - 0.14 * overcast, 0.76 - 0.15 * overcast, 0.86 - 0.15 * overcast)
    tempHazeTwi.set(0.84, 0.50 - 0.10 * sw, 0.36 - 0.08 * sw)

    uniforms.hazeCol.value.copy(tempHazeNight).lerp(tempHazeDay, dl).lerp(tempHazeTwi, tw * (1 - 0.35 * overcast))

    scene.fog.color.setRGB(
      uniforms.hazeCol.value.x,
      uniforms.hazeCol.value.y,
      uniforms.hazeCol.value.z,
      THREE.SRGBColorSpace,
    )
    scene.fog.density = (0.0012 + 0.0014 * Math.min(1.2, rough)) * (1 - 0.28 * dl)

    hemi.intensity = 0.92 + fl * 2.1 + dl * (1.85 - 0.45 * overcast) + tw * 0.85
    cliffFill.intensity = 0.78 + fl * 1.0 + dl * 0.95 + tw * 0.45

    // Smoothly track solar arc when above horizon, or crisp moonlight direction at night!
    tempKeyDir.copy(uniforms.moonDir.value).lerp(
      vec3(solar.sunDir[0], Math.max(0.14, solar.sunDir[1]), solar.sunDir[2]).normalize(),
      Math.min(1, dl + tw * 0.85),
    )
    key.target.position.set(state.x, state.y, state.z)
    key.position.copy(key.target.position).addScaledVector(tempKeyDir, 34)
    key.intensity = 1.15 + fl * 5.2 + dl * (3.15 - 0.90 * overcast) + tw * 1.95
    key.color.copy(tempColorNight).lerp(tempColorDay, dl).lerp(tempColorTwilight, tw * 0.92)

    renderer.toneMappingExposure = 1.04 - dl * 0.18 - tw * 0.12
  }

  return { uniforms, update, dome }
}
