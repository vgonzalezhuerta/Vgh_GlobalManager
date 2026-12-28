'use strict'

// Subir este número en cada cambio. Sin eso la app instalada sigue sirviendo la versión
// cacheada y el cambio no llega al móvil. Es el error más fácil de cometer aquí, y el
// único sitio donde se escribe la versión: la insignia de Ajustes se la pregunta al
// service worker con postMessage('version').
const VERSION = 'globalmanager-v16'

const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/config.js',
  'js/util.js',
  'js/store.js',
  'js/md.js',
  'js/junta.js',
  'js/vista.js',
  'js/carpeta.js',
  'js/mapa.js',
  'js/calendar.js',
  'js/notify.js',
  'js/migra.js',
  'js/instalar.js',
  'js/app.js',
  'js/views/comun.js',
  'js/views/editor.js',
  'js/views/home.js',
  'js/views/arrastre.js',
  'js/views/listas.js',
  'js/views/tarea.js',
  'js/views/buscar.js',
  'js/views/ajustes.js',
  'js/views/viaje.js',
  'js/views/revisar.js',
  'icons/icono-192.png',
  'icons/icono-512.png',
  'icons/icono-maskable-512.png'
]

// La app solo cambia de versión cuando el usuario pulsa «Actualizar». No basta con no llamar a skipWaiting(): el navegador
// activa solo el service worker que espera en cuanto se cierra la app. Por eso se apunta aquí la versión elegida y se sirve
// siempre la caché de esa, aunque ya haya otra más nueva descargada.
const MARCA = 'globalmanager-elegida'
async function lee() { const r = await (await caches.open(MARCA)).match('elegida'); return r ? r.text() : null }
async function elige(v) { await (await caches.open(MARCA)).put('elegida', new Response(v)) }
async function elegida() { const v = await lee(); return v && await caches.has(v) ? v : VERSION }

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    await (await caches.open(VERSION)).addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))
    if (!await lee()) await elige(VERSION) // primera instalación
  })())
})

// Solo borra sus propias cachés: en GitHub Pages el origen se comparte con otras apps.
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const v = await elegida(), deja = [MARCA, VERSION, v]
    await Promise.all((await caches.keys()).filter(k => k.startsWith('globalmanager-') && !deja.includes(k)).map(k => caches.delete(k)))
    await self.clients.claim()
  })())
})

// Caché primero, y solo la de la versión elegida: lo publicado después no entra por aquí. La red queda para lo que falte.
self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return
  e.respondWith((async () => {
    const v = await elegida(), c = await caches.open(v), r = await c.match(req, { ignoreSearch: true })
    if (r) return r
    try {
      const n = await fetch(req)
      if (n.ok && v === VERSION) await c.put(req, n.clone())
      return n
    } catch (x) { return (req.mode === 'navigate' && await c.match('index.html')) || Response.error() }
  })())
})

self.addEventListener('message', e => {
  const di = x => { if (e.ports[0]) e.ports[0].postMessage(x) }
  if (e.data === 'estado') e.waitUntil(elegida().then(v => di({ activa: v, lista: VERSION })))
  if (e.data === 'actualiza') e.waitUntil(elige(VERSION).then(() => self.skipWaiting()).then(() => di(true)))
  // La versión que se está usando, no la última descargada
  if (e.data === 'version') e.waitUntil(elegida().then(di))
})

/* ---------- avisos ---------- */

// El navegador dispara esto cuando le parece, y como mucho unas pocas veces al día. No
// sustituye a un recordatorio de Calendar; es el aviso de cortesía por si la app lleva
// días sin abrirse.
self.addEventListener('periodicsync', e => {
  if (e.tag !== 'revisar-tareas') return
  e.waitUntil(avisa())
})

self.addEventListener('notificationclick', e => {
  e.notification.close()
  e.waitUntil((async () => {
    const abiertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const c of abiertas) if (c.url.includes(self.registration.scope)) return c.focus()
    return self.clients.openWindow('./')
  })())
})

// La app deja un resumen ligero en IndexedDB en cada guardado, porque aquí no se puede
// cargar el modelo entero ni leer la carpeta.
function leeResumen () {
  return new Promise(ok => {
    const r = indexedDB.open('globalmanager', 1)
    r.onerror = () => ok(null)
    r.onsuccess = () => {
      try {
        const g = r.result.transaction('meta').objectStore('meta').get('avisos')
        g.onsuccess = () => ok(g.result)
        g.onerror = () => ok(null)
      } catch (err) { ok(null) }
    }
  })
}

async function avisa () {
  const res = await leeResumen()
  if (!res || !res.tareas || !res.tareas.length) return
  const n = res.tareas.length
  await self.registration.showNotification(
    n === 1 ? 'Tienes 1 tarea pendiente' : `Tienes ${n} tareas pendientes`,
    {
      body: res.tareas.slice(0, 4).map(t => t.title).join('\n') + (n > 4 ? `\n…y ${n - 4} más` : ''),
      icon: 'icons/icono-192.png',
      badge: 'icons/icono-192.png',
      tag: 'gm-pendientes',
      data: { url: './' }
    })
}
