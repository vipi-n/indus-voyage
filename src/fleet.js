import * as THREE from 'three'
import { vec3, attach, paintCanvas, buildGrid, textures } from './common.js'
import { sampleSeaHeight } from './navigation.js'

function makeFleetHullTex(hullHex, strakeHex, regCode) {
  return paintCanvas(512, 256, (ctx, w, h) => {
    ctx.fillStyle = strakeHex
    ctx.fillRect(0, 0, w, h * 0.28)
    ctx.fillStyle = hullHex
    ctx.fillRect(0, h * 0.28, w, h * 0.44)
    ctx.fillStyle = '#ddd6c8'
    ctx.fillRect(0, h * 0.7, w, 6)
    ctx.fillStyle = '#181a1f'
    ctx.fillRect(0, h * 0.72, w, h * 0.28)
    for (let i = 0; i < 65; i++) {
      ctx.fillStyle = `rgba(20,16,12,${0.08 + (i % 4) * 0.04})`
      ctx.fillRect((i * 23) % w, 10, 2.5 + (i % 4), 50 + (i % 90))
    }
    ctx.fillStyle = '#1a1e24'
    ctx.font = 'bold 26px "Helvetica Neue", Arial, sans-serif'
    ctx.fillText(regCode, w * 0.14, h * 0.19)
  })
}

function buildMooringRope(pA, pB, sag, mat) {
  const pts = []
  for (let i = 0; i <= 14; i++) {
    const u = i / 14
    const p = vec3().lerpVectors(pA, pB, u)
    p.y -= Math.sin(u * Math.PI) * sag
    pts.push(p)
  }
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.072, 7, false), mat)
}

