import * as THREE from 'three'

// Ultra-fast WebGL2 HDR post-processing pipeline (keeps 60/120 fps rock-solid!):
// - 4x MSAA HalfFloat HDR scene render target (crisp anti-aliased edges + linear >1.0 light headroom)
// - Quarter-res 2-pass separable Gaussian selective bloom (glows ONLY bright lightning, lighthouse lens, nav lights, warm windows & dawn glints!)
// - Subtle rain-soaked camera lens droplets near frame margins during the storm (auto-clears at dawn!)
// - Narkowicz ACES Filmic tone mapping + sRGB encoding + cinematic lens vignette
export function createPostFX(renderer) {
  const quadScene = new THREE.Scene()
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const quadGeo = new THREE.PlaneGeometry(2, 2)

  let width = Math.max(1, renderer.domElement.width)
  let height = Math.max(1, renderer.domElement.height)

  const sceneRT = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    samples: 4,
  })
  const bloomA = new THREE.WebGLRenderTarget(Math.max(1, width >> 2), Math.max(1, height >> 2), {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  })
  const bloomB = new THREE.WebGLRenderTarget(Math.max(1, width >> 2), Math.max(1, height >> 2), {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  })

  const fullscreenVert = `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `

  // Pass 1: Extract bright HDR highlights (> 0.92 luma) + soft knee
  const brightMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tScene: { value: sceneRT.texture },
      uThreshold: { value: 0.95 },
    },
    vertexShader: fullscreenVert,
    fragmentShader: `
      uniform sampler2D tScene;
      uniform float uThreshold;
      varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tScene, vUv).rgb;
        float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float soft = smoothstep(uThreshold * 0.72, uThreshold * 1.45, lum);
        vec3 bright = c * soft * min(1.0, (lum - uThreshold * 0.55) / max(lum, 0.001));
        gl_FragColor = vec4(max(vec3(0.0), bright), 1.0);
      }
    `,
  })

  // Pass 2 & 3: Separable 9-tap Gaussian blur (horizontal then vertical)
  const blurMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tInput: { value: bloomA.texture },
      uDir: { value: new THREE.Vector2(1, 0) },
    },
    vertexShader: fullscreenVert,
    fragmentShader: `
      uniform sampler2D tInput;
      uniform vec2 uDir;
      varying vec2 vUv;
      void main() {
        vec3 sum = texture2D(tInput, vUv).rgb * 0.227027;
        sum += (texture2D(tInput, vUv + uDir * 1.384615).rgb + texture2D(tInput, vUv - uDir * 1.384615).rgb) * 0.316216;
        sum += (texture2D(tInput, vUv + uDir * 3.230769).rgb + texture2D(tInput, vUv - uDir * 3.230769).rgb) * 0.070270;
        gl_FragColor = vec4(sum, 1.0);
      }
    `,
  })

  // Pass 4: Final composite — selective HDR bloom + subtle storm wet lens droplets + ACES Filmic + sRGB + vignette
  const compositeMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tScene: { value: sceneRT.texture },
      tBloom: { value: bloomA.texture },
      uTime: { value: 0 },
      uDawn: { value: 0 },
      uFlash: { value: 0 },
      uWet: { value: 0 },
      uExposure: { value: 1.06 },
      uAspect: { value: width / height },
      uVignette: { value: 1.0 },
    },
    vertexShader: fullscreenVert,
    fragmentShader: `
      uniform sampler2D tScene;
      uniform sampler2D tBloom;
      uniform float uTime, uDawn, uFlash, uWet, uExposure, uAspect, uVignette;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      // Subtle glassy refractive rain beads tucked strictly near outer lens corners (ZERO flat grey O-rings!)
      vec3 rainLensOffset(vec2 uv, float t) {
        float edgeMask = smoothstep(0.48, 0.76, length((uv - 0.5) * vec2(1.15, 1.0)));
        if (edgeMask <= 0.001) return vec3(0.0);

        vec2 gv = uv * vec2(8.5 * uAspect, 6.2);
        vec2 id = floor(gv);
        float n = hash21(id);
        if (n < 0.72) return vec3(0.0);

        vec2 st = fract(gv) - 0.5;
        float speed = 0.05 + (n - 0.72) * 0.20;
        float slide = fract(t * speed + n * 17.0);
        float yOff = 0.38 - slide * 0.78 - 0.03 * sin(t * 2.2 + n * 31.0);
        float xOff = (hash21(id + 7.3) - 0.5) * 0.40 + sin(slide * 8.0 + n * 12.0) * 0.025;
        vec2 d = st - vec2(xOff, yOff);
        d.y *= 0.80;
        float r = 0.045 + 0.038 * fract(n * 19.3);
        float dist = length(d);
        float bead = smoothstep(r, r * 0.18, dist) * smoothstep(0.0, 0.16, slide) * smoothstep(1.0, 0.80, slide);
        // Tiny top-crescent specular catchlight only (no grey outline circle!)
        float catchlight = smoothstep(r * 0.65, 0.0, length(d - vec2(-r * 0.22, r * 0.28))) * bead;
        return vec3(d * bead * edgeMask * 0.16, catchlight * edgeMask);
      }

      vec3 acesFilm(vec3 x) {
        const float a = 2.51;
        const float b = 0.03;
        const float c = 2.43;
        const float d = 0.59;
        const float e = 0.14;
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
      }

      void main() {
        float stormLens = (1.0 - uDawn) * (0.48 + 0.52 * uWet);
        vec3 drop = stormLens > 0.01 ? rainLensOffset(vUv, uTime) * stormLens : vec3(0.0);
        vec2 sampleUv = clamp(vUv - drop.xy, vec2(0.002), vec2(0.998));

        vec3 hdr = texture2D(tScene, sampleUv).rgb;
        vec3 bloom = texture2D(tBloom, sampleUv).rgb;

        // Selective optical bloom halo ONLY on genuine HDR emissives (>1.05 linear: lightning, lighthouse, nav lights, warm windows!)
        vec3 col = hdr + bloom * (0.38 + 0.18 * uFlash + 0.10 * uDawn);

        // Tiny bright specular catchlight on outer refractive lens beads
        col += vec3(0.75, 0.86, 1.0) * drop.z * (0.14 + 0.65 * uFlash);

        // Exposure + ACES Filmic tone mapping
        col *= uExposure;
        col = acesFilm(col);

        // Subtle optical lens vignette
        float vig = 1.0 - smoothstep(0.56, 1.18, length((vUv - 0.5) * vec2(1.22, 1.0))) * 0.36 * uVignette;
        col *= vig;

        // Single clean Linear -> sRGB output encoding
        col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })

  const quadMesh = new THREE.Mesh(quadGeo, compositeMat)
  quadScene.add(quadMesh)

  function setSize(w, h) {
    const pxW = Math.max(1, Math.round(w))
    const pxH = Math.max(1, Math.round(h))
    if (pxW === width && pxH === height) return
    width = pxW
    height = pxH
    sceneRT.setSize(width, height)
    bloomA.setSize(Math.max(1, width >> 2), Math.max(1, height >> 2))
    bloomB.setSize(Math.max(1, width >> 2), Math.max(1, height >> 2))
    compositeMat.uniforms.uAspect.value = width / height
  }

  function render(scene, camera, state, flash = 0, showVignette = true) {
    const prevToneMapping = renderer.toneMapping
    renderer.toneMapping = THREE.NoToneMapping

    // 1. Render main 3D scene into 4x MSAA HDR target
    renderer.setRenderTarget(sceneRT)
    renderer.render(scene, camera)

    // 2. Extract selective bright emissives -> bloomA (quarter-res; higher threshold in daylight keeps bright clouds crisp!)
    quadMesh.material = brightMat
    brightMat.uniforms.uThreshold.value = 0.95 + (state.daylight ?? 0) * 0.70
    renderer.setRenderTarget(bloomA)
    renderer.render(quadScene, quadCam)

    // 3. Horizontal Gaussian blur: bloomA -> bloomB
    quadMesh.material = blurMat
    blurMat.uniforms.tInput.value = bloomA.texture
    blurMat.uniforms.uDir.value.set(1.6 / bloomA.width, 0)
    renderer.setRenderTarget(bloomB)
    renderer.render(quadScene, quadCam)

    // 4. Vertical Gaussian blur: bloomB -> bloomA
    blurMat.uniforms.tInput.value = bloomB.texture
    blurMat.uniforms.uDir.value.set(0, 1.6 / bloomA.height)
    renderer.setRenderTarget(bloomA)
    renderer.render(quadScene, quadCam)

    // 5. Final composite + wet storm lens droplets + ACES Filmic -> default screen framebuffer
    quadMesh.material = compositeMat
    compositeMat.uniforms.uTime.value = state.t
    compositeMat.uniforms.uDawn.value = state.dawn
    compositeMat.uniforms.uFlash.value = flash
    const stormWetGate = Math.max(0, Math.min(1, ((state.seaRoughness ?? 0.85) - 0.18) / 0.5))
    compositeMat.uniforms.uWet.value = state.wet * stormWetGate
    compositeMat.uniforms.uExposure.value = renderer.toneMappingExposure || 1.06
    compositeMat.uniforms.uVignette.value = showVignette ? 1.0 : 0.0
    renderer.setRenderTarget(null)
    renderer.render(quadScene, quadCam)

    renderer.toneMapping = prevToneMapping
  }

  return { setSize, render }
}
