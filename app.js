'use strict'

// ===== Configuración =====
const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search'
const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast'
const STORAGE_KEY = 'cielo:city'
const UNITS_KEY = 'cielo:units'

const DEFAULT_CITY = {
  name: 'Buenos Aires',
  admin1: 'Buenos Aires F.D.',
  country: 'Argentina',
  latitude: -34.61315,
  longitude: -58.37723,
  timezone: 'America/Argentina/Buenos_Aires',
}

// Códigos de clima de Open-Meteo (WMO) → [texto, tipo de cielo]
const CONDITIONS = {
  0: ['Despejado', 'clear'],
  1: ['Mayormente despejado', 'clear'],
  2: ['Parcialmente nublado', 'clouds'],
  3: ['Nublado', 'clouds'],
  45: ['Niebla', 'fog'],
  48: ['Niebla con escarcha', 'fog'],
  51: ['Llovizna leve', 'rain'],
  53: ['Llovizna', 'rain'],
  55: ['Llovizna intensa', 'rain'],
  56: ['Llovizna helada', 'rain'],
  57: ['Llovizna helada intensa', 'rain'],
  61: ['Lluvia leve', 'rain'],
  63: ['Lluvia', 'rain'],
  65: ['Lluvia intensa', 'rain'],
  66: ['Lluvia helada', 'rain'],
  67: ['Lluvia helada intensa', 'rain'],
  71: ['Nevada leve', 'snow'],
  73: ['Nevada', 'snow'],
  75: ['Nevada intensa', 'snow'],
  77: ['Granos de nieve', 'snow'],
  80: ['Chubascos leves', 'rain'],
  81: ['Chubascos', 'rain'],
  82: ['Chubascos violentos', 'rain'],
  85: ['Chubascos de nieve', 'snow'],
  86: ['Chubascos de nieve intensos', 'snow'],
  95: ['Tormenta eléctrica', 'storm'],
  96: ['Tormenta con granizo', 'storm'],
  99: ['Tormenta con granizo fuerte', 'storm'],
}

// Para probar cada cielo sin esperar al clima real: index.html?demo=tormenta
const DEMOS = {
  sol: { code: 0, isDay: true, wind: 8 },
  luna: { code: 0, isDay: false, wind: 5 },
  nublado: { code: 3, isDay: true, wind: 12 },
  niebla: { code: 45, isDay: true, wind: 3 },
  lluvia: { code: 63, isDay: false, wind: 30 },
  nieve: { code: 75, isDay: true, wind: 10 },
  tormenta: { code: 95, isDay: false, wind: 35 },
}

// Íconos del pronóstico (trazos SVG fijos, no vienen de ninguna API)
const CLOUD = '<path d="M7 18.5a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18 10.2 4.2 4.2 0 0 1 17.5 18.5H7z"/>'
const CLOUD_HIGH = '<path d="M7 14.5a4.2 4.2 0 0 1-.3-8.4A5.6 5.6 0 0 1 17.4 7 3.8 3.8 0 0 1 17 14.5H7z"/>'

const ICONS = {
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
  cloud: CLOUD,
  'partly-day':
    '<circle cx="8" cy="8" r="3"/><path d="M8 2v1.5M2 8h1.5M3.8 3.8l1 1M12.2 3.8l-1 1"/><path d="M9 20a3.6 3.6 0 0 1-.3-7.2A4.8 4.8 0 0 1 18 13.6 3.2 3.2 0 0 1 17.4 20H9z"/>',
  'partly-night':
    '<path d="M10.5 3.5A5 5 0 1 0 14 10 4 4 0 0 1 10.5 3.5z"/><path d="M9 20a3.6 3.6 0 0 1-.3-7.2A4.8 4.8 0 0 1 18 13.6 3.2 3.2 0 0 1 17.4 20H9z"/>',
  fog: '<path d="M4 9h16M3 13h18M5 17h14"/>',
  rain: `${CLOUD_HIGH}<path d="M8 17.5l-1 2.5M12 17.5l-1 2.5M16 17.5l-1 2.5"/>`,
  snow: `${CLOUD_HIGH}<path d="M8 18v.01M12 20.5v.01M16 18v.01" stroke-width="2.6"/>`,
  storm: `${CLOUD_HIGH}<path d="M13 14.5l-2.2 3.2H14l-2 3.3"/>`,
}

