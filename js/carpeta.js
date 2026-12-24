'use strict'

// La carpeta de listas de MindMap es la única fuente de verdad: cada lista es un .md. Se
// lee y escribe con la File System Access API. En IndexedDB solo hay una copia de la última
// lectura, para poder consultarla cuando el navegador todavía no ha dado permiso.
let raiz = null
let dormida = false
let LISTAS = { nombre: '', leido: null, archivos: [] }
// Lo apuntado sin la carpeta a mano (al compartir desde otra app no hay un toque con el que
// pedir el permiso). Se vuelca en la Entrada en cuanto se puede.
let PEND = []
// Chrome falla si se abren dos selectores a la vez.
let pickerBusy = false

const ENTRADA = 'Entrada.md'
// Las carpetas que MindMap usa por su cuenta.
const FUERA = ['papelera', 'archived', 'adjuntos']

const haySelector = () => typeof window.showDirectoryPicker === 'function'
const hayCarpeta = () => !!raiz

// Leer y escribir en serie: una lectura a medias no puede pisar lo que se acaba de guardar.
let cola = Promise.resolve()
function enSerie (fn) {
  const p = cola.then(fn)
  cola = p.catch(() => {})
  return p
}

/* ---------- permiso ---------- */

async function permiso (h, pedir) {
  const o = { mode: 'readwrite' }
  try {
    if ((await h.queryPermission(o)) === 'granted') return true
    // Volver a pedirlo abre un diálogo, y eso exige un gesto del usuario: por eso al
    // arrancar solo se consulta, y reconectar es un botón.
    if (!pedir) return false
    return (await h.requestPermission(o)) === 'granted'
  } catch (e) { return false }
}

async function eligeCarpeta () {
  if (!haySelector()) {
    status('Este navegador no deja elegir carpetas. Usa Chrome.', true)
    return false
  }
  if (pickerBusy) return false
  pickerBusy = true
  try {
    const h = await window.showDirectoryPicker({ id: 'gm-notas', mode: 'readwrite' })
    if (!await permiso(h, true)) { status('No has dado permiso de escritura sobre la carpeta.', true); return false }
    await enSerie(async () => {
      raiz = h
      dormida = false
      LISTAS = { nombre: h.name, leido: null, archivos: [] }
      await idbSet('meta', 'notasRoot', h)
    })
    await sincroniza(false)
    return true
  } catch (e) {
    if (e.name !== 'AbortError') status('No se pudo abrir la carpeta: ' + e.message, true)
    return false
  } finally { pickerBusy = false }
}

// `pedir` distingue el arranque (solo consulta) del toque del usuario (puede preguntar).
async function reconecta (pedir) {
  if (raiz) return true
  try {
    const h = await idbGet('meta', 'notasRoot')
    if (h && await permiso(h, pedir)) raiz = h
    dormida = !!h && !raiz
  } catch (e) {
    status('No se pudo recuperar la carpeta de listas: ' + e.message, true)
  }
  return !!raiz
}

async function olvidaCarpeta () {
  await enSerie(async () => {
    raiz = null
    dormida = false
    LISTAS = { nombre: '', leido: null, archivos: [] }
    await idbDel('meta', 'notasRoot')
    await idbDel('meta', 'listas')
  })
  pintaSync('off')
}

/* ---------- copia local ---------- */

async function cargaCopia () {
  try {
    const c = await idbGet('meta', 'listas')
    if (c) LISTAS = c
    for (const a of LISTAS.archivos) a.md = leeMd(a.texto, a.ruta)
    PEND = await idbGet('meta', 'pendEntrada') || []
  } catch (e) {
    status('No se pudo leer la copia local de las listas: ' + e.message, true)
  }
}

async function guardaCopia () {
  await idbSet('meta', 'listas', {
    nombre: LISTAS.nombre,
    leido: LISTAS.leido,
    archivos: LISTAS.archivos.map(({ ruta, mtime, texto }) => ({ ruta, mtime, texto }))
  })
  await guardaResumenParaSW()
}

const ordena = () => LISTAS.archivos.sort((a, b) => a.ruta.localeCompare(b.ruta, 'es', { numeric: true }))

/* ---------- leer ---------- */

async function recorre (dir, ruta, out) {
  for await (const [nombre, h] of dir.entries()) {
    if (nombre.startsWith('.')) continue
    if (h.kind === 'directory') {
      if (!FUERA.includes(nombre.toLowerCase())) await recorre(h, ruta + nombre + '/', out)
    } else if (/\.md$/i.test(nombre)) out.push({ ruta: ruta + nombre, h })
  }
  return out
}

async function leeTodo () {
  const fichas = await recorre(raiz, '', [])
  const antes = new Map(LISTAS.archivos.map(a => [a.ruta, a]))
  let fallos = 0
  const leidos = await enCola(fichas, CFG.MAX_PARALELO, async ({ ruta, h }) => {
    const viejo = antes.get(ruta)
    try {
      const f = await h.getFile()
      if (viejo && viejo.mtime === f.lastModified) return viejo
      const texto = await f.text()
      return { ruta, mtime: f.lastModified, texto, md: leeMd(texto, ruta) }
    } catch (e) {
      fallos++
      return viejo || null
    }
  })
  LISTAS.archivos = leidos.filter(Boolean)
  LISTAS.leido = ahora()
  ordena()
  await guardaCopia()
  if (fallos) throw new Error(`${fallos} lista(s) no se han podido abrir. Vuelve a intentarlo.`)
}