export function createMooredFleet(scene, quayPilings) {
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0xb69f74, roughness: 0.86 })
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e2329, roughness: 0.48, metalness: 0.68 })
  const deckMat = new THREE.MeshStandardMaterial({ map: textures.timber, normalMap: textures.timberNorm, color: 0x9b8062, roughness: 0.44 })
  const mahoganyMat = new THREE.MeshStandardMaterial({ map: textures.timber, normalMap: textures.timberNorm, color: 0x6f3e22, roughness: 0.34 })
  const crateMat = new THREE.MeshStandardMaterial({ map: textures.timber, color: 0xa8865c, roughness: 0.62 })
  const canvasGreenMat = new THREE.MeshStandardMaterial({ color: 0x384d3f, roughness: 0.84, side: THREE.DoubleSide })
  const canvasTanMat = new THREE.MeshStandardMaterial({ color: 0x9c6e44, roughness: 0.86 })
  const cabinGlowMat = new THREE.MeshStandardMaterial({
    color: 0xeec078,
    emissive: 0xd68834,
    emissiveIntensity: 1.05,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  })
  const glassDarkMat = new THREE.MeshStandardMaterial({
    color: 0x172028,
    roughness: 0.18,
    metalness: 0.28,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  })
  const stayMat = new THREE.LineBasicMaterial({ color: 0x2b323b })

  // 6 genuinely distinct Nordic maritime craft (zero copy-pasted white boxes!)
  const vessels = [
    // Prominent foreground-right vessel right beside MV Solvik: rich dark-navy & mahogany working fishing cutter!
    {
      kind: 'cutter_fg',
      x: 15.2,
      z: -374,
      yaw: 0.06,
      len: 12.2,
      beam: 3.7,
      hull: '#1b3146',
      strake: '#c29346',
      cabinCol: '#693c21',
      reg: 'F-12-V',
      cabinZ: 1.5,
      cabinW: 2.15,
      cabinH: 1.75,
      lit: true,
    },
    // Traditional red Nordic sjark with green canvas aft canopy over hoops
    {
      kind: 'sjark',
      x: 15.6,
      z: -391,
      yaw: -0.04,
      len: 8.8,
      beam: 2.9,
      hull: '#7e251e',
      strake: '#cbc4b6',
      cabinCol: '#c6bfb2',
      reg: 'F-61-K',
      cabinZ: -1.4,
      cabinW: 1.7,
      cabinH: 1.55,
      lit: true,
    },
    // Tall twin-mast wooden fishing ketch with furled tan sail on boom
    {
      kind: 'ketch',
      x: 15.3,
      z: -408,
      yaw: 0.03,
      len: 12.4,
      beam: 3.55,
      hull: '#223b32',
      strake: '#b88332',
      cabinCol: '#5d3820',
      reg: 'N-84-B',
      cabinZ: 2.4,
      cabinW: 1.9,
      cabinH: 1.25,
      lit: false,
    },
    // Low sleek dark-hulled mahogany harbour pilot launch
    {
      kind: 'launch',
      x: 3.0,
      z: -418.8,
      yaw: Math.PI * 0.5 + 0.04,
      len: 9.4,
      beam: 2.9,
      hull: '#20252d',
      strake: '#8a2820',
      cabinCol: '#6b3b20',
      reg: 'T-309',
      cabinZ: -0.5,
      cabinW: 1.8,
      cabinH: 1.15,
      lit: true,
    },
    // Blue steel net-boat with crimson wheelhouse & yellow deck hydraulic crane
    {
      kind: 'netboat',
      x: -14.5,
      z: -418.6,
      yaw: Math.PI * 0.5 - 0.04,
      len: 11.2,
      beam: 3.45,
      hull: '#2a4864',
      strake: '#cfc8ba',
      cabinCol: '#7f2820',
      reg: 'F-204',
      cabinZ: -1.8,
      cabinW: 2.1,
      cabinH: 1.85,
      lit: false,
    },
    // Traditional open wooden Nordlandsbåt rowing skiff with high curved stems & stowed oars
    {
      kind: 'skiff',
      x: -30.5,
      z: -419.4,
      yaw: Math.PI * 0.5 + 0.06,
      len: 6.8,
      beam: 2.15,
      hull: '#5d3e27',
      strake: '#c09c62',
      cabinCol: '#d8d2c4',
      reg: 'F-09-S',
      cabinZ: 0,
      cabinW: 0,
      cabinH: 0,
      lit: false,
    },
  ]

  function nearestTwoPilings(worldPt) {
    return [...quayPilings].sort((a, b) => a.distanceToSquared(worldPt) - b.distanceToSquared(worldPt))
  }

  const instances = vessels.map((v, idx) => {
    const g = new THREE.Group()
    const halfL = v.len * 0.5
    const halfB = v.beam * 0.5

    const hullMat = new THREE.MeshStandardMaterial({
      map: makeFleetHullTex(v.hull, v.strake, v.reg),
      roughness: 0.4,
      metalness: 0.16,
      side: THREE.DoubleSide,
    })

    for (const side of [-1, 1]) {
      const sideGeo = buildGrid(24, 8, (u, w) => {
        const z = -halfL + u * v.len
        const bowT = Math.max(0, -z) / halfL
        const sternT = Math.max(0, z) / halfL
        const width = Math.max(0.0, halfB * (1 - bowT ** 2.05 - (v.kind === 'skiff' ? 0.95 : 0.22) * sternT ** 2.0))
        const sheer =
          (v.kind === 'skiff' ? 0.68 : 1.2) +
          (v.kind === 'skiff' ? 0.85 : 0.48) * bowT ** 1.8 +
          (v.kind === 'skiff' ? 0.72 : 0.14) * sternT ** 2
        const y = -0.62 + (sheer - -0.62) * w
        const bilge = Math.pow(Math.sin(w * Math.PI * 0.5), 0.56)
        return [side * width * bilge, y, z]
      })
      const m = new THREE.Mesh(sideGeo, hullMat)
      m.castShadow = true
      m.receiveShadow = true
      g.add(m)

      const railPts = []
      for (let i = 0; i <= 16; i++) {
        const z = -halfL + (i / 16) * v.len
        const bowT = Math.max(0, -z) / halfL
        const sternT = Math.max(0, z) / halfL
        const width = Math.max(0.0, halfB * (1 - bowT ** 2.05 - (v.kind === 'skiff' ? 0.95 : 0.22) * sternT ** 2.0))
        const sheer =
          (v.kind === 'skiff' ? 0.68 : 1.2) +
          (v.kind === 'skiff' ? 0.85 : 0.48) * bowT ** 1.8 +
          (v.kind === 'skiff' ? 0.72 : 0.14) * sternT ** 2
        railPts.push(vec3(side * width, sheer + 0.02, z))
      }
      g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 18, 0.05, 6, false), mahoganyMat))
    }

    const deckY = v.kind === 'skiff' ? 0.35 : 0.84
    const deckGeo = buildGrid(16, 6, (u, w) => {
      const z = -halfL * 0.96 + u * v.len * 0.96
      const bowT = Math.max(0, -z) / halfL
      const sternT = Math.max(0, z) / halfL
      const width = Math.max(0.0, (halfB - 0.08) * (1 - bowT ** 2.05 - (v.kind === 'skiff' ? 0.95 : 0.22) * sternT ** 2.0))
      return [(w * 2 - 1) * width, deckY, z]
    })
    g.add(new THREE.Mesh(deckGeo, deckMat))
    if (v.kind !== 'skiff') {
      attach(g, new THREE.Mesh(new THREE.BoxGeometry(halfB * 1.48, 1.65, 0.12), hullMat), 0, deckY - 0.35, halfL - 0.06)
    }

    if (v.kind === 'skiff') {
      for (const tz of [-1.2, 0.2, 1.5]) {
        attach(g, new THREE.Mesh(new THREE.BoxGeometry(halfB * 1.4, 0.07, 0.32), mahoganyMat), 0, 0.56, tz)
      }
      for (const s of [-1, 1]) {
        attach(g, new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 3.1, 6), mahoganyMat), s * 0.42, 0.66, 0.2, Math.PI * 0.5, 0.06 * s, 0)
      }
    } else {
      const cabMat =
        v.kind === 'cutter_fg' || v.kind === 'launch' || v.kind === 'ketch'
          ? mahoganyMat
          : new THREE.MeshStandardMaterial({ color: v.cabinCol, roughness: 0.5 })
      const cabD = v.kind === 'launch' ? v.cabinW * 1.75 : v.cabinW * 1.1
      const cab = new THREE.Mesh(new THREE.BoxGeometry(v.cabinW, v.cabinH, cabD), cabMat)
      cab.castShadow = true
      attach(g, cab, 0, deckY + v.cabinH * 0.5, v.cabinZ)
      // Overhanging dark roof cap + brass roof lantern/searchlight
      attach(g, new THREE.Mesh(new THREE.BoxGeometry(v.cabinW + 0.32, 0.12, cabD + 0.38), ironMat), 0, deckY + v.cabinH + 0.06, v.cabinZ)

      // Dark-framed multi-pane windows
      const winM = v.lit ? cabinGlowMat : glassDarkMat
      for (const s of [-1, 1]) {
        for (const wz of [-cabD * 0.25, cabD * 0.25]) {
          attach(g, new THREE.Mesh(new THREE.BoxGeometry(0.08, v.cabinH * 0.38, cabD * 0.38), ironMat), s * (v.cabinW * 0.5 + 0.03), deckY + v.cabinH * 0.66, v.cabinZ + wz)
          attach(g, new THREE.Mesh(new THREE.PlaneGeometry(cabD * 0.32, v.cabinH * 0.30), winM), s * (v.cabinW * 0.5 + 0.08), deckY + v.cabinH * 0.66, v.cabinZ + wz, 0, s * Math.PI * 0.5, 0)
        }
      }
      for (const wx of [-v.cabinW * 0.24, v.cabinW * 0.24]) {
        attach(g, new THREE.Mesh(new THREE.PlaneGeometry(v.cabinW * 0.32, v.cabinH * 0.30), winM), wx, deckY + v.cabinH * 0.66, v.cabinZ - cabD * 0.54, 0, Math.PI, 0)
      }

      // Boat-specific authentic architecture (each boat visually unique!)
      if (v.kind === 'cutter_fg') {
        // Wooden mainmast + angled wooden cargo boom + stays + deck hatch + stacked fish crates + coiled green trawl net!
        const mH = 5.6
        attach(g, new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.088, mH, 10), mahoganyMat), 0, deckY + mH * 0.5, -1.6)
        attach(g, new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 3.6, 8), mahoganyMat), 0, deckY + 2.35, -3.1, 1.15, 0, 0)
        attach(g, new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 2.2, 8), ironMat), 0, deckY + 4.3, -1.6, 0, 0, Math.PI * 0.5)
        for (const s of [-1, 1]) {
          g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([vec3(0, deckY + mH * 0.92, -1.6), vec3(s * halfB * 0.92, deckY + 0.5, -1.1)]), stayMat))
        }
        g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([vec3(0, deckY + mH * 0.94, -1.6), vec3(0, deckY + 0.9, -halfL * 0.92)]), stayMat))
        // Foredeck wooden fish crates, tarped hatch & folded green net
        attach(g, new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.44, 1.8), canvasGreenMat), 0, deckY + 0.22, -3.1)
        attach(g, new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.34, 0.52), crateMat), -0.85, deckY + 0.17, -0.4, 0, 0.2, 0)
        attach(g, new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.34, 0.5), crateMat), -0.82, deckY + 0.5, -0.38, 0, -0.1, 0)
        attach(g, new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 1), canvasGreenMat), 0.72, deckY + 0.28, 3.6).scale.set(1.2, 0.65, 1.3)
        // Lifebuoy hung on mahogany cabin flank
        attach(g, new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.068, 10, 18), new THREE.MeshStandardMaterial({ color: 0xc23424, roughness: 0.52 })), -v.cabinW * 0.53, deckY + 0.9, v.cabinZ, 0, Math.PI * 0.5, 0)
      } else if (v.kind === 'sjark') {
        // Curved olive-green canvas work canopy stretched over aft deck hoops + stacked traps!
        const canopyGeo = new THREE.CylinderGeometry(halfB * 0.78, halfB * 0.78, 2.4, 14, 1, true, 0, Math.PI)
        canopyGeo.rotateZ(Math.PI * 0.5)
        canopyGeo.rotateY(Math.PI * 0.5)
        attach(g, new THREE.Mesh(canopyGeo, canvasGreenMat), 0, deckY + 0.5, 1.8)
        attach(g, new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.06, 3.8, 8), mahoganyMat), 0, deckY + 1.9, -2.5)
        attach(g, new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.42, 0.6), crateMat), 0.4, deckY + 0.22, 3.2)
      } else if (v.kind === 'ketch') {
        // Twin tall varnished timber masts + furled tan-canvas boom sails + rigging shrouds!
        for (const [mz, mH, bLen] of [
          [-2.0, 6.8, 3.2],
          [1.6, 5.0, 2.2],
        ]) {
          attach(g, new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.08, mH, 10), mahoganyMat), 0, deckY + mH * 0.5, mz)
          attach(g, new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, bLen, 8), canvasTanMat), 0, deckY + 1.45, mz + bLen * 0.52, Math.PI * 0.5, 0, 0)
          for (const s of [-1, 1]) {
            g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([vec3(0, deckY + mH * 0.9, mz), vec3(s * halfB * 0.9, deckY + 0.45, mz + 0.4)]), stayMat))
          }
        }
      } else if (v.kind === 'netboat') {
        // Yellow articulated deck hydraulic crane + aft winch drum + radar mast
        const mH = 4.6
        attach(g, new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.075, mH, 8), cabMat), 0, deckY + v.cabinH + mH * 0.45, v.cabinZ)
        const craneMat = new THREE.MeshStandardMaterial({ color: 0xc28a26, roughness: 0.45, metalness: 0.3 })
        attach(g, new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.5, 8), craneMat), -0.75, deckY + 0.75, 1.5)
        attach(g, new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 2.4), craneMat), -0.75, deckY + 1.55, 2.4, -0.35, 0, 0)
        attach(g, new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.45, 12), ironMat), 0, deckY + 0.5, halfL - 2.1, 0, 0, Math.PI * 0.5)
      }
      attach(g, new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.95, 10), ironMat), 0.44, deckY + v.cabinH + 0.45, v.cabinZ + 0.35)
    }

    const fenderMat = new THREE.MeshStandardMaterial({ color: idx % 2 === 0 ? 0x202328 : 0xc6c0b6, roughness: 0.72 })
    for (const fz of [-halfL * 0.38, 0, halfL * 0.36]) {
      attach(g, new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.34, 6, 10), fenderMat), halfB * 0.98, 0.76, fz)
    }

    g.position.set(v.x, 0, v.z)
    g.rotation.y = v.yaw
    g.updateMatrixWorld(true)
    scene.add(g)

    const bowCleat = vec3(halfB * 0.48, deckY + 0.65, -halfL * 0.84).applyMatrix4(g.matrixWorld)
    const sternCleat = vec3(halfB * 0.48, deckY + 0.52, halfL * 0.84).applyMatrix4(g.matrixWorld)
    const bowPilings = nearestTwoPilings(bowCleat)
    const sternPilings = nearestTwoPilings(sternCleat)
    scene.add(buildMooringRope(bowCleat, bowPilings[0], 0.46, ropeMat))
    scene.add(buildMooringRope(sternCleat, sternPilings[0], 0.42, ropeMat))
    scene.add(buildMooringRope(bowCleat, sternPilings[0], 0.56, ropeMat))

    return { g, v, phase: idx * 1.17 }
  })

  function update(state) {
    const gentle = (1 - 0.84 * state.dawn) * (0.2 + 0.8 * (state.seaRoughness ?? 0.85))
    const wt = state.waveTime ?? state.t
    for (const item of instances) {
      const h = sampleSeaHeight(item.v.x, item.v.z, wt, state.dawn, state.seaRoughness ?? 0.85)
      item.g.position.y = h - 0.22 + Math.sin(wt * 1.05 + item.phase) * 0.03
      item.g.rotation.z = Math.sin(wt * 0.92 + item.phase) * 0.035 * gentle
      item.g.rotation.x = Math.cos(wt * 0.8 + item.phase) * 0.02 * gentle
    }
  }

  return { update }
}