// ===== Elementos =====
const $ = (selector) => document.querySelector(selector)

const els = {
  form: $('#searchForm'),
  input: $('#q'),
  list: $('#results'),
  locate: $('#locate'),
  unitButtons: document.querySelectorAll('[data-unit]'),
  now: $('#now'),
  city: $('#city'),
  place: $('#place'),
  localTime: $('#localTime'),
  localDay: $('#localDay'),
  temp: $('#temp'),
  cond: $('#cond'),
  max: $('#max'),
  min: $('#min'),
  feels: $('#feels'),
  humidity: $('#humidity'),
  wind: $('#wind'),
  hours: $('#hours'),
  days: $('#days'),
  alert: $('#alert'),
  alertText: $('#alertText'),
  retry: $('#retry'),
  announce: $('#announce'),
}

// ===== Utilidades =====
async function getJSON(url, signal) {
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

const round = (n) => Math.round(n) + 0 // el "+ 0" evita mostrar "-0"

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function placeOf(city) {
  if (city.located) return 'Según tu dispositivo'
  return [city.admin1, city.country].filter((part) => part && part !== city.name).join(', ')
}

function loadSavedCity() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    if (saved && typeof saved.name === 'string' && Number.isFinite(saved.latitude) && Number.isFinite(saved.longitude)) {
      return saved
    }
  } catch {
    /* sin datos guardados */
  }
  return DEFAULT_CITY
}

function saveCity(city) {
  const { name, admin1, country, latitude, longitude, timezone, located } = city
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ name, admin1, country, latitude, longitude, timezone, located }))
  } catch {
    /* almacenamiento bloqueado */
  }
}

// ===== Unidades =====
function loadUnits() {
  try {
    const saved = localStorage.getItem(UNITS_KEY)
    if (saved === 'c' || saved === 'f') return saved
  } catch {
    /* sin datos guardados */
  }
  return (navigator.language || '').toLowerCase() === 'en-us' ? 'f' : 'c'
}

let units = loadUnits()

const tempOf = (celsius) => round(units === 'f' ? (celsius * 9) / 5 + 32 : celsius)
const speedOf = (kmh) => round(units === 'f' ? kmh * 0.621371 : kmh)
const speedUnit = () => (units === 'f' ? 'mph' : 'km/h')

function syncUnitButtons() {
  els.unitButtons.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.unit === units)))
}

function setUnits(next) {
  units = next
  try {
    localStorage.setItem(UNITS_KEY, next)
  } catch {
    /* almacenamiento bloqueado */
  }
  syncUnitButtons()
  paintValues()
}

els.unitButtons.forEach((btn) => btn.addEventListener('click', () => setUnits(btn.dataset.unit)))
syncUnitButtons()

// ===== Íconos =====
function iconKey(code, isDay) {
  if (code === 2) return isDay ? 'partly-day' : 'partly-night'
  const [, sky] = CONDITIONS[code] ?? ['', 'clouds']
  if (sky === 'clear') return isDay ? 'sun' : 'moon'
  return sky === 'clouds' ? 'cloud' : sky
}

function makeIcon(code, isDay, size = 26) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('width', size)
  svg.setAttribute('height', size)
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '1.8')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('aria-hidden', 'true')
  svg.innerHTML = ICONS[iconKey(code, isDay)]
  return svg
}

const conditionOf = (code) => (CONDITIONS[code] ?? ['Sin datos'])[0]
const showPercent = (p) => (Number.isFinite(p) && p >= 20 ? `${round(p)}%` : '\u00a0')

// ===== Reloj de la ciudad =====
let clockTimer = null

