'use strict'

// Las listas de cosas por hacer que se escriben en MindMap: archivos .md normales en una
// carpeta del dispositivo. La nota es la única fuente de verdad. Aquí se lee, y al marcar
// una casilla se cambia ese carácter en el archivo y nada más. Lo leído NO entra en `S`:
// acabaría en global.json y de ahí en Drive, y MindMap promete que las notas no salen del
// dispositivo.
let notasHandle = null
let notasDormida = false
// Copia de la última lectura, para poder verla sin permiso sobre la carpeta.
let NOTAS = { nombre: '', leido: null, archivos: [] }
let lecturaNotas = null

// Las carpetas que MindMap usa por su cuenta: lo que hay ahí no está pendiente.
const NOTAS_FUERA = ['papelera', 'archived', 'adjuntos']

const hayNotas = () => !!notasHandle || !!NOTAS.leido

/* ---------- Markdown ---------- */

const RE_CASILLA = /^(\s*(?:[-*+]|\d{1,9}[.)])\s+\[)([ xX])(\]\s+)(.*\S)\s*$/

// Mismas reglas que MindMap: ni la cabecera YAML ni los bloques de código son tareas.
function leeCasillas (texto) {
  const L = texto.split('\n')
  const out = []
  let seccion = ''
  let cerca = null
  let i = 0
  if (/^---\s*$/.test(L[0])) {
    const fin = L.findIndex((l, j) => j > 0 && /^(---|\.\.\.)\s*$/.test(l))
    if (fin > 0) i = fin + 1
  }
  for (; i < L.length; i++) {
    const c = /^\s*(`{3,}|~{3,})(.*)$/.exec(L[i])
    if (cerca) {
      if (c && c[1][0] === cerca[0] && c[1].length >= cerca.length && !c[2].trim()) cerca = null
      continue
    }
    if (c) { cerca = c[1]; continue }
    const h = /^ {0,3}#{1,6}\s+(.*?)\s*#*\s*$/.exec(L[i])
    if (h) { seccion = limpiaMd(h[1]); continue }
    const m = RE_CASILLA.exec(L[i])
    if (m) out.push({ linea: i, crudo: L[i], texto: limpiaMd(m[4]), seccion, hecha: m[2] !== ' ' })
  }
  return out
}

function limpiaMd (s) {
  return s
    .replace(/!?\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/!?\[\[([^\]]+)\]\]/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|==|`)(.+?)\1/g, '$2')
    .trim()
}

/* ---------- carpeta ---------- */

async function cargaNotas () {
  try {
    const n = await idbGet('meta', 'notas')
    if (n) NOTAS = n
    // Lo marcado en la sesión anterior ya no hace falta enseñarlo tachado.
    for (const a of NOTAS.archivos) for (const t of a.tareas) delete t.tocada
  } catch (e) {
    status('No se pudo leer la copia local de las listas: ' + e.message, true)
  }
}

async function eligeNotas () {
  if (!haySelector()) {
    status('Este navegador no deja elegir carpetas. Usa Chrome.', true)
    return
  }
  if (pickerBusy) return
  pickerBusy = true
  try {
    const h = await window.showDirectoryPicker({ id: 'gm-notas', mode: 'readwrite' })
    if (!await permiso(h, true)) { status('No has dado permiso sobre la carpeta de listas.', true); return }
    if (lecturaNotas) await lecturaNotas
    notasHandle = h
    notasDormida = false
    NOTAS = { nombre: h.name, leido: null, archivos: [] }
    await idbSet('meta', 'notasRoot', h)
    await leeNotas()
  } catch (e) {
    if (e.name !== 'AbortError') status('No se pudo abrir la carpeta de listas: ' + e.message, true)
  } finally { pickerBusy = false }
}

async function reconectaNotas (pedir) {
  if (notasHandle) return true
  try {
    const h = await idbGet('meta', 'notasRoot')
    if (!h) return false
    if (await permiso(h, pedir)) notasHandle = h
    notasDormida = !notasHandle
  } catch (e) {
    status('No se pudo recuperar la carpeta de listas: ' + e.message, true)
  }
  return !!notasHandle
}

async function olvidaNotas () {
  if (lecturaNotas) await lecturaNotas
  notasHandle = null
  notasDormida = false
  NOTAS = { nombre: '', leido: null, archivos: [] }
  await idbDel('meta', 'notasRoot')
  await idbDel('meta', 'notas')
}

