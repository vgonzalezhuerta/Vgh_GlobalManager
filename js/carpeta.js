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
// Copias que ha dejado Syncthing: [{ ruta, principal }]. No son listas y no se leen como tales.
let CONFLICTOS = []
// Chrome falla si se abren dos selectores a la vez.
let pickerBusy = false

const ENTRADA = 'Entrada.md'
// Las carpetas que MindMap usa por su cuenta.
const FUERA = ['papelera', 'archived', 'adjuntos']
// Con punto delante, para que MindMap no la enseñe en su lista.
const PAPELERA = '.papelera'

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
// Android puede retirar el permiso con la app abierta en segundo plano: se mira cada vez. Un toque
// puede pedirlo por dos sitios a la vez (el primer toque y lo que se ha tocado): es un solo aviso.
let pidiendo = null
let ofrecido = false
function reconecta (pedir) {
  if (!pedir) return pidiendo || miraPermiso(false)
  if (!pidiendo) pidiendo = miraPermiso(true).finally(() => { pidiendo = null })
  return pidiendo
}
async function miraPermiso (pedir) {
  try {
    const h = raiz || await idbGet('meta', 'notasRoot')
    const si = !!h && await permiso(h, pedir)
    if (raiz && !si) ofrecido = false
    raiz = si ? h : null
    dormida = !!h && !si
  } catch (e) {
    status('No se pudo recuperar la carpeta de listas: ' + e.message, true)
  }
  return !!raiz
}

// Pedir permiso exige un gesto, así que no se puede al cargar: se pide con el primer toque, sea
// donde sea, y lo tocado hace además lo suyo. Si se rechaza no se insiste; queda el botón.
document.addEventListener('click', ev => {
  if (!dormida || ofrecido || pickerBusy) return
  if (ev.target.closest('a[target], #a-carpeta, #ver')) return    // abren otra app u otro selector
  ofrecido = true
  if (ev.target.closest('#sync, [data-banda="reconectar"]')) return    // ya lo piden ellos
  sincroniza(true).then(muestraViaje)
}, true)