function startClock(timeZone) {
  clearInterval(clockTimer)

  const tick = () => {
    const now = new Date()
    let time
    let day

    try {
      time = new Intl.DateTimeFormat('es-AR', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).format(now)
      day = new Intl.DateTimeFormat('es-AR', { timeZone, weekday: 'long', day: 'numeric', month: 'long' }).format(now)
    } catch {
      // Zona horaria inválida: se usa la del dispositivo
      time = now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
      day = now.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
    }

    els.localTime.textContent = time
    els.localDay.textContent = day.charAt(0).toUpperCase() + day.slice(1)
  }

  tick()
  clockTimer = setInterval(tick, 15000)
}

// ===== Clima =====
let currentCity = loadSavedCity()
let shown = null // { city, data, view } lo que está en pantalla
let requestId = 0
let weatherAbort = null

function setLoading(isLoading) {
  els.now.classList.toggle('is-loading', isLoading)
  els.now.setAttribute('aria-busy', String(isLoading))
}

function showError(message) {
  els.alertText.textContent = message
  els.alert.hidden = false
}

function hideError() {
  els.alert.hidden = true
}

function paintHours(data) {
  const { hourly, current } = data
  const items = [
    {
      label: 'Ahora',
      isNow: true,
      temp: current.temperature_2m,
      code: current.weather_code,
      isDay: current.is_day === 1,
      rain: hourly.precipitation_probability?.[hourly.time.findIndex((t) => t > current.time) - 1],
    },
  ]

  // Las 23 horas siguientes a la actual, en la hora local de la ciudad
  const start = hourly.time.findIndex((t) => t > current.time)
  if (start >= 0) {
    for (let i = start; i < Math.min(start + 23, hourly.time.length); i++) {
      items.push({
        label: hourly.time[i].slice(11, 16),
        isNow: false,
        temp: hourly.temperature_2m[i],
        code: hourly.weather_code[i],
        isDay: hourly.is_day[i] === 1,
        rain: hourly.precipitation_probability?.[i],
      })
    }
  }

  const nodes = items.map((item) => {
    const li = el('li', `hour${item.isNow ? ' is-now' : ''}`)
    li.append(
      el('span', 'hour__t', item.label),
      makeIcon(item.code, item.isDay),
      el('b', '', `${tempOf(item.temp)}°`),
      el('small', 'hour__p', showPercent(item.rain)),
      el('span', 'sr-only', conditionOf(item.code))
    )
    return li
  })

  els.hours.replaceChildren(...nodes)
}

const weekdayFmt = new Intl.DateTimeFormat('es-AR', { weekday: 'short', timeZone: 'UTC' })

function dayLabel(date, index) {
  if (index === 0) return 'Hoy'
  if (index === 1) return 'Mañana'
  const label = weekdayFmt.format(new Date(`${date}T12:00:00Z`)).replace('.', '')
  return label.charAt(0).toUpperCase() + label.slice(1)
}

function paintDays(data) {
  const { daily } = data
  const lows = daily.temperature_2m_min
  const highs = daily.temperature_2m_max
  const globalMin = Math.min(...lows)
  const span = Math.max(Math.max(...highs) - globalMin, 1)

  const rows = daily.time.map((date, i) => {
    const width = Math.max(((highs[i] - lows[i]) / span) * 100, 6)
    const left = Math.min(((lows[i] - globalMin) / span) * 100, 100 - width)

    const bar = el('div', 'bar')
    const fill = el('i')
    fill.style.left = `${left}%`
    fill.style.width = `${width}%`
    bar.append(fill)

    const li = el('li', 'day')
    li.append(
      el('span', 'day__name', dayLabel(date, i)),
      makeIcon(daily.weather_code[i], true, 24),
      el('span', 'day__p', showPercent(daily.precipitation_probability_max?.[i])),
      el('span', 'day__min', `${tempOf(lows[i])}°`),
      bar,
      el('b', 'day__max', `${tempOf(highs[i])}°`),
      el('span', 'sr-only', conditionOf(daily.weather_code[i]))
    )
    return li
  })

  els.days.replaceChildren(...rows)
}

