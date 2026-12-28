'use strict'

// Juntar una lista con la copia que deja Syncthing cuando dos dispositivos la cambian sin
// haberse visto. Puras, como md.js: texto entra, texto sale. No se sabe cómo era la lista
// antes, así que solo se suma: nada de lo que hay en la actual se quita.

const RE_CONFLICTO = /^(.+?)\.sync-conflict-\d{8}-\d{6}-[^.]+(\.md)$/i

const claveTarea = t => t.title.normalize('NFC').replace(/\s+/g, ' ').toLowerCase()
const claveSec = s => s.nombre.normalize('NFC').toLowerCase()

// Las que no están debajo de otra: las subtareas se juntan al juntar lo que cuelga de la suya.
const deArriba = md => {
  let hasta = 0
  return md.tareas.filter(t => t.linea >= hasta && (hasta = t.fin))
}

// Lo que no es tarea ni título, en trozos que no se pueden partir: un bloque de código entero, o
// una línea con lo que lleva debajo con más sangría.
function sueltos (md, tareas) {
  const out = []
  const suya = new Map(tareas.map(t => [t.linea, t]))
  const titulos = new Set(md.secciones.concat(md.titulo || []).map(s => s.linea))
  let sec = null
  for (let i = md.inicio; i < md.L.length;) {
    if (suya.has(i)) { i = suya.get(i).fin; continue }
    if (titulos.has(i)) { sec = md.secciones.find(s => s.linea === i) || sec; i++; continue }
    if (!md.L[i].trim()) { i++; continue }
    let fin = i + 1
    const c = /^\s*(`{3,}|~{3,})/.exec(md.L[i])
    if (c) {
      while (fin < md.L.length && !(md.L[fin].trim().startsWith(c[1]) && !md.L[fin].trim().replace(/[`~]/g, ''))) fin++
      fin = Math.min(fin + 1, md.L.length)
    } else {
      const s0 = sangria(md.L[i])
      for (let j = fin; j < md.L.length && !titulos.has(j) && !suya.has(j); j++) {
        if (!md.L[j].trim()) continue
        if (sangria(md.L[j]) <= s0) break
        fin = j + 1
      }
    }
    const lineas = md.L.slice(i, fin).map(l => l.replace(/\r$/, ''))
    out.push({ sec, lineas, clave: lineas.map(l => l.trim()).join('\n') })
    i = fin
  }
  return out
}

// Empareja las tareas de la copia con las de la lista: primero las idénticas, luego por texto
// en el mismo apartado y por último en cualquiera, por si una se movió.
function empareja (as, bs) {
  const libres = new Set(as)
  const par = new Map()
  const mismaSec = (a, b) => a.seccion.toLowerCase() === b.seccion.toLowerCase()
  const reglas = [
    (a, b) => mismaSec(a, b) && a.crudo.trim() === b.crudo.trim() && a.bloque === b.bloque,
    (a, b) => mismaSec(a, b) && a.due === b.due,
    mismaSec,
    () => true
  ]
  for (const regla of reglas) {
    for (const b of bs) {
      if (par.has(b)) continue
      const a = [...libres].find(x => claveTarea(x) === claveTarea(b) && regla(x, b))
      if (a) { par.set(b, a); libres.delete(a) }
    }
  }
  return par
}

// Los campos de la misma tarea en los dos sitios. Lo que falta se toma de la copia; si los dos
// tienen algo distinto vale lo de la lista, y se cuenta para decirlo.
function juntaCampos (a, b, cuenta) {
  const d = Object.assign({}, a)
  const igual = (x, y) => JSON.stringify(x) === JSON.stringify(y)
  for (const k of ['due', 'time', 'repeat', 'pri']) {
    if (!b[k] || igual(a[k], b[k])) continue
    if (!a[k]) d[k] = b[k]
    // En una periódica, la fecha más lejana es la de quien ya la completó.
    else if (k === 'due' && a.repeat && b.repeat) d.due = a.due > b.due ? a.due : b.due
    else cuenta.distintos++
  }
  if (a.crudoTitulo !== b.crudoTitulo) cuenta.distintos++
  return d
}

