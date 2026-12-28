'use strict'

// Leer y modificar el Markdown de una lista. Son funciones puras: reciben el texto del
// archivo y devuelven otro, tocando solo las líneas de la tarea afectada. El formato está
// en FORMATO-datos.md.

const RE_CASILLA = /^(\s*(?:[-*+]|\d{1,9}[.)])\s+\[)([ xX])(\]\s+)(.*\S)\s*$/
const RE_PUNTO = /^(\s*(?:[-*+]|\d{1,9}[.)])\s+)(.*\S)\s*$/
const RE_TITULO = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/

const RE_FECHA = /\s*📅\uFE0F?\s*(\d{4}-\d{2}-\d{2})/u
const RE_HORA = /\s*⏰\uFE0F?\s*(\d{1,2}:\d{2})/u
const RE_REPITE = /\s*🔁\uFE0F?\s*cada (?:(\d+) )?(días|día|semanas|semana|meses|mes|años|año)( desde que se hace)?(?!\p{L})/iu
const RE_PRIORIDAD = /\s*([🔺⏫🔼🔽⏬])\uFE0F?/u

class ListaCambiada extends Error {}

const sangria = l => {
  let n = 0
  for (const c of l) { if (c === ' ') n++; else if (c === '\t') n += 4; else break }
  return n
}

function limpiaMd (s) {
  return s
    .replace(/!?\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/!?\[\[([^\]]+)\]\]/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|==|`)(.+?)\1/g, '$2')
    .trim()
}

function unidadDe (palabra) {
  const p = palabra.toLowerCase()
  return Object.keys(UNIDADES).find(u => UNIDADES[u].includes(p))
}

// Lo que no se reconoce se queda en el título: así nunca se pierde al volver a escribir.
function leeCampos (resto) {
  const c = { due: null, time: null, repeat: null, pri: '' }
  const saca = (re, fn) => { resto = resto.replace(re, (...m) => { fn(m); return '' }) }
  saca(RE_FECHA, m => { c.due = m[1] })
  saca(RE_HORA, m => { c.time = m[1].padStart(5, '0') })
  saca(RE_REPITE, m => {
    c.repeat = { n: Number(m[1]) || 1, unit: unidadDe(m[2]), from: m[3] ? 'done' : 'due' }
  })
  saca(RE_PRIORIDAD, m => { c.pri = m[1] })
  c.crudoTitulo = resto.trim()
  c.title = limpiaMd(c.crudoTitulo) || c.crudoTitulo
  c.priority = '🔺⏫'.includes(c.pri) && c.pri ? 2 : c.pri === '🔼' ? 1 : 0
  return c
}

const escribeCampos = d => [
  d.crudoTitulo.replace(/\s+/g, ' ').trim(),
  d.pri,
  d.due && '📅 ' + d.due,
  d.time && '⏰ ' + d.time,
  d.repeat && '🔁 ' + fmtPeriodo(d.repeat)
].filter(Boolean).join(' ')

// Mismas reglas que MindMap: ni la cabecera YAML ni los bloques de código son tareas, y a
// un punto le pertenece lo que va debajo con más sangría.
function leeMd (texto, ruta = '') {
  const L = texto.split('\n')
  const md = { L, eol: texto.includes('\r\n') ? '\r' : '', inicio: 0, titulo: null, secciones: [], tareas: [], puntos: [] }
  let sec = null
  let cerca = null
  let hasta = 0
  if (/^---\s*$/.test(L[0])) {
    const fin = L.findIndex((l, j) => j > 0 && /^(---|\.\.\.)\s*$/.test(l))
    if (fin > 0) md.inicio = fin + 1
  }
  for (let i = md.inicio; i < L.length; i++) {
    const c = /^\s*(`{3,}|~{3,})(.*)$/.exec(L[i])
    if (cerca) {
      if (c && c[1][0] === cerca[0] && c[1].length >= cerca.length && !c[2].trim()) cerca = null
      continue
    }
    if (c) { cerca = c[1]; continue }
    // Un título dentro de los detalles de una tarea es texto suyo: no empieza un apartado.
    const h = i >= hasta && RE_TITULO.exec(L[i])
    if (h) {
      const s = { linea: i, nivel: h[1].length, nombre: limpiaMd(h[2]), crudoNombre: h[2] }
      if (s.nivel === 1 && !md.titulo && !md.secciones.length && !md.tareas.length) md.titulo = s
      else { md.secciones.push(s); sec = s }
      continue
    }
    const m = RE_CASILLA.exec(L[i])
    if (m) {
      const s0 = sangria(L[i])
      let fin = i + 1
      for (let j = i + 1; j < L.length; j++) {
        if (!L[j].trim()) continue
        if (sangria(L[j]) <= s0 + 1) break
        fin = j + 1
      }
      md.tareas.push(Object.assign(leeCampos(m[4]), {
        ruta, linea: i, crudo: L[i], fin, prefijo: m[1], hecha: m[2] !== ' ',
        seccion: sec ? sec.nombre : '', seccionLinea: sec ? sec.linea : null
      }))
      hasta = Math.max(hasta, fin)
    } else if (i >= hasta && RE_PUNTO.test(L[i])) md.puntos.push(i)
  }
  for (const t of md.tareas) {
    const hija = md.tareas.find(x => x.linea > t.linea && x.linea < t.fin)
    t.finPropio = hija ? hija.linea : t.fin
    t.bloque = sinSangria(L.slice(t.linea + 1, t.fin))
    t.detalle = hija ? sinSangria(L.slice(t.linea + 1, t.finPropio)) : t.bloque
  }
  return md
}