// Todo lo que depende de las unidades se vuelve a dibujar acá
function paintValues() {
  if (!shown) return
  const { city, data } = shown
  const { current, daily } = data

  els.temp.textContent = tempOf(current.temperature_2m)
  els.max.textContent = tempOf(daily.temperature_2m_max[0])
  els.min.textContent = tempOf(daily.temperature_2m_min[0])
  els.feels.textContent = `${tempOf(current.apparent_temperature)}°`
  els.humidity.textContent = `${round(current.relative_humidity_2m)}%`
  els.wind.textContent = `${speedOf(current.wind_speed_10m)} ${speedUnit()}`

  document.title = `${tempOf(current.temperature_2m)}° ${city.name} · Cielo`

  paintHours(data)
  paintDays(data)
}

function render(city, data) {
  const demo = DEMOS[new URLSearchParams(location.search).get('demo')]
  const code = demo ? demo.code : data.current.weather_code
  const [condition, sky] = CONDITIONS[code] ?? ['Sin datos', 'clouds']
  const isDay = demo ? demo.isDay : data.current.is_day === 1
  const wind = demo ? demo.wind : data.current.wind_speed_10m

  shown = { city, data, view: { condition, sky, isDay } }

  // El cielo (CSS) y la escena cambian al modificar estos atributos
  document.body.dataset.sky = sky
  document.body.dataset.time = isDay ? 'day' : 'night'
  window.CieloScene?.set({ sky, isDay, code, wind })
  window.CieloRadar?.setLocation({
    lat: city.latitude,
    lon: city.longitude,
    name: city.name,
    timezone: data.timezone || city.timezone,
  })

  els.city.textContent = city.name
  els.place.textContent = placeOf(city) || '\u00a0'
  els.cond.textContent = condition

  startClock(data.timezone || city.timezone)
  paintValues()

  els.announce.textContent = `${city.name}: ${tempOf(data.current.temperature_2m)} grados, ${condition.toLowerCase()}.`
}

async function loadWeather(city) {
  const id = ++requestId
  weatherAbort?.abort()
  weatherAbort = new AbortController()

  currentCity = city
  setLoading(true)

  const params = new URLSearchParams({
    latitude: city.latitude,
    longitude: city.longitude,
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,is_day,weather_code,wind_speed_10m',
    hourly: 'temperature_2m,weather_code,precipitation_probability,is_day',
    daily: 'temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max',
    forecast_days: '7',
    timezone: 'auto',
  })

  try {
    const data = await getJSON(`${WEATHER_URL}?${params}`, weatherAbort.signal)
    if (id !== requestId) return // llegó una respuesta vieja: se descarta
    render(city, data)
    hideError()
    saveCity(city)
  } catch (err) {
    if (err.name === 'AbortError') return
    console.error(err)
    showError(`No pudimos obtener el clima de ${city.name}. Revisá tu conexión e intentá de nuevo.`)
  } finally {
    if (id === requestId) setLoading(false)
  }
}

els.retry.addEventListener('click', () => loadWeather(currentCity))

// ===== Mi ubicación =====
function useMyLocation() {
  if (!('geolocation' in navigator)) {
    showError('Tu navegador no permite obtener la ubicación. Buscá una ciudad.')
    return
  }

  els.locate.disabled = true
  els.locate.classList.add('is-busy')

  const finish = () => {
    els.locate.disabled = false
    els.locate.classList.remove('is-busy')
  }

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      finish()
      loadWeather({
        name: 'Mi ubicación',
        admin1: '',
        country: '',
        // Se redondea a ~1 km: alcanza para el clima y no guarda tu posición exacta
        latitude: Math.round(pos.coords.latitude * 100) / 100,
        longitude: Math.round(pos.coords.longitude * 100) / 100,
        timezone: 'auto',
        located: true,
      })
    },
    (err) => {
      finish()
      showError(
        err.code === 1
          ? 'No tenemos permiso para usar tu ubicación. Activalo en el navegador o buscá una ciudad.'
          : 'No pudimos obtener tu ubicación. Probá de nuevo o buscá una ciudad.'
      )
    },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 }
  )
}

