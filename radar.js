'use strict'

;(function () {
  const MAPS_API = 'https://api.rainviewer.com/public/weather-maps.json'
  const DEFAULT_ZOOM = 8
  const MAX_MAP_ZOOM = 11
  const MAX_RADAR_ZOOM = 7

  const mapEl = document.getElementById('radarMap')
  const playBtn = document.getElementById('radarPlay')
  const centerBtn = document.getElementById('radarCenter')
  const slider = document.getElementById('radarSlider')
  const timeLabel = document.getElementById('radarTime')

  if (!mapEl || typeof L === 'undefined') return

  const map = L.map(mapEl, {
    center: [-34.61315, -58.37723],
    zoom: DEFAULT_ZOOM,
    minZoom: 3,
    maxZoom: MAX_MAP_ZOOM,
    scrollWheelZoom: false,
  })

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: MAX_MAP_ZOOM,
    attribution: '&copy; OpenStreetMap',
  }).addTo(map)

  const cityMarker = L.circleMarker([-34.61315, -58.37723], {
    radius: 7,
    color: '#ffffff',
    weight: 2,
    fillColor: '#66c2ff',
    fillOpacity: 0.95,
  })
    .bindTooltip('Buenos Aires', { direction: 'top', offset: [0, -10] })
    .addTo(map)

  let host = 'https://tilecache.rainviewer.com'
  let frames = []
  let radarLayers = []
  let currentIndex = 0
  let currentCoords = [-34.61315, -58.37723]
  let playing = false
  let timer = null
  let activeTz = undefined

  function formatFrameTime(unixSec) {
    const d = new Date(unixSec * 1000)
    try {
      return new Intl.DateTimeFormat('es-AR', {
        timeZone: activeTz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(d)
    } catch {
      return d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
    }
  }

  function showFrame(index) {
    if (!radarLayers.length || !frames[index]) return
    currentIndex = ((index % radarLayers.length) + radarLayers.length) % radarLayers.length

    radarLayers.forEach((layer, i) => {
      layer.setOpacity(i === currentIndex ? 0.78 : 0)
    })

    if (slider) slider.value = String(currentIndex)
    if (timeLabel) timeLabel.textContent = formatFrameTime(frames[currentIndex].time)
  }

  function stopPlay() {
    playing = false
    clearInterval(timer)
    timer = null
    if (playBtn) {
      playBtn.textContent = '▶'
      playBtn.setAttribute('aria-pressed', 'false')
      playBtn.setAttribute('aria-label', 'Reproducir animación del radar')
    }
  }

  function startPlay() {
    if (radarLayers.length < 2) return
    stopPlay()
    playing = true

    if (currentIndex >= radarLayers.length - 1) {
      showFrame(0)
    }

    if (playBtn) {
      playBtn.textContent = '❚❚'
      playBtn.setAttribute('aria-pressed', 'true')
      playBtn.setAttribute('aria-label', 'Pausar animación del radar')
    }

    timer = setInterval(() => {
      showFrame(currentIndex + 1)
    }, 650)
  }

  function centerMap() {
    map.setView(currentCoords, DEFAULT_ZOOM, { animate: true })
    setTimeout(() => map.invalidateSize(), 150)
  }

  async function loadFrames() {
    try {
      const res = await fetch(MAPS_API)
      if (!res.ok) return
      const data = await res.json()

      host = data.host || host
      frames = data.radar?.past ?? []

      radarLayers.forEach((layer) => map.removeLayer(layer))
      radarLayers = frames.map((frame) =>
        L.tileLayer(`${host}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`, {
          opacity: 0,
          maxNativeZoom: MAX_RADAR_ZOOM,
          maxZoom: MAX_MAP_ZOOM,
          zIndex: 10,
        }).addTo(map)
      )

      if (slider) {
        slider.max = String(Math.max(frames.length - 1, 0))
      }

      if (frames.length) {
        const targetIndex = Math.min(currentIndex || frames.length - 1, frames.length - 1)
        showFrame(targetIndex)
      }
    } catch {
      if (timeLabel) timeLabel.textContent = 'Sin señal'
    }
  }

  playBtn?.addEventListener('click', () => {
    if (playing) stopPlay()
    else startPlay()
  })

  centerBtn?.addEventListener('click', centerMap)

  slider?.addEventListener('input', (e) => {
    stopPlay()
    showFrame(Number(e.target.value))
  })

  window.addEventListener('resize', () => {
    map.invalidateSize()
  })

  loadFrames()
  setInterval(loadFrames, 5 * 60 * 1000)

  window.CieloRadar = {
    setLocation({ lat, lon, name, timezone }) {
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return
      currentCoords = [lat, lon]
      activeTz = timezone
      map.setView(currentCoords, DEFAULT_ZOOM, { animate: true })
      cityMarker.setLatLng(currentCoords).setTooltipContent(name || 'Ubicación')
      setTimeout(() => map.invalidateSize(), 150)
      if (frames[currentIndex] && timeLabel) {
        timeLabel.textContent = formatFrameTime(frames[currentIndex].time)
      }
    },
  }
})()