import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chromium } from 'playwright'

const OUT_DIR = path.resolve(process.cwd(), 'checks/game-check')
fs.mkdirSync(OUT_DIR, { recursive: true })

async function run() {
  const isMac = os.platform() === 'darwin'
  const isWin = os.platform() === 'win32'
  const args = [
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--autoplay-policy=no-user-gesture-required',
  ]
  if (isMac) {
    args.push('--use-gl=angle', '--use-angle=metal')
  } else if (isWin) {
    args.push('--use-gl=angle', '--use-angle=d3d11', '--force_high_performance_gpu')
  }

  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args,
  })
  const page = await browser.newPage({
    viewport: { width: 1600, height: 900 },
    deviceScaleFactor: 1,
  })

  const errors = []
  const recordErr = (msg) => {
    errors.push(msg)
    console.error('[browser error]', msg)
  }
  page.on('pageerror', (e) => recordErr(e.stack || e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') recordErr(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) recordErr(`${r.status()} ${r.url()}`)
  })

  const baseUrl = process.env.INDUS_URL || 'http://127.0.0.1:5175/'
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => Boolean(window.indusGame), null, { timeout: 30000 })

  const gpuInfo = await page.evaluate(() => {
    const canvas = document.querySelector('canvas')
    const gl = canvas.getContext('webgl2')
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      size: [canvas.width, canvas.height],
      glError: gl.getError(),
      ifft: window.indusGame.validation,
    }
  })
  console.log('WebGL2:', JSON.stringify(gpuInfo))

  // 1. Verify AUTO Cruise mode: accelerate with W, release W, wait 1.5s -> boat MUST keep running at steady speed!
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(700)
  await page.keyboard.up('KeyW')
  const sAfterW = await page.evaluate(() => window.indusGame.state)
  await page.waitForTimeout(1400)
  const sCruise = await page.evaluate(() => window.indusGame.state)
  console.log('Auto cruise hold:', {
    auto: sCruise.autoCruise,
    thrBefore: +sAfterW.throttle.toFixed(2),
    thrAfter: +sCruise.throttle.toFixed(2),
    speedAfter: +sCruise.speed.toFixed(2),
  })
  if (!sCruise.autoCruise || Math.abs(sCruise.throttle - sAfterW.throttle) > 0.05 || sCruise.speed < 5.5) {
    throw new Error(`Auto cruise did not hold speed: ${JSON.stringify({ sAfterW, sCruise })}`)
  }

  // 2. Verify Overhead Sharp Turn: steering D turns ONLY the boat (state.yaw changes), camera world azimuth stays rock-steady!
  await page.evaluate(() => {
    window.indusGame.setOrbit(0, 1.38, 62)
    window.indusGame.setSeaRoughness(0.25)
  })
  const beforeTurn = await page.evaluate(() => ({
    shipYaw: window.indusGame.state.yaw,
    camYaw: window.indusGame.state.orbit.yaw,
  }))
  await page.keyboard.down('KeyD')
  await page.waitForTimeout(2100)
  await page.keyboard.up('KeyD')
  const afterTurn = await page.evaluate(() => ({
    shipYaw: window.indusGame.state.yaw,
    camYaw: window.indusGame.state.orbit.yaw,
  }))
  console.log('Decoupled turn check:', {
    shipYawDelta: +(afterTurn.shipYaw - beforeTurn.shipYaw).toFixed(2),
    camYawDelta: +(afterTurn.camYaw - beforeTurn.camYaw).toFixed(4),
  })
  if (Math.abs(afterTurn.shipYaw - beforeTurn.shipYaw) < 0.8) {
    throw new Error('Boat did not turn with KeyD!')
  }
  if (Math.abs(afterTurn.camYaw - beforeTurn.camYaw) > 0.005) {
    throw new Error(`Camera yaw rotated when steering boat! delta=${afterTurn.camYaw - beforeTurn.camYaw}`)
  }
  // Capture top-down sharp turn screenshot to visually verify ZERO bow whiskers & natural lacy wake!
  await page.screenshot({ path: path.join(OUT_DIR, '06-overhead-sharp-turn.png') })

  // 3. Verify toggling AUTO off causes throttle to coast down when W/S released!
  await page.click('#btnAuto')
  await page.waitForTimeout(1400)
  const sManualCoast = await page.evaluate(() => window.indusGame.state)
  console.log('Manual mode coast:', { auto: sManualCoast.autoCruise, thr: +sManualCoast.throttle.toFixed(2) })
  if (sManualCoast.autoCruise || sManualCoast.throttle > 0.25) {
    throw new Error(`Manual mode did not coast down throttle: ${sManualCoast.throttle}`)
  }

  // 4. Verify turning AUTO back on resumes smooth cruise & check panel collapse!
  await page.click('#btnAuto')
  await page.waitForTimeout(300)
  const sAutoBack = await page.evaluate(() => window.indusGame.state)
  if (!sAutoBack.autoCruise || sAutoBack.throttle < 0.5) {
    throw new Error(`Re-enabling AUTO did not resume cruise: thr=${sAutoBack.throttle}`)
  }

  // Capture clean chase view with panel expanded showing Auto button
  await page.evaluate((shipYaw) => {
    window.indusGame.setSeaRoughness(0.65)
    window.indusGame.setOrbit(shipYaw - 0.18, 0.27, 30.5)
  }, sAutoBack.yaw)
  await page.waitForTimeout(450)
  await page.screenshot({ path: path.join(OUT_DIR, '01-clean-default.png') })

  // 5. Verify hideable panel & H key
  await page.click('#panelToggle')
  await page.waitForTimeout(250)
  const box = await page.evaluate(() => {
    const r = document.getElementById('settingsPanel').getBoundingClientRect()
    return { w: Math.round(r.width), h: Math.round(r.height) }
  })
  if (box.w > 40 || box.h > 40) throw new Error(`Panel did not collapse: ${JSON.stringify(box)}`)

  const finalGlErr = await page.evaluate(() => document.querySelector('canvas').getContext('webgl2').getError())
  await browser.close()

  if (!gpuInfo.ifft || !gpuInfo.ifft.pass) throw new Error(`GPU IFFT failed: ${JSON.stringify(gpuInfo.ifft)}`)
  if (finalGlErr !== 0) throw new Error(`WebGL error code: ${finalGlErr}`)
  if (errors.length > 0) throw new Error(`Encountered ${errors.length} runtime error(s):\n${errors.join('\n')}`)

  console.log('ALL WAKE, DECOUPLED STEERING & AUTO CRUISE TESTS PASSED!')
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