function sinSangria (ls) {
  const con = ls.filter(l => l.trim())
  if (!con.length) return ''
  const corta = Math.min(...con.map(l => /^\s*/.exec(l)[0].length))
  return ls.map(l => l.slice(corta).replace(/\r$/, '')).join('\n').trimEnd()
}

/* ---------- localizar ---------- */

// Entre que se pintó y que se escribe, MindMap u otro editor pueden haber cambiado el
// archivo. Si la línea ya no se identifica sin dudas, no se toca nada.
function localiza (md, ref) {
  const t = md.tareas.find(x => x.linea === ref.linea && x.crudo === ref.crudo)
  if (t) return t
  const iguales = md.tareas.filter(x => x.crudo === ref.crudo)
  if (iguales.length === 1) return iguales[0]
  throw new ListaCambiada('Esa lista ha cambiado por fuera y la tarea ya no está igual. Se ha vuelto a leer: repítelo.')
}

function localizaSeccion (md, sec) {
  if (!sec) return null
  const s = md.secciones.find(x => x.linea === sec.linea && x.nombre === sec.nombre) ||
    md.secciones.find(x => x.nombre === sec.nombre)
  if (!s) throw new ListaCambiada('Ese apartado ya no está en la lista. Se ha vuelto a leer: repítelo.')
  return s
}

/* ---------- modificar ---------- */

function montaTarea (d, prefijo, hecha, eol) {
  const margen = ' '.repeat(sangria(prefijo) + prefijo.trimStart().length - 1)
  const debajo = (d.bloque || '').trimEnd()
  return [`${prefijo}${hecha ? 'x' : ' '}] ${escribeCampos(d)}`]
    .concat(debajo ? debajo.split('\n').map(l => l.trim() ? margen + l.trimEnd() : '') : [])
    .map(l => l + eol)
}

// Mete líneas ya montadas (sin salto) antes de una tarea o, sin ella, al final del apartado.
function meteLineas (texto, sec, antes, lineas) {
  const md = leeMd(texto)
  const { L, eol } = md
  const nuevas = lineas.map(l => l + eol)
  if (antes) {
    L.splice(localiza(md, antes).linea, 0, ...nuevas)
    return L.join('\n')
  }
  const cab = localizaSeccion(md, sec) || md.titulo
  const ini = cab ? cab.linea + 1 : md.inicio
  const sig = md.secciones.find(x => x.linea >= ini)
  const fin = sig ? sig.linea : L.length
  let en = fin
  while (en > ini && !L[en - 1].trim()) en--
  // Entre el título y la primera tarea, una línea en blanco: la que haya o una nueva.
  if (en === ini && cab) { if (en + 1 < fin) en++; else nuevas.unshift(eol) }
  // Sin línea en blanco detrás, el título siguiente queda pegado a la tarea.
  if (en === fin) nuevas.push(sig ? eol : '')
  if (en === L.length && en > 0 && eol && !L[en - 1].endsWith(eol)) L[en - 1] += eol
  L.splice(en, 0, ...nuevas)
  return L.join('\n')
}

