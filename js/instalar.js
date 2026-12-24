'use strict'

// Instalar y actualizar. Chrome esconde «Instalar aplicación» en sitios distintos según
// la versión, y si no cumple algún requisito no lo dice: simplemente no aparece la opción.
// Por eso la app trae su propio botón y, si Chrome no lo ofrece, un diagnóstico que dice
// cuál es el requisito que falla.
let promptInstalar = null
let regSW = null
let hayNueva = false
let recargando = false

window.addEventListener('beforeinstallprompt', e => {
  // Sin preventDefault, Chrome enseña su propio aviso y luego ya no se puede lanzar a mano.
  e.preventDefault()
  promptInstalar = e
  if (typeof repinta === 'function') repinta()
})

window.addEventListener('appinstalled', () => {
  promptInstalar = null
  status('App instalada.')
  if (typeof repinta === 'function') repinta()
})

const origenSeguro = () => location.protocol === 'https:' ||
  ['localhost', '127.0.0.1'].includes(location.hostname)

const MODOS = ['standalone', 'minimal-ui', 'fullscreen', 'window-controls-overlay']

// Un acceso directo antiguo de «Añadir a pantalla de inicio» abre una pestaña normal del
// navegador; una app instalada de verdad, no. Distinguirlos importa: solo la segunda tiene
// menú de accesos directos.
function modoVisualizacion () {
  for (const m of MODOS) if (matchMedia(`(display-mode: ${m})`).matches) return m
  return navigator.standalone === true ? 'standalone' : 'navegador'
}

const estaInstalada = () => modoVisualizacion() !== 'navegador'

async function instala () {
  if (!promptInstalar) {
    status('Chrome todavía no ofrece instalar. Mira el diagnóstico de abajo.', true)
    return
  }
  try {
    promptInstalar.prompt()
    const r = await promptInstalar.userChoice
    // El evento solo se puede usar una vez; Chrome lo vuelve a lanzar si hace falta.
    promptInstalar = null
    status(r.outcome === 'accepted' ? 'Instalando…' : 'Instalación cancelada.')
  } catch (e) {
    status('No se pudo lanzar la instalación: ' + e.message, true)
  }
  if (typeof repinta === 'function') repinta()
}

/* ---------- diagnóstico ---------- */

// Cada línea es un requisito que Chrome exige para ofrecer la instalación.
async function diagnostico () {
  const l = []
  l.push(['Origen seguro (https)', origenSeguro(),
    origenSeguro() ? location.origin : `${location.protocol}//${location.host} · sin https no hay instalación ni service worker`])

  let man = null
  try {
    const r = await fetch('manifest.webmanifest', { cache: 'no-store' })
    if (r.ok) man = await r.json()
    l.push(['Manifiesto accesible', !!man, man ? `${man.name} · ${man.display}` : `respondió ${r.status}`])
  } catch (e) {
    l.push(['Manifiesto accesible', false, e.message])
  }
  const iconos = man ? (man.icons || []) : []
  const tiene = t => iconos.some(i => (i.sizes || '').split(' ').includes(t))
  l.push(['Iconos de 192 y 512', tiene('192x192') && tiene('512x512'), `${iconos.length} declarados`])

  const sw = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null
  l.push(['Service worker activo', !!(sw && sw.active), sw ? `ámbito ${sw.scope}` : 'no registrado'])

  const modo = modoVisualizacion()
  l.push(['Abierta como app instalada', modo !== 'navegador',
    modo === 'navegador'
      ? 'ahora mismo es una pestaña del navegador · un acceso directo de «Añadir a pantalla de inicio» no cuenta como app'
      : 'modo ' + modo])

  // Android graba los accesos directos dentro del WebAPK al instalar, no al actualizar.
  const atajos = man ? (man.shortcuts || []) : []
  l.push(['Accesos directos declarados', atajos.length > 0,
    atajos.length
      ? atajos.map(a => a.name).join(', ') + ' · si no salen al mantener pulsado el icono, reinstala la app'
      : 'ninguno en el manifiesto'])

  l.push(['Chrome ofrece instalar', !!promptInstalar || estaInstalada(),
    estaInstalada() ? 'ya está instalada'
      : promptInstalar ? 'sí, usa el botón de arriba'
        : 'todavía no · suele bastar con visitar la página otra vez, y no vale en pestaña de incógnito'])
  return l
}

/* ---------- actualizaciones ---------- */