async function olvidaCarpeta () {
  await enSerie(async () => {
    raiz = null
    dormida = false
    LISTAS = { nombre: '', leido: null, archivos: [] }
    CONFLICTOS = []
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

async function recorre (dir, ruta, out, conflictos = []) {
  for await (const [nombre, h] of dir.entries()) {
    if (nombre.startsWith('.')) continue
    if (h.kind === 'directory') {
      if (!FUERA.includes(nombre.toLowerCase())) await recorre(h, ruta + nombre + '/', out, conflictos)
    } else if (RE_CONFLICTO.test(nombre)) conflictos.push({ ruta: ruta + nombre, principal: ruta + nombre.replace(RE_CONFLICTO, '$1$2') })
    else if (/\.md$/i.test(nombre)) out.push({ ruta: ruta + nombre, h })
  }
  return out
}

async function leeTodo () {
  const conflictos = []
  const fichas = await recorre(raiz, '', [], conflictos)
  CONFLICTOS = conflictos.sort((a, b) => a.ruta.localeCompare(b.ruta, 'es'))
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
    await enSerie(escondePapelera)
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

// Lo que ha escrito el último `guarda()`, para poder deshacerlo.
let cambios = []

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
  if (texto !== antes) {
    a.mtime = await escribeBlob(dir, nombre, texto)
    if (antes !== null) cambios.push({ ruta, antes, despues: texto })
  }
  a.texto = texto
  a.md = leeMd(texto, ruta)
  await guardaCopia()
}

// Todo cambio que pide el usuario pasa por aquí. Devuelve los cambios hechos, o false.
async function guarda (fn) {
  if (!await reconecta(true)) {
    status(dormida ? 'Sin permiso sobre la carpeta de listas no se puede guardar.' : 'Elige antes la carpeta de listas.', true)
    return false
  }
  try {
    const hechos = await enSerie(async () => { cambios = []; await fn(); return cambios })
    pintaSync('ok')
    return hechos
  } catch (e) {
    if (e instanceof ListaCambiada) await sincroniza(false)
    status(e instanceof ListaCambiada ? e.message : 'No se pudo guardar: ' + e.message, true)
    return false
  }
}

// La acción «Deshacer» de un aviso. Si el archivo ya no está como lo dejó el cambio, no se toca.
const deshaz = hechos => ({
  texto: 'Deshacer',
  fn: async () => {
    const ok = await guarda(async () => {
      for (const c of hechos.slice().reverse()) {
        await escribeLista(c.ruta, disco => {
          if (disco !== c.despues) throw new ListaCambiada('La lista ha cambiado después y ya no se puede deshacer.')
          return c.antes
        })
      }
    })
    if (ok) status('Deshecho.')
    repinta()
  }
})

/* ---------- renombrar y borrar listas ---------- */

async function quitaArchivo (ruta) {
  const partes = ruta.split('/')
  const nombre = partes.pop()
  await (await dirDe(partes)).removeEntry(nombre)
  LISTAS.archivos = LISTAS.archivos.filter(a => a.ruta !== ruta)
  await guardaCopia()
}

const sinMd = r => r.replace(/\.md$/i, '')

// En Android no hay forma fiable de renombrar un archivo: se escribe el nuevo y se quita el
// viejo, en ese orden. Llamar desde dentro de `guarda()`.
async function renombraLista (ruta, nueva) {
  let texto
  await escribeLista(ruta, x => { texto = x; return x })
  const unica = !LISTAS.archivos.some(a => a.ruta !== ruta && nombreLista(a.ruta).toLowerCase() === nombreLista(ruta).toLowerCase())
  const final = retitula(texto, nombreLista(ruta), nombreLista(nueva))
  if (ruta.toLowerCase() === nueva.toLowerCase()) {
    // Android y Windows no distinguen mayúsculas: «casa» y «Casa» son el mismo archivo.
    const tmp = sinMd(nueva) + ' (renombrando).md'
    await escribeLista(tmp, () => final, 'nueva')
    await quitaArchivo(ruta)
    await escribeLista(nueva, () => final, 'nueva')
    await quitaArchivo(tmp)
  } else {
    await escribeLista(nueva, () => final, 'nueva')
    await quitaArchivo(ruta)
  }
  for (const a of LISTAS.archivos.slice()) {
    // Con otra lista del mismo nombre, `[[Nombre]]` a secas podría ser la otra.
    const cambia = x => unica ? cambiaEnlaces(x, sinMd(ruta), sinMd(nueva)) : x
    if (cambia(a.texto) !== a.texto) await escribeLista(a.ruta, cambia)
  }
}

async function nombreLibreEn (dir, nombre) {
  let n = nombre
  for (let i = 2; ; i++) {
    try { await dir.getFileHandle(n) } catch (e) { if (e.name === 'NotFoundError') return n; throw e }
    n = nombre.replace(/(\.[^.]*)?$/, x => ' ' + i + x)
  }
}

// Hasta la v13 la papelera iba sin punto y salía en MindMap. Se pasa archivo a archivo: se
// copia, se comprueba y solo entonces se borra el de antes.
async function escondePapelera () {
  if (!raiz) return
  let vieja
  try { vieja = await raiz.getDirectoryHandle('papelera') } catch (e) {
    if (e.name === 'NotFoundError' || e.name === 'TypeMismatchError') return
    throw e
  }
  const pasa = async (de, partes) => {
    const a = await dirDe(partes, true)
    const dentro = []
    for await (const x of de.entries()) dentro.push(x)
    for (const [nombre, h] of dentro) {
      if (h.kind === 'directory') { await pasa(h, [...partes, nombre]); await de.removeEntry(nombre); continue }
      const f = await h.getFile()
      const n = await nombreLibreEn(a, nombre)
      await escribeBlob(a, n, f)
      if ((await (await a.getFileHandle(n)).getFile()).size !== f.size) throw new Error('no se pudo copiar bien ' + nombre)
      await de.removeEntry(nombre)
    }
  }
  try {
    await pasa(vieja, [PAPELERA])
    await raiz.removeEntry('papelera')
  } catch (e) {
    status('La carpeta «papelera» sigue a la vista en MindMap, sin perder nada: ' + e.message + '. Se volverá a intentar.', true)
  }
}

// Como MindMap, borrar es mover a la papelera. Devuelve cómo deshacerlo.
async function borraLista (ruta) {
  let texto
  let copia
  const ok = await guarda(async () => {
    await escribeLista(ruta, x => { texto = x; return x })
    const partes = [PAPELERA, ...ruta.split('/')]
    const nombre = partes.pop()
    const dir = await dirDe(partes, true)
    const n = await nombreLibreEn(dir, nombre)
    await escribeBlob(dir, n, texto)
    copia = { dir, n }
    await quitaArchivo(ruta)
  })
  return ok && {
    texto: 'Deshacer',
    fn: async () => {
      if (await guarda(async () => {
        await escribeLista(ruta, () => texto, 'nueva')
        await copia.dir.removeEntry(copia.n)
      })) status('Lista recuperada.')
      repinta()
    }
  }
}

/* ---------- copias en conflicto ---------- */

// Junta la copia con su lista, o solo la aparta. En los dos casos acaba en la papelera, y solo
// se quita de su sitio cuando la lista está escrita y la copia comprobada.
async function resuelveConflicto (c, juntar) {
  const partes = c.ruta.split('/')
  const nombre = partes.pop()
  let dir, suyo, pap, distintos, nueva
  const hechos = await guarda(async () => {
    dir = await dirDe(partes)
    try { suyo = await (await (await dir.getFileHandle(nombre)).getFile()).text() } catch (e) {
      if (e.name === 'NotFoundError') throw new ListaCambiada('Esa copia ya no está: se habrá resuelto en otro dispositivo.')
      throw e
    }
    nueva = juntar && !listaDe(c.principal)
    if (juntar) {
      await escribeLista(c.principal, disco => {
        const r = juntaListas(disco, suyo)
        distintos = r.distintos
        return r.texto
      }, 'si falta')
    }
    const d = await dirDe([PAPELERA, ...partes], true)
    pap = { dir: d, n: await nombreLibreEn(d, nombre) }
    await escribeBlob(d, pap.n, suyo)
    if (await (await (await d.getFileHandle(pap.n)).getFile()).text() !== suyo) throw new Error('la copia de la papelera no ha quedado bien')
    await dir.removeEntry(nombre)
  })
  if (!hechos) return
  await sincroniza(false)
  const lista = nombreLista(c.principal)
  status(!juntar ? 'Copia apartada en la papelera.' : distintos
    ? `«${lista}» juntada. En ${distintos} dato(s) distintos vale lo que ya tenía.` : `«${lista}» juntada.`, false, {
    texto: 'Deshacer',
    fn: async () => {
      const ok = await guarda(async () => {
        for (const h of hechos) {
          await escribeLista(h.ruta, disco => {
            if (disco !== h.despues) throw new ListaCambiada('La lista ha cambiado después y ya no se puede deshacer.')
            return h.antes
          })
        }
        await escribeBlob(dir, nombre, suyo)
        if (nueva) {
          await escribeLista(c.principal, disco => {
            if (disco !== suyo) throw new ListaCambiada('La lista ha cambiado después y ya no se puede deshacer.')
            return disco
          })
          await quitaArchivo(c.principal)
        }
        await pap.dir.removeEntry(pap.n)
      })
      await sincroniza(false)
      if (ok) status('Deshecho.')
    }
  })
}

/* ---------- tareas encadenadas ---------- */

const clave = s => s.normalize('NFC').toLowerCase()

// A qué lista lleva `[[destino]]`, con las reglas de MindMap: el nombre o el final de la ruta.
function buscaLista (destino) {
  const d = clave(sinMd(destino)).replace(/^\/+/, '')
  return LISTAS.archivos.find(a => clave(sinMd(a.ruta)) === d) ||
    LISTAS.archivos.find(a => clave(sinMd(a.ruta)).endsWith('/' + d)) || null
}

const destinoLista = ruta => {
  const n = nombreLista(ruta)
  return LISTAS.archivos.filter(a => clave(nombreLista(a.ruta)) === clave(n)).length > 1 ? sinMd(ruta) : n
}

const mismoTitulo = (t, titulo) => clave(textoEnlace(t.title)) === clave(textoEnlace(titulo))
const enlaceTarea = (ruta, sec, titulo) => enlaceA(destinoLista(ruta), sec ? sec.crudoNombre : '', titulo)
const enlaceDe = t => enlaceTarea(t.ruta, listaDe(t.ruta).md.secciones.find(s => s.linea === t.seccionLinea), t.title)

// Como no hay ids, se busca por lista, apartado y texto. Si se movió desde MindMap, vale la
// única que se llame igual en cualquier otra lista.
function buscaCadena (c) {
  const a = buscaLista(c.destino)
  const suyas = a ? a.md.tareas.filter(t => mismoTitulo(t, c.titulo)) : []
  const sec = clave(limpiaMd(c.sec))
  const t = suyas.find(x => clave(x.seccion) === sec && !x.hecha) || suyas.find(x => clave(x.seccion) === sec) ||
    suyas.find(x => !x.hecha) || suyas[0]
  if (t) return t
  const otras = todas().filter(x => mismoTitulo(x, c.titulo))
  return otras.length === 1 ? otras[0] : null
}

const igualTarea = (a, b) => !!a && !!b && a.ruta === b.ruta && a.linea === b.linea
const quienEncadena = t => todas().filter(x => x.bloque.includes('🔗') && cadenasDe(x.bloque).some(c => igualTarea(buscaCadena(c), t)))

// Hay que llamarla antes de cambiar la tarea, que es cuando los enlaces aún la encuentran. Lo
// que devuelve los corrige después; las dos cosas, dentro del mismo `guarda()`.
function siguenCadenas (t) {
  const suyos = new Set()
  const clv = c => JSON.stringify([c.destino, c.sec, c.titulo])
  for (const a of LISTAS.archivos) {
    if (a.texto.includes('🔗')) cambiaCadenas(a.texto, c => { if (igualTarea(buscaCadena(c), t)) suyos.add(clv(c)) })
  }
  return async (ruta, sec, titulo) => {
    if (!suyos.size) return
    const cambia = x => cambiaCadenas(x, c => suyos.has(clv(c)) ? enlaceTarea(ruta, sec, titulo) : null)
    for (const a of LISTAS.archivos.slice()) if (cambia(a.texto) !== a.texto) await escribeLista(a.ruta, cambia)
  }
}

async function cambiaNombreSeccion (ruta, sec, nombre) {
  const es = d => { const a = buscaLista(d); return !!a && a.ruta === ruta }
  await escribeLista(ruta, x => renombraSeccion(x, sec, nombre))
  const cambia = x => cambiaEnlacesSeccion(x, es, sec.nombre, nombre)
  for (const a of LISTAS.archivos.slice()) if (cambia(a.texto) !== a.texto) await escribeLista(a.ruta, cambia)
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
