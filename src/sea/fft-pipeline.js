import * as THREE from 'three'

export const QUAD_VERTEX = `
  void main() {
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

export function createRT(size, { type = THREE.HalfFloatType, filter = THREE.NearestFilter } = {}) {
  const rt = new THREE.WebGLRenderTarget(size, size, {
    type,
    format: THREE.RGBAFormat,
    minFilter: filter,
    magFilter: filter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    depthBuffer: false,
    stencilBuffer: false,
  })
  rt.texture.generateMipmaps = false
  return rt
}

// Radix-2 Cooley-Tukey 2D inverse FFT executed in WebGL2 fragment passes.
export class GpuIFFT {
  constructor(renderer, size, { type = THREE.HalfFloatType } = {}) {
    this.renderer = renderer
    this.size = size
    this.stages = Math.log2(size)
    this.camera = new THREE.Camera()
    this.scene = new THREE.Scene()
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
    this.scene.add(this.quad)

    this.ping = createRT(size, { type })
    this.pong = createRT(size, { type })
    this.output = createRT(size, { type })

    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        srcTex: { value: null },
        stage: { value: 0 },
        axis: { value: 0 },
        passKind: { value: 0 },
      },
      defines: {
        LOG2_N: this.stages,
      },
      vertexShader: QUAD_VERTEX,
      fragmentShader: `
        precision highp float;
        precision highp int;
        uniform sampler2D srcTex;
        uniform int stage;
        uniform int axis;
        uniform int passKind;
        out vec4 fragColor;

        vec2 cmul(vec2 a, vec2 b) {
          return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
        }

        int bitRev(int v) {
          int outVal = 0;
          for (int i = 0; i < LOG2_N; i++) {
            outVal = (outVal << 1) | (v & 1);
            v >>= 1;
          }
          return outVal;
        }

        vec2 butterfly(vec2 a, vec2 b, float theta, bool sub) {
          vec2 w = vec2(cos(theta), sin(theta));
          vec2 wb = cmul(w, b);
          return sub ? a - wb : a + wb;
        }

        void main() {
          ivec2 p = ivec2(gl_FragCoord.xy);

          if (passKind == 0) {
            ivec2 src = p;
            if (axis == 0) src.x = bitRev(p.x);
            else src.y = bitRev(p.y);
            fragColor = texelFetch(srcTex, src, 0);
            return;
          }

          if (passKind == 1) {
            int coord = axis == 0 ? p.x : p.y;
            int span = 1 << (stage + 1);
            int halfSpan = span >> 1;
            int local = coord & (span - 1);
            int offset = local & (halfSpan - 1);
            int base = coord - local;
            ivec2 pA = p;
            ivec2 pB = p;
            if (axis == 0) {
              pA.x = base + offset;
              pB.x = base + offset + halfSpan;
            } else {
              pA.y = base + offset;
              pB.y = base + offset + halfSpan;
            }
            vec4 a = texelFetch(srcTex, pA, 0);
            vec4 b = texelFetch(srcTex, pB, 0);
            float theta = 6.28318530718 * float(offset) / float(span);
            bool sub = local >= halfSpan;
            fragColor = vec4(
              butterfly(a.xy, b.xy, theta, sub),
              butterfly(a.zw, b.zw, theta, sub)
            );
            return;
          }

          vec4 v = texelFetch(srcTex, p, 0);
          float signFlip = ((p.x + p.y) & 1) == 0 ? 1.0 : -1.0;
          fragColor = v * signFlip;
        }
      `,
    })
  }

  runPass(srcTex, dst, passKind, axis = 0, stage = 0) {
    this.material.uniforms.srcTex.value = srcTex
    this.material.uniforms.passKind.value = passKind
    this.material.uniforms.axis.value = axis
    this.material.uniforms.stage.value = stage
    this.quad.material = this.material
    this.renderer.setRenderTarget(dst)
    this.renderer.render(this.scene, this.camera)
  }

  transform(inputTex) {
    let src = inputTex
    let dst = this.ping

    this.runPass(src, dst, 0, 0)
    src = dst.texture
    dst = this.pong
    for (let s = 0; s < this.stages; s++) {
      this.runPass(src, dst, 1, 0, s)
      src = dst.texture
      dst = dst === this.ping ? this.pong : this.ping
    }

    this.runPass(src, dst, 0, 1)
    src = dst.texture
    dst = dst === this.ping ? this.pong : this.ping
    for (let s = 0; s < this.stages; s++) {
      this.runPass(src, dst, 1, 1, s)
      src = dst.texture
      dst = dst === this.ping ? this.pong : this.ping
    }

    this.runPass(src, this.output, 2)
    this.renderer.setRenderTarget(null)
    return this.output.texture
  }

  dispose() {
    this.material.dispose()
    this.quad.geometry.dispose()
    this.ping.dispose()
    this.pong.dispose()
    this.output.dispose()
  }
}

function makeImpulse(size, ix, iy) {
  const buf = new Float32Array(size * size * 4)
  buf[(iy * size + ix) * 4] = 1
  const tex = new THREE.DataTexture(buf, size, size, THREE.RGBAFormat, THREE.FloatType)
  tex.minFilter = THREE.NearestFilter
  tex.magFilter = THREE.NearestFilter
  tex.needsUpdate = true
  return tex
}

export function verifyIFFT(renderer, size = 16) {
  const fft = new GpuIFFT(renderer, size, { type: THREE.FloatType })
  const pixels = new Float32Array(size * size * 4)
  const mid = size / 2

  const dcTex = makeImpulse(size, mid, mid)
  fft.transform(dcTex)
  renderer.readRenderTargetPixels(fft.output, 0, 0, size, size, pixels)
  let dcErr = 0
  for (let i = 0; i < size * size; i++) {
    dcErr = Math.max(dcErr, Math.abs(pixels[i * 4] - 1), Math.abs(pixels[i * 4 + 1]))
  }
  dcTex.dispose()

  pixels.fill(0)
  const toneTex = makeImpulse(size, mid + 1, mid)
  fft.transform(toneTex)
  renderer.readRenderTargetPixels(fft.output, 0, 0, size, size, pixels)
  let toneErr = 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4
      const ang = (Math.PI * 2 * x) / size
      toneErr = Math.max(
        toneErr,
        Math.abs(pixels[idx] - Math.cos(ang)),
        Math.abs(pixels[idx + 1] - Math.sin(ang)),
      )
    }
  }
  toneTex.dispose()
  fft.dispose()
  renderer.setRenderTarget(null)

  return { pass: dcErr < 1e-3 && toneErr < 1e-3, dcErr, toneErr }
}