els.locate.addEventListener('click', useMyLocation)

// ===== Buscador de ciudades =====
let results = []
let activeIndex = -1
let lastQuery = ''
let searchTimer = null
let searchAbort = null

function setOpen(isOpen) {
  els.list.hidden = !isOpen
  els.input.setAttribute('aria-expanded', String(isOpen))
  if (!isOpen) setActive(-1)
}

function setActive(index) {
  activeIndex = index
  const options = els.list.querySelectorAll('[role="option"]')

  options.forEach((li, i) => {
    li.classList.toggle('is-active', i === index)
    li.setAttribute('aria-selected', String(i === index))
  })

  if (index >= 0 && options[index]) {
    els.input.setAttribute('aria-activedescendant', options[index].id)
    options[index].scrollIntoView({ block: 'nearest' })
  } else {
    els.input.removeAttribute('aria-activedescendant')
  }
}

function renderList() {
  els.list.replaceChildren()

  if (results.length === 0) {
    const li = document.createElement('li')
    li.setAttribute('role', 'option')
    li.setAttribute('aria-disabled', 'true')
    li.textContent = `Sin resultados para «${lastQuery}»`
    els.list.append(li)
  } else {
    results.forEach((city, i) => {
      const li = document.createElement('li')
      li.id = `opt-${i}`
      li.dataset.index = i
      li.setAttribute('role', 'option')
      li.setAttribute('aria-selected', 'false')

      const name = document.createElement('strong')
      name.textContent = city.name
      li.append(name)

      const place = placeOf(city)
      if (place) {
        const small = document.createElement('small')
        small.textContent = place
        li.append(small)
      }

      els.list.append(li)
    })
  }

  setOpen(true)
  setActive(-1)
}

async function searchCities(query) {
  searchAbort?.abort()
  searchAbort = new AbortController()
  lastQuery = query

  const params = new URLSearchParams({ name: query, count: '6', language: 'es', format: 'json' })

  try {
    const data = await getJSON(`${GEO_URL}?${params}`, searchAbort.signal)
    results = data.results ?? []
    renderList()
  } catch (err) {
    if (err.name === 'AbortError') return
    console.error(err)
    results = []
    lastQuery = query
    renderList()
    els.list.firstElementChild.textContent = 'No se pudo buscar. Probá de nuevo.'
  }
}

function pickCity(city) {
  setOpen(false)
  els.input.value = ''
  els.input.blur()
  loadWeather(city)
}

els.input.addEventListener('input', () => {
  clearTimeout(searchTimer)
  const query = els.input.value.trim()

  if (query.length < 2) {
    searchAbort?.abort()
    setOpen(false)
    return
  }

  searchTimer = setTimeout(() => searchCities(query), 280)
})

els.input.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    setOpen(false)
    return
  }

  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && results.length > 0) {
    e.preventDefault()
    if (els.list.hidden) setOpen(true)
    const step = e.key === 'ArrowDown' ? 1 : -1
    setActive((activeIndex + step + results.length) % results.length)
  }
})

els.form.addEventListener('submit', async (e) => {
  e.preventDefault()

  if (activeIndex >= 0 && results[activeIndex]) return pickCity(results[activeIndex])
  if (results.length > 0 && !els.list.hidden) return pickCity(results[0])

  const query = els.input.value.trim()
  if (query.length < 2) return

  clearTimeout(searchTimer)
  await searchCities(query)
  if (results.length > 0) pickCity(results[0])
})

// El mousedown no le saca el foco al input; el click elige la ciudad
els.list.addEventListener('mousedown', (e) => e.preventDefault())
els.list.addEventListener('click', (e) => {
  const li = e.target.closest('[role="option"]')
  if (!li || li.getAttribute('aria-disabled') === 'true') return
  pickCity(results[Number(li.dataset.index)])
})

// Al salir del buscador se cierra la lista
els.form.addEventListener('focusout', (e) => {
  if (!els.form.contains(e.relatedTarget)) setOpen(false)
})

// ===== Inicio =====
loadWeather(currentCity)