// Ultra-minimal controls panel: unlabeled 24h sky progress bar, Water Flow slider, Waves slider & Reset
export function createGameUI(callbacks) {
  const sunSlider = document.getElementById('sunSlider')
  const flowSlider = document.getElementById('flowSlider')
  const flowReadout = document.getElementById('flowReadout')
  const flowMinus = document.getElementById('flowMinus')
  const flowPlus = document.getElementById('flowPlus')
  const roughSlider = document.getElementById('roughSlider')
  const roughReadout = document.getElementById('roughReadout')
  const settingsPanel = document.getElementById('settingsPanel')
  const panelToggle = document.getElementById('panelToggle')
  const btnAuto = document.getElementById('btnAuto')

  function setCollapsed(collapsed) {
    settingsPanel.classList.toggle('collapsed', collapsed)
    panelToggle.textContent = collapsed ? '⚙' : '⚙ ▴'
  }

  panelToggle.addEventListener('click', (e) => {
    e.stopPropagation()
    setCollapsed(!settingsPanel.classList.contains('collapsed'))
    panelToggle.blur()
  })

  function setSunHourValue(h) {
    const clamped = Math.max(0, Math.min(24, h))
    sunSlider.value = String(Math.round(clamped * 10))
    callbacks.onSunHour(clamped)
  }

  function setFlowValue(v) {
    const clamped = Math.max(0, Math.min(2.5, Math.round(v * 20) / 20))
    flowSlider.value = String(Math.round(clamped * 100))
    callbacks.onWaterFlow(clamped)
  }

  function setRoughValue(v) {
    const clamped = Math.max(0, Math.min(1.3, Math.round(v * 20) / 20))
    roughSlider.value = String(Math.round(clamped * 100))
    callbacks.onSeaRoughness(clamped)
  }

  sunSlider.addEventListener('input', () => setSunHourValue(Number(sunSlider.value) / 10))
  sunSlider.addEventListener('change', () => sunSlider.blur())

  flowSlider.addEventListener('input', () => setFlowValue(Number(flowSlider.value) / 100))
  flowSlider.addEventListener('change', () => flowSlider.blur())
  flowMinus.addEventListener('click', () => {
    setFlowValue(Number(flowSlider.value) / 100 - 0.25)
    flowMinus.blur()
  })
  flowPlus.addEventListener('click', () => {
    setFlowValue(Number(flowSlider.value) / 100 + 0.25)
    flowPlus.blur()
  })

  roughSlider.addEventListener('input', () => setRoughValue(Number(roughSlider.value) / 100))
  roughSlider.addEventListener('change', () => roughSlider.blur())

  btnAuto.addEventListener('click', () => {
    callbacks.onToggleAuto()
    btnAuto.blur()
  })
  document.getElementById('btnRestart').addEventListener('click', (e) => {
    callbacks.onRestart()
    e.currentTarget.blur()
  })

  function update(state) {
    if (document.activeElement !== sunSlider) {
      sunSlider.value = String(Math.round(state.sunHour * 10))
    }
    if (document.activeElement !== flowSlider) {
      flowSlider.value = String(Math.round(state.waterFlow * 100))
    }
    flowReadout.textContent = `${state.waterFlow.toFixed(1)}×`

    if (document.activeElement !== roughSlider) {
      roughSlider.value = String(Math.round(state.seaRoughness * 100))
    }
    roughReadout.textContent = `${Math.round(state.seaRoughness * 100)}%`
    btnAuto.classList.toggle('active', Boolean(state.autoCruise))
  }

  return { update }
}
