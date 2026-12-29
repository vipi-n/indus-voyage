import { BEACON_POS, stormWeather } from './navigation.js'

// Dynamic Web Audio Maritime Game Soundscape for MV Indus:
// - Adapts continuously to live Water Flow speed, Sea Roughness, vessel throttle/RPM, camera view, and harbour proximity
// - Playable Deep Brass Ship Air Horn (Space), Checkpoint Bell Chime, Distress Rescue Chord, Reef Impact Crunch & Docking Fanfare!
export function createAudioSystem(getState, getViewMode) {
  let ctx = null
  let muted = false
  let initialized = false

  let masterGain, compressor
  let windGain, windFiltA, windFiltB
  let rainGain, rainFilt
  let surfGain, surfFilt
  let cliffGain, cliffFilt
  let bowWashGain, bowWashFilt
  let harborLapGain, harborLapFilt, harborLapLfo
  let engineGain, engineOsc, engineHarm, engineSub, enginePulse, enginePulseDepth, engineFilt
  let whiteBuf = null
  let pinkBuf = null

  let lastLightningIdx = -1
  let lastFoghornCycle = -1
  let lastSlamTime = -10
  let lastGullTime = -10
  let lastBellTime = -10
  let resumeTimer = null

  function keepRunning() {
    if (!ctx || muted) return
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }
  }

  function makeStereoBuffers(audioCtx, seconds = 5) {
    const len = Math.floor(audioCtx.sampleRate * seconds)
    const wBuf = audioCtx.createBuffer(2, len, audioCtx.sampleRate)
    const pBuf = audioCtx.createBuffer(2, len, audioCtx.sampleRate)

    for (let ch = 0; ch < 2; ch++) {
      const wData = wBuf.getChannelData(ch)
      const pData = pBuf.getChannelData(ch)
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0
      let peak = 0.001
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1
        wData[i] = white * 0.85
        b0 = 0.99886 * b0 + white * 0.0555179
        b1 = 0.99332 * b1 + white * 0.0750759
        b2 = 0.96900 * b2 + white * 0.1538520
        b3 = 0.86650 * b3 + white * 0.3104856
        b4 = 0.55000 * b4 + white * 0.5329522
        b5 = -0.7616 * b5 - white * 0.0168980
        const pink = b0 + b1 + b2 + b3 + b4 + b5 + white * 0.5362
        pData[i] = pink
        if (Math.abs(pink) > peak) peak = Math.abs(pink)
      }
      const norm = 0.92 / peak
      for (let i = 0; i < len; i++) pData[i] *= norm
    }
    return { wBuf, pBuf }
  }

  function triggerThunder(delaySec, strength = 1, insideBridge = false) {
    if (!ctx || !pinkBuf || !whiteBuf || muted) return
    const t0 = ctx.currentTime + delaySec
    const damp = insideBridge ? 0.72 : 1.0

    const crackSrc = ctx.createBufferSource()
    crackSrc.buffer = whiteBuf
    const crackFilt = ctx.createBiquadFilter()
    crackFilt.type = 'bandpass'
    crackFilt.frequency.setValueAtTime(insideBridge ? 420 : 760, t0)
    crackFilt.frequency.exponentialRampToValueAtTime(95, t0 + 1.05)
    crackFilt.Q.value = 0.75
    const crackGain = ctx.createGain()
    crackGain.gain.setValueAtTime(0.0001, t0)
    crackGain.gain.linearRampToValueAtTime(0.44 * strength * damp, t0 + 0.035)
    crackGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.25)
    crackSrc.connect(crackFilt).connect(crackGain).connect(compressor)
    crackSrc.start(t0)
    crackSrc.stop(t0 + 1.3)

    const rumbleSrc = ctx.createBufferSource()
    rumbleSrc.buffer = pinkBuf
    rumbleSrc.loop = true
    const rumbleFilt = ctx.createBiquadFilter()
    rumbleFilt.type = 'lowpass'
    rumbleFilt.frequency.setValueAtTime(insideBridge ? 200 : 300, t0)
    rumbleFilt.frequency.exponentialRampToValueAtTime(64, t0 + 5.2)
    const rumbleGain = ctx.createGain()
    rumbleGain.gain.setValueAtTime(0.0001, t0)
    rumbleGain.gain.linearRampToValueAtTime(0.88 * strength, t0 + 0.18)
    rumbleGain.gain.exponentialRampToValueAtTime(0.32 * strength, t0 + 1.8)
    rumbleGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 5.4)
    rumbleSrc.connect(rumbleFilt).connect(rumbleGain).connect(compressor)
    rumbleSrc.start(t0)
    rumbleSrc.stop(t0 + 5.5)
  }

  function triggerWaveSlam(intensity, mode) {
    if (!ctx || !pinkBuf || !whiteBuf || muted) return
    const t0 = ctx.currentTime
    const isBow = mode === 'bowcam'
    const isBridge = mode === 'deck'
    const isHeli = mode === 'heli'
    const sprayScale = isBow ? 1.45 : isHeli ? 0.55 : isBridge ? 0.72 : 1.05
    const hullScale = isBridge ? 1.35 : isBow ? 1.25 : isHeli ? 0.45 : 1.0

    const splash = ctx.createBufferSource()
    splash.buffer = whiteBuf
    const spFilt = ctx.createBiquadFilter()
    spFilt.type = 'bandpass'
    spFilt.frequency.setValueAtTime((isBridge ? 360 : 620) + intensity * 420, t0)
    spFilt.frequency.exponentialRampToValueAtTime(190, t0 + 1.25)
    spFilt.Q.value = 0.62
    const spGain = ctx.createGain()
    spGain.gain.setValueAtTime(0.001, t0)
    spGain.gain.linearRampToValueAtTime(0.42 * intensity * sprayScale, t0 + 0.045)
    spGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.35)
    splash.connect(spFilt).connect(spGain).connect(compressor)
    splash.start(t0)
    splash.stop(t0 + 1.4)

    const thud = ctx.createOscillator()
    thud.type = 'sine'
    thud.frequency.setValueAtTime(84, t0)
    thud.frequency.exponentialRampToValueAtTime(34, t0 + 0.42)
    const thudGain = ctx.createGain()
    thudGain.gain.setValueAtTime(0.001, t0)
    thudGain.gain.linearRampToValueAtTime(0.44 * intensity * hullScale, t0 + 0.025)
    thudGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.48)
    thud.connect(thudGain).connect(compressor)
    thud.start(t0)
    thud.stop(t0 + 0.52)
  }

  // Playable Deep Brass Ship Air Horn (Space key!)
  function triggerShipHorn() {
    initAudio()
    if (!ctx || muted) return
    const t0 = ctx.currentTime
    // Authentic dual-chime North Atlantic steel trawler air horn (C3 + E3 brass harmonic!)
    for (const [freq, type, amp] of [
      [130.8, 'sawtooth', 0.22],
      [164.8, 'sawtooth', 0.16],
      [261.6, 'triangle', 0.10],
    ]) {
      const osc = ctx.createOscillator()
      osc.type = type
      osc.frequency.setValueAtTime(freq * 0.96, t0)
      osc.frequency.linearRampToValueAtTime(freq, t0 + 0.12)
      osc.frequency.setValueAtTime(freq, t0 + 1.25)
      osc.frequency.linearRampToValueAtTime(freq * 0.95, t0 + 1.85)
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 580
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t0)
      g.gain.linearRampToValueAtTime(amp, t0 + 0.12)
      g.gain.setValueAtTime(amp, t0 + 1.15)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.15)
      osc.connect(lp).connect(g).connect(compressor)
      osc.start(t0)
      osc.stop(t0 + 2.2)
    }
  }

  function triggerGateChime() {
    if (!ctx || muted) return
    const t0 = ctx.currentTime
    // Crisp brass ship's bell double chime
    for (let k = 0; k < 2; k++) {
      const st = t0 + k * 0.16
      for (const [f, a] of [
        [660, 0.16],
        [1320, 0.08],
        [1980, 0.04],
      ]) {
        const o = ctx.createOscillator()
        o.type = 'sine'
        o.frequency.value = f * (1 + k * 0.12)
        const g = ctx.createGain()
        g.gain.setValueAtTime(0.0001, st)
        g.gain.linearRampToValueAtTime(a, st + 0.01)
        g.gain.exponentialRampToValueAtTime(0.0001, st + 1.15)
        o.connect(g).connect(compressor)
        o.start(st)
        o.stop(st + 1.2)
      }
    }
  }

  function triggerRescueChime() {
    if (!ctx || muted) return
    const t0 = ctx.currentTime
    const notes = [523.25, 659.25, 783.99, 1046.5]
    notes.forEach((f, idx) => {
      const st = t0 + idx * 0.085
      const o = ctx.createOscillator()
      o.type = 'triangle'
      o.frequency.value = f
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, st)
      g.gain.linearRampToValueAtTime(0.14, st + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.95)
      o.connect(g).connect(compressor)
      o.start(st)
      o.stop(st + 1.0)
    })
  }

  function triggerRockHit(severity = 1) {
    if (!ctx || !whiteBuf || !pinkBuf || muted) return
    const t0 = ctx.currentTime
    const s = Math.max(0.4, Math.min(1.3, severity))

    // Metallic steel hull scrape + crunch
    const scrape = ctx.createBufferSource()
    scrape.buffer = whiteBuf
    const filt = ctx.createBiquadFilter()
    filt.type = 'bandpass'
    filt.frequency.setValueAtTime(920, t0)
    filt.frequency.exponentialRampToValueAtTime(160, t0 + 0.65)
    filt.Q.value = 1.4
    const sg = ctx.createGain()
    sg.gain.setValueAtTime(0.001, t0)
    sg.gain.linearRampToValueAtTime(0.55 * s, t0 + 0.02)
    sg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.72)
    scrape.connect(filt).connect(sg).connect(compressor)
    scrape.start(t0)
    scrape.stop(t0 + 0.76)

    // Heavy low keel impact thud
    const boom = ctx.createOscillator()
    boom.type = 'triangle'
    boom.frequency.setValueAtTime(115, t0)
    boom.frequency.exponentialRampToValueAtTime(32, t0 + 0.48)
    const bg = ctx.createGain()
    bg.gain.setValueAtTime(0.001, t0)
    bg.gain.linearRampToValueAtTime(0.62 * s, t0 + 0.015)
    bg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55)
    boom.connect(bg).connect(compressor)
    boom.start(t0)
    boom.stop(t0 + 0.58)
  }

  function triggerDockVictory() {
    if (!ctx || muted) return
    const t0 = ctx.currentTime
    const chord = [392.0, 493.88, 587.33, 783.99]
    chord.forEach((f, i) => {
      const st = t0 + i * 0.14
      const o = ctx.createOscillator()
      o.type = 'sine'
      o.frequency.value = f
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, st)
      g.gain.linearRampToValueAtTime(0.16, st + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, st + 2.4)
      o.connect(g).connect(compressor)
      o.start(st)
      o.stop(st + 2.5)
    })
  }

  function triggerFoghorn(proximity) {
    if (!ctx || muted) return
    const t0 = ctx.currentTime
    const o1 = ctx.createOscillator()
    const o2 = ctx.createOscillator()
    o1.type = 'sawtooth'
    o2.type = 'triangle'
    o1.frequency.setValueAtTime(148, t0)
    o1.frequency.setValueAtTime(148, t0 + 1.65)
    o1.frequency.linearRampToValueAtTime(106, t0 + 2.3)
    o2.frequency.setValueAtTime(296, t0)
    o2.frequency.setValueAtTime(296, t0 + 1.65)
    o2.frequency.linearRampToValueAtTime(212, t0 + 2.3)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 620
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.linearRampToValueAtTime(0.22 * proximity, t0 + 0.28)
    g.gain.setValueAtTime(0.22 * proximity, t0 + 1.85)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.95)
    o1.connect(lp)
    o2.connect(lp)
    lp.connect(g).connect(compressor)
    o1.start(t0)
    o2.start(t0)
    o1.stop(t0 + 3.0)
    o2.stop(t0 + 3.0)
  }

  function triggerDawnGull() {
    if (!ctx || muted) return
    const t0 = ctx.currentTime
    for (let k = 0; k < 2; k++) {
      const st = t0 + k * 0.42
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(1820 - k * 120, st)
      osc.frequency.exponentialRampToValueAtTime(2380 - k * 140, st + 0.13)
      osc.frequency.exponentialRampToValueAtTime(1480 - k * 80, st + 0.52)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, st)
      g.gain.linearRampToValueAtTime(0.04 * (1 - k * 0.25), st + 0.07)
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.58)
      osc.connect(g).connect(compressor)
      osc.start(st)
      osc.stop(st + 0.62)
    }
  }

  function tick() {
    if (!ctx) return
    const s = getState()
    const rough = s.seaRoughness ?? 0.85
    const flow = s.waterFlow ?? 1.0
    const storm = (1 - s.dawn) * Math.min(1.25, 0.12 + 0.88 * rough)
    const mode = getViewMode ? getViewMode() : 'chase'
    const isBridge = mode === 'deck'
    const isBow = mode === 'bowcam'
    const isHeli = mode === 'heli'
    const now = ctx.currentTime

    masterGain.gain.setTargetAtTime(muted ? 0.0001 : 0.88, now, 0.08)

    const distBeacon = Math.hypot(s.x - BEACON_POS[0], s.z - BEACON_POS[2])
    const cliffProx = Math.max(0, Math.min(1, 1 - (distBeacon - 38) / 145))
    const shelter = Math.max(0, Math.min(1, (-s.z - 295) / 68))
    const swellCrest = Math.max(0, Math.min(1, (s.y + 3.2) / 7.2))
    const speedNorm = Math.min(1.3, Math.abs(s.speed) / 8.0)

    const windPersp = isHeli ? 1.25 : isBridge ? 0.56 : isBow ? 1.05 : 1.0
    const rainPersp = isBridge ? 0.58 : isHeli ? 0.72 : 1.0
    const surfPersp = isBow ? 1.24 : isBridge ? 0.62 : isHeli ? 0.92 : 1.0
    const engPersp = isBridge ? 1.22 : isHeli ? 0.42 : isBow ? 0.85 : 1.0
    const flowScale = 0.55 + 0.45 * flow

    const gust = 0.74 + 0.28 * Math.sin(s.t * 0.48) + 0.18 * Math.sin(s.t * 1.27) + 0.22 * swellCrest
    windFiltA.frequency.setTargetAtTime((360 + 210 * gust) * (isBridge ? 0.68 : 1.0), now, 0.24)
    windFiltB.frequency.setTargetAtTime((740 + 340 * gust) * (isBridge ? 0.64 : isHeli ? 1.15 : 1.0), now, 0.24)
    windGain.gain.setTargetAtTime((0.30 * storm * (1 - shelter * 0.42) * gust + 0.025) * windPersp, now, 0.22)

    const rainAmt = Math.max(0, Math.min(1, (rough - 0.52) / 0.52))
    rainFilt.frequency.setTargetAtTime(isBridge ? 1480 : 3400, now, 0.18)
    rainGain.gain.setTargetAtTime(0.24 * rainAmt * (1 - shelter * 0.35) * rainPersp, now, 0.2)

    // Ocean surf roar scales smoothly with live Water Flow & Sea Roughness!
    surfFilt.frequency.setTargetAtTime(
      (210 + 320 * swellCrest * storm * flowScale + 75 * flow) * (isBridge ? 0.72 : 1.0),
      now,
      0.2,
    )
    surfGain.gain.setTargetAtTime(
      (0.42 * storm * flowScale * (0.68 + 0.42 * swellCrest) * (1 - shelter * 0.55) + 0.05 * flow) * surfPersp,
      now,
      0.2,
    )

    const cliffPulse = 0.72 + 0.36 * Math.sin(s.waveTime * 0.78) ** 2
    cliffFilt.frequency.setTargetAtTime(240 + 340 * cliffProx * cliffPulse, now, 0.25)
    cliffGain.gain.setTargetAtTime(0.40 * cliffProx * storm * flowScale * cliffPulse * (isBridge ? 0.68 : 1.0), now, 0.25)

    // Continuous rushing bow-wave & hull cutwater wash responds directly to vessel speed AND Water Flow!
    const bowEnergy = (speedNorm + 0.28 * flow) * (0.52 + 0.65 * s.wet) * (isBow ? 1.5 : isBridge ? 0.55 : isHeli ? 0.45 : 0.95)
    bowWashFilt.frequency.setTargetAtTime(480 + 560 * speedNorm + 240 * flow + 320 * s.impact, now, 0.16)
    bowWashGain.gain.setTargetAtTime(0.18 * bowEnergy * (0.35 + 0.65 * (1 - s.dawn)), now, 0.16)

    const calmHarbor = Math.max(s.dawn, shelter * 0.45, 1 - Math.min(1, rough * 1.4))
    harborLapFilt.frequency.setTargetAtTime(340 + 180 * calmHarbor, now, 0.3)
    harborLapGain.gain.setTargetAtTime(0.11 * calmHarbor * (isBridge ? 0.6 : 1.0), now, 0.3)

    // Responsive MV Indus 6-cylinder marine diesel engine reacts crisply to your manual throttle!
    const rpm = Math.abs(s.throttle)
    const baseHz = 46 + rpm * 44
    engineOsc.frequency.setTargetAtTime(baseHz, now, 0.08)
    engineHarm.frequency.setTargetAtTime(baseHz * 2.01, now, 0.08)
    engineSub.frequency.setTargetAtTime(baseHz * 0.5, now, 0.08)
    enginePulse.frequency.setTargetAtTime(4.2 + rpm * 8.2, now, 0.08)
    engineFilt.frequency.setTargetAtTime((isBridge ? 320 : 440) + rpm * 120, now, 0.12)
    engineGain.gain.setTargetAtTime((0.12 + rpm * 0.22) * engPersp, now, 0.12)

    const w = stormWeather(s.t, rough)
    if (w.index !== lastLightningIdx && w.age < 1.8 && w.flash > 0.15 && storm > 0.25) {
      lastLightningIdx = w.index
      const delay = Math.max(0.12, 0.78 + (w.index % 3) * 0.38 - w.age)
      triggerThunder(delay, Math.min(1.1, storm), isBridge)
    }

    if (s.impact > 0.38 && s.t - lastSlamTime > 1.35 && storm > 0.18) {
      lastSlamTime = s.t
      triggerWaveSlam(Math.min(1, s.impact) * Math.min(1.2, storm), mode)
    }

    const hornCycle = Math.floor(s.t / 15)
    if (hornCycle !== lastFoghornCycle && distBeacon < 275 && s.dawn < 0.45 && rough > 0.3) {
      lastFoghornCycle = hornCycle
      const prox = Math.max(0.32, 1 - distBeacon / 300)
      triggerFoghorn(prox)
    }

    if ((s.daylight ?? 0) > 0.45 && rough < 0.72 && distBeacon < 420 && s.t - lastGullTime > 10.0) {
      lastGullTime = s.t
      triggerDawnGull()
    }

    requestAnimationFrame(tick)
  }

  function initAudio() {
    if (initialized) {
      keepRunning()
      return
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    initialized = true
    ctx = new AudioCtx()
    keepRunning()
    if (!resumeTimer) {
      resumeTimer = setInterval(() => {
        if (ctx && ctx.state === 'running') {
          clearInterval(resumeTimer)
          resumeTimer = null
        } else {
          keepRunning()
        }
      }, 350)
    }

    const bufs = makeStereoBuffers(ctx, 5)
    whiteBuf = bufs.wBuf
    pinkBuf = bufs.pBuf

    compressor = ctx.createDynamicsCompressor()
    compressor.threshold.value = -12
    compressor.knee.value = 18
    compressor.ratio.value = 6
    compressor.attack.value = 0.008
    compressor.release.value = 0.22

    masterGain = ctx.createGain()
    masterGain.gain.value = muted ? 0.0001 : 0.88
    compressor.connect(masterGain).connect(ctx.destination)

    const surfSrc = ctx.createBufferSource()
    surfSrc.buffer = pinkBuf
    surfSrc.loop = true
    surfFilt = ctx.createBiquadFilter()
    surfFilt.type = 'lowpass'
    surfFilt.frequency.value = 420
    surfGain = ctx.createGain()
    surfGain.gain.value = 0.4
    surfSrc.connect(surfFilt).connect(surfGain).connect(compressor)
    surfSrc.start()

    const cliffSrc = ctx.createBufferSource()
    cliffSrc.buffer = pinkBuf
    cliffSrc.loop = true
    cliffFilt = ctx.createBiquadFilter()
    cliffFilt.type = 'bandpass'
    cliffFilt.frequency.value = 320
    cliffFilt.Q.value = 0.85
    cliffGain = ctx.createGain()
    cliffGain.gain.value = 0.0001
    cliffSrc.connect(cliffFilt).connect(cliffGain).connect(compressor)
    cliffSrc.start(0, 1.3)

    const windSrc = ctx.createBufferSource()
    windSrc.buffer = pinkBuf
    windSrc.loop = true
    windFiltA = ctx.createBiquadFilter()
    windFiltA.type = 'bandpass'
    windFiltA.frequency.value = 440
    windFiltA.Q.value = 1.9
    windFiltB = ctx.createBiquadFilter()
    windFiltB.type = 'bandpass'
    windFiltB.frequency.value = 880
    windFiltB.Q.value = 2.6
    windGain = ctx.createGain()
    windGain.gain.value = 0.28
    windSrc.connect(windFiltA).connect(windGain)
    windSrc.connect(windFiltB).connect(windGain)
    windGain.connect(compressor)
    windSrc.start(0, 2.1)

    const rainSrc = ctx.createBufferSource()
    rainSrc.buffer = whiteBuf
    rainSrc.loop = true
    rainFilt = ctx.createBiquadFilter()
    rainFilt.type = 'bandpass'
    rainFilt.frequency.value = 3300
    rainFilt.Q.value = 0.55
    rainGain = ctx.createGain()
    rainGain.gain.value = 0.2
    rainSrc.connect(rainFilt).connect(rainGain).connect(compressor)
    rainSrc.start()

    const bowSrc = ctx.createBufferSource()
    bowSrc.buffer = whiteBuf
    bowSrc.loop = true
    bowWashFilt = ctx.createBiquadFilter()
    bowWashFilt.type = 'bandpass'
    bowWashFilt.frequency.value = 780
    bowWashFilt.Q.value = 0.75
    bowWashGain = ctx.createGain()
    bowWashGain.gain.value = 0.14
    bowSrc.connect(bowWashFilt).connect(bowWashGain).connect(compressor)
    bowSrc.start(0, 0.8)

    const lapSrc = ctx.createBufferSource()
    lapSrc.buffer = pinkBuf
    lapSrc.loop = true
    harborLapFilt = ctx.createBiquadFilter()
    harborLapFilt.type = 'bandpass'
    harborLapFilt.frequency.value = 420
    harborLapFilt.Q.value = 1.8
    const lapMod = ctx.createGain()
    lapMod.gain.value = 0.6
    harborLapLfo = ctx.createOscillator()
    harborLapLfo.type = 'sine'
    harborLapLfo.frequency.value = 0.42
    const lapLfoAmt = ctx.createGain()
    lapLfoAmt.gain.value = 0.35
    harborLapLfo.connect(lapLfoAmt).connect(lapMod.gain)
    harborLapGain = ctx.createGain()
    harborLapGain.gain.value = 0.0001
    lapSrc.connect(harborLapFilt).connect(lapMod).connect(harborLapGain).connect(compressor)
    lapSrc.start(0, 3.0)
    harborLapLfo.start()

    engineOsc = ctx.createOscillator()
    engineOsc.type = 'sawtooth'
    engineOsc.frequency.value = 68
    engineHarm = ctx.createOscillator()
    engineHarm.type = 'triangle'
    engineHarm.frequency.value = 136
    engineSub = ctx.createOscillator()
    engineSub.type = 'sine'
    engineSub.frequency.value = 34
    engineFilt = ctx.createBiquadFilter()
    engineFilt.type = 'lowpass'
    engineFilt.frequency.value = 420
    engineFilt.Q.value = 1.7
    engineGain = ctx.createGain()
    engineGain.gain.value = 0.2
    const chugMod = ctx.createGain()
    chugMod.gain.value = 0.78
    enginePulse = ctx.createOscillator()
    enginePulse.type = 'sine'
    enginePulse.frequency.value = 8
    enginePulseDepth = ctx.createGain()
    enginePulseDepth.gain.value = 0.22
    enginePulse.connect(enginePulseDepth).connect(chugMod.gain)

    engineOsc.connect(engineFilt)
    engineHarm.connect(engineFilt)
    engineSub.connect(engineFilt)
    engineFilt.connect(chugMod).connect(engineGain).connect(compressor)
    engineOsc.start()
    engineHarm.start()
    engineSub.start()
    enginePulse.start()

    requestAnimationFrame(tick)
  }

  return {
    unlock: initAudio,
    triggerShipHorn,
    triggerGateChime,
    triggerRescueChime,
    triggerRockHit,
    triggerDockVictory,
  }
}
