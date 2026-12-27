'use strict'

// La carpeta entera de MindMap, solo para enlazar: de ella se leen los nombres de las notas y
// los títulos de la que se elija. Es aparte de la de listas porque el navegador no deja subir
// de una carpeta a la que la contiene. No se escribe nunca.
let mapaRaiz = null
let MAPA = { nombre: '', notas: [] }

async function cargaMapa () {
  try {
    MAPA = await idbGet('meta', 'mapa') || MAPA
    mapaRaiz = await idbGet('meta', 'mapaRoot') || null
  } catch (e) { status('No se pudo recuperar la carpeta de MindMap: ' + e.message, true) }
}

async function permisoMapa (pedir) {
  const o = { mode: 'read' }
  if (!mapaRaiz) return false
  if (await mapaRaiz.queryPermission(o) === 'granted') return true
  return pedir && await mapaRaiz.requestPermission(o) === 'granted'
}

async function eligeMapa () {
  if (!haySelector()) { status('Este navegador no deja elegir carpetas. Usa Chrome.', true); return false }
  if (pickerBusy) return false
  pickerBusy = true
  try {
    const h = await window.showDirectoryPicker({ id: 'gm-mindmap', mode: 'read' })
    mapaRaiz = h
    MAPA = { nombre: h.name, notas: [] }
    await idbSet('meta', 'mapaRoot', h)
    await leeMapa(true)
    return true
  } catch (e) {
    if (e.name !== 'AbortError') status('No se pudo abrir la carpeta de MindMap: ' + e.message, true)
    return false
  } finally { pickerBusy = false }
}

// Devuelve si se ha podido leer. Sin permiso se sigue con los nombres de la última vez.
async function leeMapa (pedir) {
  if (!await permisoMapa(pedir)) return false
  const l = await recorre(mapaRaiz, '', [])
  MAPA = { nombre: mapaRaiz.name, notas: l.map(x => x.ruta).sort((a, b) => a.localeCompare(b, 'es', { numeric: true })) }
  await idbSet('meta', 'mapa', MAPA)
  return true
}

async function olvidaMapa () {
  mapaRaiz = null
  MAPA = { nombre: '', notas: [] }
  await idbDel('meta', 'mapaRoot')
  await idbDel('meta', 'mapa')
}

// Las listas de esta app también son notas de MindMap: si están en las dos carpetas, salen una vez.
function notasParaEnlazar () {
  const suya = r => LISTAS.archivos.find(a => r === a.ruta || r.endsWith('/' + a.ruta))
  const ns = MAPA.notas.map(ruta => ({ ruta, lista: suya(ruta) || null }))
  for (const a of LISTAS.archivos) if (!ns.some(n => n.lista === a)) ns.push({ ruta: a.ruta, lista: a })
  const veces = new Map()
  for (const n of ns) { const k = clave(nombreLista(n.ruta)); veces.set(k, (veces.get(k) || 0) + 1) }
  // El nombre a secas si no hay otra igual; si la hay, con su carpeta.
  return ns.map(n => Object.assign(n, {
    nombre: nombreLista(n.ruta),
    destino: veces.get(clave(nombreLista(n.ruta))) > 1 ? sinMd(n.ruta) : nombreLista(n.ruta)
  }))
}

async function titulosDe (n) {
  let md = n.lista && n.lista.md
  if (!md) {
    if (!await permisoMapa(true)) throw new Error('falta el permiso sobre la carpeta de MindMap')
    const partes = n.ruta.split('/')
    let d = mapaRaiz
    for (const p of partes.slice(0, -1)) d = await d.getDirectoryHandle(p)
    md = leeMd(await (await (await d.getFileHandle(partes[partes.length - 1])).getFile()).text())
  }
  return (md.titulo ? [md.titulo] : []).concat(md.secciones).filter(s => s.crudoNombre && anclaEnlace(s.crudoNombre))
}

// Lo que va tras la almohadilla no se envía al servidor: el nombre de la nota no sale del dispositivo.
const urlMindMap = (dest, sec) => APPS[0].url + '#abre=' + encodeURIComponent(dest + (sec ? '#' + sec : ''))