// Una línea suelta al principio de la nota, debajo de su título.
function meteEnlace (texto, enlace) {
  const { L, titulo, inicio, eol } = leeMd(texto)
  const en = titulo ? titulo.linea + 1 : inicio
  if (en === L.length && en) L[en - 1] = L[en - 1].replace(/\r$/, '') + eol
  const nuevas = (en ? [eol] : []).concat(enlace + eol)
  if (en === L.length) nuevas.push('')
  else if (L[en].trim()) nuevas.push(eol)
  L.splice(en, 0, ...nuevas)
  return L.join('\n')
}

const insertaTarea = (texto, sec, d, hecha = false) =>
  meteLineas(texto, sec, null, montaTarea(d, '- [', hecha, ''))

// Quita líneas sin dejar dos en blanco seguidas donde estaban. Devuelve cuántas ha quitado.
function quitaLineas (L, desde, hasta) {
  let n = hasta - desde
  L.splice(desde, n)
  if (desde > 0 && desde < L.length && !L[desde].trim() && !L[desde - 1].trim()) { L.splice(desde, 1); n++ }
  return n
}

// Las líneas de la tarea tal cual, con lo que tiene debajo y sin su sangría: una subtarea
// que se saca de su sitio pasa a ser una tarea normal.
function cortaTarea (texto, ref) {
  const { L, tareas } = leeMd(texto)
  const t = localiza({ tareas }, ref)
  const margen = /^\s*/.exec(t.crudo)[0].length
  const lineas = L.slice(t.linea, t.fin).map(l =>
    l.replace(/\r$/, '').slice(Math.min(margen, /^\s*/.exec(l)[0].length)))
  const quitadas = quitaLineas(L, t.linea, t.fin)
  return { texto: L.join('\n'), lineas, t, quitadas }
}

const quitaTarea = (texto, ref) => cortaTarea(texto, ref).texto

function mueveTarea (texto, ref, sec, antes) {
  const md = leeMd(texto)
  const s = localizaSeccion(md, sec)
  const a = antes && localiza(md, antes)
  const c = cortaTarea(texto, ref)
  if (a && a.linea >= c.t.linea && a.linea < c.t.fin) return texto
  const baja = x => x && Object.assign({}, x, { linea: x.linea > c.t.linea ? x.linea - c.quitadas : x.linea })
  return meteLineas(c.texto, baja(s), baja(a), c.lineas)
}

/* ---------- apartados ---------- */