async function recorreNotas (dir, ruta, out) {
  for await (const [nombre, h] of dir.entries()) {
    if (nombre.startsWith('.')) continue
    if (h.kind === 'directory') {
      if (!NOTAS_FUERA.includes(nombre.toLowerCase())) await recorreNotas(h, ruta + nombre + '/', out)
    } else if (/\.md$/i.test(nombre)) out.push({ ruta: ruta + nombre, h })
  }
  return out
}

function leeNotas () {
  if (!notasHandle) return Promise.resolve()
  if (!lecturaNotas) lecturaNotas = leeNotasYa().finally(() => { lecturaNotas = null })
  return lecturaNotas
}

async function leeNotasYa () {
  try {
    const fichas = await recorreNotas(notasHandle, '', [])
    const antes = new Map(NOTAS.archivos.map(a => [a.ruta, a]))
    let fallos = 0
    const leidos = await enCola(fichas, CFG.MAX_PARALELO, async ({ ruta, h }) => {
      const viejo = antes.get(ruta)
      try {
        const f = await h.getFile()
        if (viejo && viejo.mtime === f.lastModified) return viejo
        return { ruta, mtime: f.lastModified, tareas: leeCasillas(await f.text()) }
      } catch (e) {
        fallos++
        return viejo || null
      }
    })
    NOTAS.archivos = leidos.filter(Boolean).sort((a, b) => a.ruta.localeCompare(b.ruta, 'es', { numeric: true }))
    NOTAS.leido = ahora()
    await idbSet('meta', 'notas', NOTAS)
    if (fallos) status(`No se pudieron leer ${fallos} nota(s) de las listas. Vuelve a intentarlo con «Releer».`, true)
  } catch (e) {
    status('No se pudo leer la carpeta de listas: ' + e.message, true)
  }
  repinta()
}

/* ---------- consultas ---------- */

const tituloNota = ruta => ruta.split('/').pop().replace(/\.md$/i, '')
const carpetaNota = ruta => ruta.split('/').slice(0, -1).join(' / ')
const pendientesNota = a => a.tareas.filter(t => !t.hecha)
const notasPendientes = () => NOTAS.archivos.filter(a => pendientesNota(a).length)
const cuentaNotas = () => NOTAS.archivos.reduce((n, a) => n + pendientesNota(a).length, 0)

/* ---------- marcar ---------- */

// Se relee el archivo justo antes de escribir: MindMap u otro editor pueden haberlo
// cambiado. Si la línea ya no se puede identificar sin dudas, no se toca nada.
async function marcaCasilla (ruta, linea) {
  if (lecturaNotas) await lecturaNotas
  const a = NOTAS.archivos.find(x => x.ruta === ruta)
  const t = a && a.tareas.find(x => x.linea === linea)
  if (!t) return
  if (!await reconectaNotas(true)) {
    status('Sin permiso sobre la carpeta de listas no se puede marcar.', true)
    return
  }
  try {
    const partes = ruta.split('/')
    let dir = notasHandle
    for (const p of partes.slice(0, -1)) dir = await dir.getDirectoryHandle(p)
    const fh = await dir.getFileHandle(partes[partes.length - 1])
    const L = (await (await fh.getFile()).text()).split('\n')

    let n = t.linea
    if (L[n] !== t.crudo) {
      n = L.indexOf(t.crudo)
      if (n < 0 || L.indexOf(t.crudo, n + 1) >= 0) {
        await leeNotas()
        status('Esa nota ha cambiado por fuera. Se ha vuelto a leer: márcala otra vez.', true)
        return
      }
    }
    L[n] = L[n].replace(RE_CASILLA, (todo, ini, x) => ini + (x === ' ' ? 'x' : ' ') + todo.slice(ini.length + 1))
    const texto = L.join('\n')
    const w = await fh.createWritable()
    await w.write(texto)
    await w.close()

    const tocadas = new Set(a.tareas.filter(x => x.tocada).map(x => x.crudo))
    a.tareas = leeCasillas(texto)
    for (const x of a.tareas) if (x.linea === n || tocadas.has(x.crudo)) x.tocada = true
    a.mtime = (await fh.getFile()).lastModified
    await idbSet('meta', 'notas', NOTAS)
  } catch (e) {
    status('No se pudo guardar la nota: ' + e.message, true)
  }
}