// Dentro de una tarea el historial va con el más reciente arriba, y el resto antes de él y de
// las subtareas, que es donde la ficha lo enseña.
function meteSuelto (bloque, x) {
  const L = bloque.split('\n')
  const fecha = l => (/✅\s*(\d{4}-\d{2}-\d{2})/u.exec(l) || [])[1] || ''
  const casilla = L.findIndex(l => RE_CASILLA.test(l) && !sangria(l))
  let en
  if (esHistorial(x.lineas[0])) {
    en = L.findIndex(l => esHistorial(l) && fecha(l) < fecha(x.lineas[0]))
    if (en < 0) {
      const ult = L.reduce((n, l, i) => esHistorial(l) ? i : n, -1)
      if (ult >= 0) { en = ult + 1; while (en < L.length && L[en].trim() && sangria(L[en])) en++ }
    }
  } else en = L.findIndex(l => esHistorial(l))
  if (en < 0) en = casilla < 0 ? L.length : casilla
  L.splice(en, 0, ...x.lineas)
  return L.join('\n')
}

function juntaTexto (texto, otro, cuenta, dentro) {
  if (!texto.trim()) return otro
  if (!otro.trim()) return texto
  const A = leeMd(texto)
  const B = leeMd(otro.replace(/\r\n/g, '\n'))
  const as = deArriba(A)
  const bs = deArriba(B)
  const par = empareja(as, bs)
  const cabecera = md => md.L.slice(0, md.inicio).map(l => l.trimEnd()).join('\n')
  if (B.inicio && cabecera(A) !== cabecera(B)) cuenta.distintos++

  // Lo que ya está, de abajo arriba: así las líneas de las que faltan no se mueven.
  let r = texto
  for (const [b, a] of [...par].sort((x, y) => y[1].linea - x[1].linea)) {
    const d = juntaCampos(a, b, cuenta)
    d.bloque = a.bloque === b.bloque ? a.bloque : juntaTexto(a.bloque, b.bloque, cuenta, true).trimEnd()
    if (escribeCampos(d) !== escribeCampos(a)) r = editaTarea(r, a, d)
    else if (d.bloque !== a.bloque) r = cambiaBloque(r, a, d.bloque)
    // Hecha en uno de los dos es hecha.
    if (b.hecha && !a.hecha) r = marcaTarea(r, leeMd(r).tareas.find(t => t.linea === a.linea)).texto
  }

  // Lo que solo está en la copia, a su apartado; si no existe, se crea al final. Con dos
  // apartados del mismo nombre, el primero va con el primero y el segundo con el segundo.
  const secDe = s => {
    if (!s) return null
    const n = B.secciones.filter(x => claveSec(x) === claveSec(s) && x.linea < s.linea).length
    const mia = () => leeMd(r).secciones.filter(x => claveSec(x) === claveSec(s))[n]
    while (!mia()) r = nuevaSeccion(r, s.crudoNombre).replace(/## (?=[^\n]*\n$)/, '#'.repeat(s.nivel) + ' ')
    return mia()
  }
  for (const s of B.secciones) secDe(s)
  const tengo = new Set(sueltos(A, as).map(x => x.clave))
  for (const x of sueltos(B, bs)) {
    if (tengo.has(x.clave)) continue
    r = dentro && !x.sec ? meteSuelto(r, x) : meteLineas(r, secDe(x.sec), null, x.lineas)
  }
  for (const b of bs) {
    if (par.has(b)) continue
    const sec = secDe(B.secciones.find(s => s.linea === b.seccionLinea))
    r = meteLineas(r, sec, null, cortaTarea(B.L.join('\n'), b).lineas)
  }
  return r
}

// Devuelve el texto y cuántos datos eran distintos en los dos sitios.
function juntaListas (texto, otro) {
  const cuenta = { distintos: 0 }
  return { texto: juntaTexto(texto, otro, cuenta, false), distintos: cuenta.distintos }
}
