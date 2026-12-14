'use strict'

// Dibuja lo que CSS no puede hacer bien: estrellas, lluvia y nieve en un solo canvas.
// Si no hay nada que animar (por ejemplo, un día despejado) el bucle se detiene solo.
;(() => {
  const scene = document.getElementById('scene')
  const canvas = document.getElementById('fx')
  const flashEl = scene.querySelector('.flash')
  const ctx = canvas.getContext('2d')
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const TAU = Math.PI * 2

  const state = { sky: 'clear', isDay: true, code: 0, wind: 0 }
  let W = 0
  let H = 0
  let stars = []
  let rain = []
  let snow = []
  let shooting = null
  let starAlpha = 0
  let starTarget = 0
  let nextShoot = 0
  let clock = 0
  let slant = 0.08
  let builtKey = ''
  let running = false
  let rafId = 0
  let last = 0
  let lightningTimer = 0

  const rand = (a, b) => a + Math.random() * (b - a)
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

  // Intensidad según el código del clima: 1 leve, 2 moderada, 3 fuerte
  const LEVELS = {
    51: 1, 56: 1, 61: 1, 66: 1, 80: 1, 71: 1, 77: 1, 85: 1,
    53: 2, 57: 2, 63: 2, 67: 2, 81: 2, 73: 2,
    55: 3, 65: 3, 82: 3, 75: 3, 86: 3, 95: 3, 96: 3, 99: 3,
  }
  const levelOf = (code) => LEVELS[code] ?? 2
  const areaFactor = () => clamp((W * H) / (1280 * 720), 0.5, 1.8)
  const spawnX = () => rand(-slant * H - 60, W + 40)

  // ===== Partículas =====
  function buildStars() {
    const n = Math.round(130 * areaFactor())
    stars = Array.from({ length: n }, () => ({
      x: rand(0, W),
      y: rand(0, H * 0.66),
      r: rand(0.4, 1.5),
      base: rand(0.35, 0.95),
      speed: rand(0.6, 2.2),
      phase: rand(0, TAU),
    }))
  }

  function buildRain(level) {
    const n = Math.round([0, 70, 150, 280][level] * areaFactor())
    rain = Array.from({ length: n }, () => ({
      x: spawnX(),
      y: rand(-H, H),
      len: rand(10, 22) + level * 3,
      speed: rand(650, 950) + level * 140,
      bucket: Math.floor(rand(0, 3)),
    }))
  }

  function buildSnow(level) {
    const n = Math.round([0, 60, 110, 200][level] * areaFactor())
    snow = Array.from({ length: n }, () => {
      const r = rand(1, 3.4)
      return {
        x: rand(0, W),
        y: rand(0, H),
        r,
        speed: rand(28, 56) * (0.5 + r / 2.6),
        sway: rand(0.4, 1.2),
        phase: rand(0, TAU),
      }
    })
  }

  function rebuildParticles() {
    const level = levelOf(state.code)
    rain = []
    snow = []
    if (state.sky === 'rain' || state.sky === 'storm') buildRain(level)
    else if (state.sky === 'snow') buildSnow(level)
  }

  // ===== Dibujo =====
  function drawStars(dt) {
    starAlpha += (starTarget - starAlpha) * Math.min(1, dt * 1.4)
    if (starAlpha <= 0.01) return

    ctx.fillStyle = '#fff'
    for (const s of stars) {
      const twinkle = reduceMotion.matches ? 1 : 0.65 + 0.35 * Math.sin(clock * s.speed + s.phase)
      ctx.globalAlpha = starAlpha * s.base * twinkle
      ctx.beginPath()
      ctx.arc(s.x, s.y, s.r, 0, TAU)
      ctx.fill()
    }
  }

  function drawShootingStar(dt) {
    if (reduceMotion.matches) return

    if (!shooting && starTarget > 0.8 && clock > nextShoot) {
      shooting = {
        x: rand(W * 0.25, W * 0.85),
        y: rand(0, H * 0.25),
        vx: (Math.random() < 0.5 ? -1 : 1) * rand(520, 760),
        vy: rand(240, 360),
        life: 0,
      }
      nextShoot = clock + rand(7, 15)
    }
    if (!shooting) return

    shooting.life += dt / 0.9
    shooting.x += shooting.vx * dt
    shooting.y += shooting.vy * dt

    const fade = Math.sin(Math.min(shooting.life, 1) * Math.PI)
    const tx = shooting.x - shooting.vx * 0.12
    const ty = shooting.y - shooting.vy * 0.12
    const g = ctx.createLinearGradient(shooting.x, shooting.y, tx, ty)
    g.addColorStop(0, `rgba(255,255,255,${0.9 * fade})`)
    g.addColorStop(1, 'rgba(255,255,255,0)')

    ctx.globalAlpha = 1
    ctx.strokeStyle = g
    ctx.lineWidth = 1.6
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(shooting.x, shooting.y)
    ctx.lineTo(tx, ty)
    ctx.stroke()

    if (shooting.life >= 1) shooting = null
  }

  function drawRain(dt) {
    if (!rain.length) return

    for (const d of rain) {
      d.y += d.speed * dt
      d.x += d.speed * slant * dt
      if (d.y > H + 30) {
        d.y = -rand(10, H * 0.25)
        d.x = spawnX()
      }
    }

    const color = state.isDay ? '214,230,250' : '170,195,235'
    const alphas = [0.22, 0.36, 0.5]
    ctx.lineCap = 'butt'

    for (let b = 0; b < 3; b++) {
      ctx.globalAlpha = alphas[b]
      ctx.strokeStyle = `rgb(${color})`
      ctx.lineWidth = 0.8 + b * 0.3
      ctx.beginPath()
      for (const d of rain) {
        if (d.bucket !== b) continue
        ctx.moveTo(d.x, d.y)
        ctx.lineTo(d.x - slant * d.len, d.y - d.len)
      }
      ctx.stroke()
    }
  }

  function drawSnow(dt) {
    if (!snow.length) return

    for (const f of snow) {
      f.y += f.speed * dt
      f.x += (Math.sin(clock * f.sway + f.phase) * 20 + state.wind * 0.5) * dt
      if (f.y > H + 10) {
        f.y = -10
        f.x = rand(0, W)
      }
      if (f.x > W + 10) f.x = -10
      if (f.x < -10) f.x = W + 10
    }

    ctx.fillStyle = '#fff'
    for (const [alpha, big] of [[0.55, false], [0.9, true]]) {
      ctx.globalAlpha = alpha
      ctx.beginPath()
      for (const f of snow) {
        if ((f.r >= 2.2) !== big) continue
        ctx.moveTo(f.x + f.r, f.y)
        ctx.arc(f.x, f.y, f.r, 0, TAU)
      }
      ctx.fill()
    }
  }

  function drawFrame(dt) {
    clock += dt
    ctx.clearRect(0, 0, W, H)
    drawStars(dt)
    drawShootingStar(dt)
    drawRain(dt)
    drawSnow(dt)
    ctx.globalAlpha = 1
  }

  // ===== Bucle (se detiene solo cuando no hay nada que animar) =====
  const isActive = () =>
    rain.length > 0 || snow.length > 0 || starTarget > 0 || starAlpha > 0.01 || shooting !== null

  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05)
    last = now
    drawFrame(dt)

    if (isActive() && !document.hidden) {
      rafId = requestAnimationFrame(frame)
    } else {
      running = false
      if (!isActive()) ctx.clearRect(0, 0, W, H)
    }
  }

  function start() {
    if (running || reduceMotion.matches || document.hidden || !isActive()) return
    running = true
    last = performance.now()
    rafId = requestAnimationFrame(frame)
  }

  function resize(force) {
    const nw = window.innerWidth
    const nh = window.innerHeight
    // En celular la barra del navegador cambia el alto: se ignoran cambios chicos
    if (!force && nw === W && Math.abs(nh - H) < 120) return

    W = nw
    H = nh
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    buildStars()
    rebuildParticles()
    if (running) return
    if (reduceMotion.matches) drawFrame(0)
    else start()
  }

  // ===== Relámpagos =====
  function scheduleLightning() {
    clearTimeout(lightningTimer)
    if (state.sky !== 'storm' || reduceMotion.matches) return

    lightningTimer = setTimeout(() => {
      if (!document.hidden) {
        flashEl.classList.remove('on')
        void flashEl.offsetWidth // reinicia la animación
        flashEl.classList.add('on')
      }
      scheduleLightning()
    }, rand(3500, 9000))
  }

  // ===== API pública: la usa app.js =====
  function set({ sky, isDay, code, wind }) {
    Object.assign(state, { sky, isDay, code, wind: wind || 0 })
    slant = clamp(0.05 + state.wind / 85, 0.05, 0.55)

    const key = `${sky}-${levelOf(code)}`
    if (key !== builtKey) {
      builtKey = key
      rebuildParticles()
    }

    starTarget = !isDay ? (sky === 'clear' ? 1 : sky === 'clouds' ? 0.45 : 0) : 0
    if (starTarget > 0.8) nextShoot = clock + rand(3, 6)

    if (reduceMotion.matches) {
      starAlpha = starTarget
      drawFrame(0)
    } else {
      start()
    }
    scheduleLightning()
  }

  window.CieloScene = { set }

  // ===== Eventos =====
  let resizeTimer = 0
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => resize(false), 150)
  })

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(rafId)
      running = false
    } else {
      start()
    }
  })

  reduceMotion.addEventListener('change', () => set({ ...state }))

  // Parallax suave con el mouse (solo con puntero fino y sin "reducir movimiento")
  if (window.matchMedia('(pointer: fine)').matches && !reduceMotion.matches) {
    let pending = false
    window.addEventListener(
      'pointermove',
      (e) => {
        if (pending) return
        pending = true
        requestAnimationFrame(() => {
          pending = false
          scene.style.setProperty('--px', ((e.clientX / window.innerWidth) * 2 - 1).toFixed(3))
          scene.style.setProperty('--py', ((e.clientY / window.innerHeight) * 2 - 1).toFixed(3))
        })
      },
      { passive: true }
    )
  }

  resize(true)
})()