function vigilaActualizaciones (reg) {
  regSW = reg
  // Si al arrancar ya había un service worker mandando, un cambio de controlador
  // significa actualización. Si no lo había, es la primera instalación tomando el mando
  // y recargar ahí hacía que la primera visita se recargase sola, perdiendo por el camino
  // lo que trajera el acceso directo o el compartir.
  const habiaControlador = !!navigator.serviceWorker.controller
  if (reg.waiting && habiaControlador) hayNueva = true
  // Con la app cerrada, el navegador puede activar solo la versión descargada. El service
  // worker sigue sirviendo la elegida, y aquí se vuelve a ofrecer la nueva.
  else if (habiaControlador) {
    const c = new MessageChannel()
    c.port1.onmessage = e => {
      if (e.data.activa === e.data.lista) return
      hayNueva = true
      pintaInsignia()
      repinta()
    }
    navigator.serviceWorker.controller.postMessage('estado', [c.port2])
  }
  reg.addEventListener('updatefound', () => {
    const nuevo = reg.installing
    if (!nuevo) return
    nuevo.addEventListener('statechange', () => {
      // Sin controlador es la primera instalación, no una actualización.
      if (nuevo.state === 'installed' && navigator.serviceWorker.controller) {
        hayNueva = true
        status('Hay una versión nueva. Toca «Actualizar», arriba.')
        if (typeof repinta === 'function') repinta()
      }
    })
  })
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // En la primera visita la versión no se sabe hasta que hay alguien a quien preguntar.
    if (!habiaControlador) pintaVersion()
    if (recargando || !habiaControlador) return
    recargando = true
    location.reload()
  })
}

// El registro tarda un poco en resolverse al arrancar; si alguien abre Ajustes antes,
// `regSW` todavía está vacío y decir «no registrado» sería mentira.
async function registro () {
  if (regSW) return regSW
  if (!('serviceWorker' in navigator)) return null
  try { return await navigator.serviceWorker.getRegistration() } catch (e) { return null }
}

async function buscaActualizacion () {
  const reg = await registro()
  if (!reg) { status('El service worker no está registrado; no hay nada que actualizar.', true); return }
  if (!navigator.onLine) { status('Sin conexión: no se puede comprobar si hay versión nueva.', true); return }
  status('Buscando actualizaciones…')
  try {
    await reg.update()
  } catch (e) {
    status('No se pudo comprobar: ' + e.message, true)
    return
  }
  // update() vuelve en cuanto ha preguntado; instalar la nueva tarda un poco más.
  for (let i = 0; i < 12 && !reg.waiting && !hayNueva; i++) await new Promise(r => setTimeout(r, 250))
  if (reg.waiting || hayNueva) { hayNueva = true; status('Hay una versión nueva lista para aplicar.') }
  else if (reg.installing) status('Hay una versión nueva descargándose. Te aviso cuando esté lista.')
  else status('Ya tienes la última versión.')
  localStorage.setItem('gm_buscada', String(ahora()))
  if (typeof repinta === 'function') repinta()
}

// La versión nueva espera a propósito: si entrase sola, la página seguiría corriendo el
// JavaScript viejo con los archivos ya cambiados debajo.
async function aplicaActualizacion () {
  const reg = await registro()
  const esperando = reg && reg.waiting
  status('Actualizando…')
  if (!esperando) {
    const c = new MessageChannel()
    c.port1.onmessage = () => { recargando = true; location.reload() }
    navigator.serviceWorker.controller.postMessage('actualiza', [c.port2])
    return
  }
  esperando.postMessage('actualiza')
  // Si el cambio de controlador no llega, se recarga igual pasados unos segundos.
  setTimeout(() => { if (!recargando) { recargando = true; location.reload() } }, 4000)
}

const ultimaBusqueda = () => Number(localStorage.getItem('gm_buscada') || 0)

// Salida de emergencia: borra la caché y el service worker y vuelve a cargar desde el
// servidor. No toca IndexedDB, así que la carpeta elegida y los apuntes
// pendientes se quedan donde están. Está aquí porque una versión con el service worker
// mal puesto puede dejar la app anclada sin forma de salir desde dentro.
async function reinstala () {
  if (!confirm('Se borrará la copia guardada de la app y se descargará otra vez.\n\nTus listas NO se tocan: están en su carpeta.')) return
  status('Borrando la copia guardada…')
  try {
    if ('serviceWorker' in navigator) {
      // Solo lo de esta app: el origen es el mismo que el de las demás.
      const r = await navigator.serviceWorker.getRegistration()
      if (r) await r.unregister()
    }
    if ('caches' in window) {
      for (const k of await caches.keys()) if (k.startsWith('globalmanager-')) await caches.delete(k)
    }
  } catch (e) {
    status('No se pudo limpiar del todo: ' + e.message, true)
  }
  recargando = true
  // Sin el parámetro, Android puede devolver la misma página desde su caché de red.
  location.replace(location.pathname + '?nueva=' + Date.now())
}