const limpiaSeccion = s => s.replace(/\s+/g, ' ').replace(/^[# ]+|[# ]+$/g, '')

function nuevaSeccion (texto, nombre) {
  const { eol } = leeMd(texto)
  const t = texto.trimEnd()
  return (t ? t + eol + '\n' + eol + '\n' : '') + '## ' + nombre + eol + '\n'
}

function renombraSeccion (texto, sec, nombre) {
  const md = leeMd(texto)
  const s = localizaSeccion(md, sec)
  md.L[s.linea] = '#'.repeat(s.nivel) + ' ' + nombre + (md.L[s.linea].endsWith('\r') ? '\r' : '')
  return md.L.join('\n')
}

// El apartado llega hasta el siguiente título, sea del nivel que sea: aquí no hay más
// niveles que lista, apartado y tarea.
function borraSeccion (texto, sec) {
  const md = leeMd(texto)
  const s = localizaSeccion(md, sec)
  const sig = md.secciones.find(x => x.linea > s.linea)
  quitaLineas(md.L, s.linea, sig ? sig.linea : md.L.length)
  return sig ? md.L.join('\n') : md.L.join('\n').trimEnd() + md.eol + '\n'
}

/* ---------- nombre de la lista ---------- */

function retitula (texto, viejo, nuevo) {
  const { L, titulo } = leeMd(texto)
  if (!titulo || titulo.nombre !== viejo) return texto
  L[titulo.linea] = '# ' + nuevo + (L[titulo.linea].endsWith('\r') ? '\r' : '')
  return L.join('\n')
}

// `[[Lista]]`, `[[Lista|otro texto]]`, `[[Lista#Apartado]]` y `[[Carpeta/Lista]]`.
function cambiaEnlaces (texto, viejo, nuevo) {
  const base = r => r.split('/').pop()
  const igual = (a, b) => a.trim().normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase()
  return texto.replace(/\[\[([^\]|#\n]+)(?=[\]|#])/g, (todo, dest) =>
    igual(dest, base(viejo)) ? '[[' + base(nuevo) : igual(dest, viejo) ? '[[' + nuevo : todo)
}

/* ---------- editar una tarea ---------- */

function editaTarea (texto, ref, d) {
  const md = leeMd(texto)
  const t = localiza(md, ref)
  const nuevas = montaTarea(d, t.prefijo, t.hecha, md.eol)
  // El bloque solo se reescribe si se ha tocado, para respetar su sangría original.
  if (d.bloque === t.bloque) md.L[t.linea] = t.linea === md.L.length - 1 ? nuevas[0].replace(/\r$/, '') : nuevas[0]
  else {
    if (t.fin === md.L.length) nuevas.push('')
    md.L.splice(t.linea, t.fin - t.linea, ...nuevas)
  }
  return md.L.join('\n')
}

// Solo lo que hay debajo: la línea de la tarea se queda exactamente igual.
function cambiaBloque (texto, ref, bloque) {
  const md = leeMd(texto)
  const t = localiza(md, ref)
  if (bloque === t.bloque) return texto
  const nuevas = montaTarea({ crudoTitulo: '', bloque }, t.prefijo, t.hecha, md.eol).slice(1)
  if (t.fin === md.L.length) nuevas.push('')
  if (md.eol && !md.L[t.linea].endsWith(md.eol)) md.L[t.linea] += md.eol
  md.L.splice(t.linea + 1, t.fin - t.linea - 1, ...nuevas)
  return md.L.join('\n')
}

// Marcar cambia un solo carácter. Devuelve también la línea, para poder seguir enseñándola.
function marcaTarea (texto, ref) {
  const { L, tareas } = leeMd(texto)
  const t = localiza({ tareas }, ref)
  L[t.linea] = L[t.linea].replace(RE_CASILLA, (todo, ini) => ini + (t.hecha ? ' ' : 'x') + todo.slice(ini.length + 1))
  return { texto: L.join('\n'), crudo: L[t.linea] }
}

// `from: 'done'` cuenta desde hoy, que es lo que hace falta en mantenimiento. Con `due` y
// una tarea muy atrasada, sumar una vez la deja en el pasado: se avanza hasta pasar de hoy.
function siguienteFecha (t) {
  let f = sumaISO(t.repeat.from === 'done' ? hoyISO() : (t.due || hoyISO()), t.repeat.n, t.repeat.unit)
  let vueltas = 0
  while (diasHasta(f) < 0 && vueltas++ < 5000) f = sumaISO(f, t.repeat.n, t.repeat.unit)
  return f
}

// Una periódica no se marca: se apunta debajo que se hizo y se mueve la fecha.
function completaPeriodica (texto, ref, nota) {
  const t = localiza(leeMd(texto), ref)
  const hecho = ('- ✅ ' + hoyISO() + ' ' + nota.trim().replace(/\n/g, '\n  ')).trimEnd()
  return editaTarea(texto, ref, Object.assign({}, t, {
    due: siguienteFecha(t), bloque: hecho + (t.bloque ? '\n' + t.bloque : '')
  }))
}

/* ---------- subtareas y tareas encadenadas ---------- */

// Una tarea encadenada es un punto con un enlace normal de MindMap: `- 🔗 [[Lista#Apartado|tarea]]`.
const RE_CADENA = /^([-*+]\s+)🔗\s*\[\[([^\]|#\n]+)(?:#([^\]|\n]*))?\|([^\]\n]+)\]\]\s*$/u
const leeCadena = l => {
  const m = RE_CADENA.exec(l)
  return m && { prefijo: m[1], destino: m[2].trim(), sec: (m[3] || '').trim(), titulo: m[4].trim() }
}
const cadenasDe = bloque => bloque.split('\n')
  .map((l, linea) => { const c = leeCadena(l); return c && Object.assign(c, { linea }) }).filter(Boolean)

// Lo que no cabe en un enlace: con esos caracteres MindMap no lo reconocería.
const textoEnlace = s => limpiaMd(s).replace(/[[\]|]/g, ' ').replace(/\s+/g, ' ').trim()
const anclaEnlace = s => /[[\]|#]/.test(s || '') ? '' : (s || '').trim()
const enlaceA = (destino, sec, titulo) => {
  const a = anclaEnlace(sec)
  const t = textoEnlace(titulo || '')
  return `[[${destino}${a ? '#' + a : ''}${t ? '|' + t : ''}]]`
}

const esHistorial = l => /^[-*+]\s+✅/u.test(l)
function meteEnBloque (bloque, en, linea) {
  const L = bloque.trim() ? bloque.trimEnd().split('\n') : []
  L.splice(Math.min(en, L.length), 0, linea)
  return L.join('\n')
}

// Las encadenadas van juntas y antes de la primera subtarea: detrás, la sangría las haría
// parecer texto suelto de la lista.
function meteCadena (bloque, enlace) {
  const L = bloque.split('\n')
  const cs = cadenasDe(bloque)
  const i = L.findIndex(l => esHistorial(l) || (RE_CASILLA.test(l) && !sangria(l)))
  return meteEnBloque(bloque, cs.length ? cs[cs.length - 1].linea + 1 : i < 0 ? L.length : i, '- 🔗 ' + enlace)
}

function meteSubtarea (bloque, titulo) {
  const ts = leeMd(bloque).tareas.filter(t => !sangria(t.crudo))
  const L = bloque.split('\n')
  const i = L.findIndex(esHistorial)
  const cs = cadenasDe(bloque)
  return meteEnBloque(bloque, ts.length ? ts[ts.length - 1].fin
    : cs.length ? cs[cs.length - 1].linea + 1 : i < 0 ? L.length : i, '- [ ] ' + titulo.replace(/\s+/g, ' ').trim())
}

// `fn` recibe cada encadenada y devuelve su enlace nuevo, o nada para dejarla igual.
function cambiaCadenas (texto, fn) {
  return texto.split('\n').map(l => {
    const margen = /^\s*/.exec(l)[0]
    const c = leeCadena(l.slice(margen.length))
    const n = c && fn(c)
    return n ? margen + c.prefijo + '🔗 ' + n + (l.endsWith('\r') ? '\r' : '') : l
  }).join('\n')
}

// Al cambiar el nombre de un apartado, los `[[Lista#Apartado]]` de las demás listas.
function cambiaEnlacesSeccion (texto, esLaLista, viejo, nuevo) {
  return texto.replace(/\[\[([^\]|#\n]+)#([^\]|\n]+)(?=[\]|])/g, (todo, dest, sec) =>
    esLaLista(dest.trim()) && limpiaMd(sec).toLowerCase() === viejo.toLowerCase()
      ? '[[' + dest + (anclaEnlace(nuevo) ? '#' + anclaEnlace(nuevo) : '') : todo)
}

function ponCasillas (texto) {
  const { L, puntos } = leeMd(texto)
  for (const i of puntos) L[i] = L[i].replace(RE_PUNTO, (todo, ini) => ini + '[ ] ' + todo.slice(ini.length))
  return L.join('\n')
}