async function sincroniza (interactivo) {
  if (!await reconecta(interactivo)) {
    pintaSync(dormida ? 'error' : 'off')
    if (interactivo) status(dormida ? 'Sigue sin permiso sobre la carpeta de listas.' : 'Elige la carpeta de listas en Ajustes.', true)
    repinta()
    return
  }
  pintaSync('sync')
  try {
    await enSerie(leeTodo)
    await vuelcaPend()
    pintaSync('ok')
    if (interactivo) status('Listas al día.')
  } catch (e) {
    pintaSync('error')
    status('No se pudieron leer las listas: ' + e.message, true)
  }
  repinta()
}

/* ---------- escribir ---------- */

async function dirDe (partes, crea) {
  let d = raiz
  for (const p of partes) d = await d.getDirectoryHandle(p, { create: !!crea })
  return d
}

async function escribeBlob (dir, nombre, datos) {
  const fh = await dir.getFileHandle(nombre, { create: true })
  const w = await fh.createWritable()
  await w.write(datos)
  await w.close()
  return (await fh.getFile()).lastModified
}

// `fn` recibe el texto recién leído del disco, no el de la copia, y devuelve el nuevo.
// `crea`: false exige que exista, 'si falta' lo crea vacío y 'nueva' exige que no exista.
async function escribeLista (ruta, fn, crea = false) {
  const partes = ruta.split('/')
  const nombre = partes.pop()
  const dir = await dirDe(partes, crea)
  let antes = null
  try {
    antes = await (await (await dir.getFileHandle(nombre)).getFile()).text()
  } catch (e) {
    if (e.name !== 'NotFoundError') throw e
    if (!crea) throw new ListaCambiada('Esa lista ya no está en la carpeta.')
  }
  if (antes !== null && crea === 'nueva') throw new Error('Ya hay una lista con ese nombre.')
  const texto = fn(antes || '')
  let a = LISTAS.archivos.find(x => x.ruta === ruta)
  if (!a) { a = { ruta }; LISTAS.archivos.push(a); ordena() }
  if (texto !== antes) a.mtime = await escribeBlob(dir, nombre, texto)
  a.texto = texto
  a.md = leeMd(texto, ruta)
  await guardaCopia()
}

// Todo cambio que pide el usuario pasa por aquí. Devuelve si se ha guardado.
async function guarda (fn) {
  if (!await reconecta(true)) {
    status(dormida ? 'Sin permiso sobre la carpeta de listas no se puede guardar.' : 'Elige antes la carpeta de listas.', true)
    return false
  }
  try {
    await enSerie(fn)
    pintaSync('ok')
    return true
  } catch (e) {
    if (e instanceof ListaCambiada) await sincroniza(false)
    status(e instanceof ListaCambiada ? e.message : 'No se pudo guardar: ' + e.message, true)
    return false
  }
}

/* ---------- la Entrada ---------- */

const rutaEntrada = () => (LISTAS.archivos.find(a => a.ruta.toLowerCase() === ENTRADA.toLowerCase()) || { ruta: ENTRADA }).ruta

function vuelcaPend () {
  return enSerie(async () => {
    if (!raiz || !PEND.length) return
    const lote = PEND.slice()
    await escribeLista(rutaEntrada(), texto =>
      lote.reduce((x, d) => insertaTarea(x, null, d), texto || '# Entrada\n'), 'si falta')
    PEND = PEND.slice(lote.length)
    await idbSet('meta', 'pendEntrada', PEND)
  })
}

// Primero a la cola y luego al archivo: si la carpeta no responde, lo apuntado no se pierde.
// Devuelve si ya está en la lista.
async function apunta (titulo, bloque = '', pedir = true) {
  PEND.push({ crudoTitulo: titulo, bloque })
  try {
    await idbSet('meta', 'pendEntrada', PEND)
    if (await reconecta(pedir)) await vuelcaPend()
  } catch (e) {
    status('No se pudo escribir en la Entrada: ' + e.message + '. Se volverá a intentar.', true)
  }
  return !PEND.length
}

/* ---------- consultas ---------- */

const listaDe = ruta => LISTAS.archivos.find(a => a.ruta === ruta)
const nombreLista = ruta => ruta.split('/').pop().replace(/\.md$/i, '')
const carpetaLista = ruta => ruta.split('/').slice(0, -1).join(' / ')
const quedan = a => a.md.tareas.filter(t => !t.hecha).length

const todas = () => LISTAS.archivos.flatMap(a => a.md.tareas)
const pendientes = () => todas().filter(t => !t.hecha)
const paraAvisar = () => pendientes().filter(t => t.due && diasHasta(t.due) <= 0).sort(ordenTareas)

// Sin fecha al final: hay tareas que no la tienen y no deben empujar a las que sí.
function ordenTareas (a, b) {
  if (a.hecha !== b.hecha) return a.hecha ? 1 : -1
  if (!a.due !== !b.due) return a.due ? -1 : 1
  if (a.due !== b.due) return a.due < b.due ? -1 : 1
  return b.priority - a.priority || a.title.localeCompare(b.title, 'es')
}

const rutaDe = t => [nombreLista(t.ruta), t.seccion].filter(Boolean).join(' · ')

// Una tarea no tiene id propio —sería ensuciar la nota—: se la reconoce por su archivo, su
// línea y su texto.
const idDe = t => encodeURIComponent(JSON.stringify([t.ruta, t.linea, t.crudo]))
function tareaDe (id) {
  const [ruta, linea, crudo] = JSON.parse(decodeURIComponent(id))
  const a = listaDe(ruta)
  try { return a ? localiza(a.md, { linea, crudo }) : null } catch (e) { return null }
}

function pintaSync (estado) {
  const el = $('#sync')
  el.dataset.estado = estado
  el.title = {
    sync: 'Leyendo…', ok: 'Listas al día', error: 'La carpeta no responde', off: 'Sin carpeta elegida'
  }[estado] || ''
}
