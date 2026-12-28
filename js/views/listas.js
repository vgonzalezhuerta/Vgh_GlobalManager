'use strict'

registra('listas', () => {
  cabecera('Listas', LISTAS.nombre)
  if (!hayCarpeta() && !dormida) { pinta(banda()); cableaBanda(); return }

  const grupos = new Map()
  for (const a of LISTAS.archivos) {
    const c = carpetaLista(a.ruta)
    if (!grupos.has(c)) grupos.set(c, [])
    grupos.get(c).push(a)
  }
  let html = banda()
  for (const [c, as] of [...grupos].sort((a, b) => a[0].localeCompare(b[0], 'es'))) {
    html += (c ? `<h2 class="sec">${esc(c)}</h2>` : '') + `<div class="tarjeta">${as.map(filaLista).join('')}</div>`
  }
  if (!LISTAS.archivos.length) html += '<div class="vacio"><strong>Todavía no hay listas</strong>Crea la primera.</div>'
  pinta(html + '<div class="botones"><button class="boton principal" data-ir="formLista">Nueva lista</button>' +
    '<button class="boton" data-ir="revisar">Revisar con IA</button></div>')
  cableaBanda()
})

/* ---------- una lista ---------- */

let verHechas = false

// Qué apartados están plegados es cosa de este dispositivo, no de la nota.
const PLEGADAS = new Set((() => {
  try { return JSON.parse(localStorage.getItem('gm_plegadas')) || [] } catch (e) { return [] }
})())
const clavePlegada = (ruta, s) => ruta + '\n' + s.nombre
function ponPlegadas (claves, si) {
  for (const c of claves) { if (si) PLEGADAS.add(c); else PLEGADAS.delete(c) }
  localStorage.setItem('gm_plegadas', JSON.stringify([...PLEGADAS]))
}

registra('lista', ruta => {
  const a = listaDe(ruta)
  cabecera(nombreLista(ruta), carpetaLista(ruta),
    a ? '<button class="icono" id="l-editar" aria-label="Cambiar o borrar la lista">✏️</button>' : '')
  if (!a) { pinta('<div class="vacio"><strong>Esta lista está vacía</strong>Lo que apuntes en Hoy aparecerá en la Entrada.</div>'); return }

  const { L, inicio, titulo, secciones, tareas, puntos } = a.md
  const porLinea = new Map(tareas.map(t => [t.linea, t]))
  let ocultas = 0

  // El cuerpo de un apartado: tareas y el texto suelto que haya entre ellas.
  const cuerpo = (desde, hasta) => {
    let html = ''
    let filas = []
    let texto = []
    let madre = null
    const cierra = () => {
      if (filas.length) html += `<div class="tarjeta">${filas.join('')}</div>`
      const x = texto.join('\n').replace(/^\n+/, '').trimEnd()
      if (x) html += `<div class="texto">${esc(limpiaMd(x))}</div>`
      filas = []
      texto = []
    }
    for (let i = desde; i < hasta; i++) {
      if (titulo && i === titulo.linea) continue
      const t = porLinea.get(i)
      if (t) {
        const hija = madre && t.linea < madre.fin
        if (!hija) madre = t
        if (t.hecha && !verHechas && !TOCADAS.has(claveDe(ruta, t.crudo))) ocultas++
        else {
          if (texto.some(l => l.trim())) cierra()
          filas.push(filaTarea(t, { detalle: true, asa: true, grupo: hija ? madre.linea : null }))
        }
        i = t.finPropio - 1
      } else {
        if (filas.length && L[i].trim()) cierra()
        // El enlace al viaje ya es el botón de arriba.
        if (L[i].trim().replace(RE_VIAJE, '') || !L[i].trim()) texto.push(L[i].replace(/\r$/, ''))
      }
    }
    cierra()
    return html
  }

  const viaje = viajeDe(a.texto)
  let html = viaje ? `<div class="botones" style="margin-top:0"><a class="boton" href="${esc(viaje.url)}" target="_blank" rel="noopener">🧭 Ver el viaje</a></div>` : ''
  html += cajaApuntar('l-rapida', 'Añadir a ' + nombreLista(ruta) + '…')
  html += `<section data-sec="">${cuerpo(inicio, secciones.length ? secciones[0].linea : L.length)}</section>`
  secciones.forEach((s, i) => {
    const plegada = PLEGADAS.has(clavePlegada(ruta, s))
    const dentro = cuerpo(s.linea + 1, secciones[i + 1] ? secciones[i + 1].linea : L.length)
    const n = tareas.filter(t => t.seccionLinea === s.linea && !t.hecha).length
    html += `<section data-sec="${s.linea}">
      <div class="cab-sec">
        <button class="plegar" data-plegar="${i}" aria-expanded="${!plegada}"><i>▾</i><span>${esc(s.nombre)}</span>
          ${n ? `<b class="cuenta">${n}</b>` : ''}</button>
        <button class="icono" data-mas="${i}" aria-label="Añadir una tarea a ${esc(s.nombre)}">＋</button>
        <button class="icono" data-sec-editar="${i}" aria-label="Cambiar o borrar ${esc(s.nombre)}">✏️</button>
      </div>${plegada ? '' : dentro}</section>`
  })
  if (!tareas.length && !puntos.length && !secciones.length) html += '<p class="pista" style="margin-top:12px">Sin tareas todavía.</p>'

  const claves = secciones.map(s => clavePlegada(ruta, s))
  const todoPlegado = claves.length > 0 && claves.every(c => PLEGADAS.has(c))
  html += `<div class="botones"><button class="boton" id="l-seccion">Nueva sección</button>
    ${secciones.length > 1 ? `<button class="boton" id="l-plegar">${todoPlegado ? 'Desplegar todo' : 'Plegar todo'}</button>` : ''}</div>
    <div class="botones">
    ${ocultas || verHechas ? `<button class="boton" id="l-hechas">${verHechas ? 'Ocultar hechas' : `Ver hechas (${ocultas})`}</button>` : ''}
    ${puntos.length ? `<button class="boton" id="l-casillas">Poner casilla a ${puntos.length} punto(s)</button>` : ''}</div>`
  const app = pinta(html)
  cableaArrastre(app, ruta, secciones)

  cableaCaja('l-rapida', x => guarda(() => escribeLista(ruta, y => insertaTarea(y, null, { crudoTitulo: x }))))
  $('#l-editar').onclick = () => ve('formLista', ruta)
  $('#l-seccion').onclick = () => ve('seccion', { ruta })
  $$('[data-plegar]').forEach(b => {
    b.onclick = () => {
      const c = claves[Number(b.dataset.plegar)]
      ponPlegadas([c], !PLEGADAS.has(c))
      actual().scroll = $('main').scrollTop
      dibuja()
    }
  })
  $$('[data-mas]').forEach(b => { b.onclick = () => ve('tarea', { ruta, sec: secciones[Number(b.dataset.mas)] }) })
  $$('[data-sec-editar]').forEach(b => { b.onclick = () => ve('seccion', { ruta, sec: secciones[Number(b.dataset.secEditar)] }) })
  const p = $('#l-plegar')
  if (p) p.onclick = () => { ponPlegadas(claves, !todoPlegado); dibuja() }
  const h = $('#l-hechas')
  if (h) h.onclick = () => { verHechas = !verHechas; dibuja() }
  const c = $('#l-casillas')
  if (c) c.onclick = async () => { await guarda(() => escribeLista(ruta, ponCasillas)); dibuja() }
  ponFab(() => ve('tarea', { ruta }))
})

/* ---------- sección ---------- */

// Con `sec` la cambia o la borra; sin ella crea una.
registra('seccion', ({ ruta, sec }) => {
  const a = listaDe(ruta)
  if (!a) { status('Esa lista ya no está en la carpeta.', true); atras(); return }
  const n = sec ? a.md.tareas.filter(t => t.seccionLinea === sec.linea).length : 0
  cabecera(sec ? 'Sección' : 'Nueva sección', nombreLista(ruta))
  pinta(`<label class="campo"><span>Nombre</span><input id="s-nombre" autocomplete="off" value="${esc(sec ? sec.crudoNombre : '')}"></label>
    <div class="botones"><button class="boton principal" id="s-ok">${sec ? 'Guardar' : 'Crear'}</button>
      <button class="boton" id="s-no">Cancelar</button></div>
    ${sec ? '<div class="botones"><button class="boton peligro" id="s-borrar">Borrar sección</button></div>' : ''}`)
  if (!sec) $('#s-nombre').focus()
  $('#s-no').onclick = atras
  $('#s-ok').onclick = async () => {
    const nombre = limpiaSeccion($('#s-nombre').value)
    if (!nombre) { status('Escribe un nombre para la sección.', true); return }
    if (a.md.secciones.some(s => (!sec || s.linea !== sec.linea) && s.nombre.toLowerCase() === limpiaMd(nombre).toLowerCase())) {
      status('Ya hay una sección con ese nombre en la lista.', true)
      return
    }
    if (!await guarda(() => sec ? cambiaNombreSeccion(ruta, sec, nombre) : escribeLista(ruta, x => nuevaSeccion(x, nombre)))) return
    status(sec ? 'Sección cambiada.' : 'Sección creada.')
    atras()
  }
  if (sec) $('#s-borrar').onclick = async () => {
    if (!confirm(`¿Borrar la sección «${sec.nombre}»${n ? ` con ${n === 1 ? 'su tarea' : `sus ${n} tareas`}` : ''}?`)) return
    const c = await guarda(() => escribeLista(ruta, x => borraSeccion(x, sec)))
    if (!c) return
    status('Sección borrada.', false, deshaz(c))
    atras()
  }
}, true)

/* ---------- texto entero ---------- */

// Salir con «atrás» sin guardar no debe tirar lo escrito: se recupera al volver a entrar.
const BORRADORES = new Map()

registra('editaLista', ruta => {
  const a = listaDe(ruta)
  if (!a) { status('Esa lista ya no está en la carpeta.', true); atras(); return }
  const b = BORRADORES.get(ruta) || { base: a.texto, texto: a.texto }
  cabecera(nombreLista(ruta), 'Texto en Markdown')
  pinta(`${BORRADORES.has(ruta) ? '<p class="pista" style="margin-top:0">Recuperado lo que dejaste sin guardar.</p>' : ''}
    ${editorMd('e-txt', b.texto, { alto: true, etiqueta: 'Texto de la lista' })}
    <div class="botones"><button class="boton principal" id="e-ok">Guardar</button>
      <button class="boton" id="e-no">Descartar</button></div>
    <p class="pista"><code>## Apartado</code> · <code>- [ ] tarea</code> · <code>📅 2027-03-01</code> ·
      <code>⏰ 18:30</code> · <code>🔁 cada 6 meses</code></p>`)
  const txt = cableaEditor('e-txt')
  // El textarea normaliza los saltos de línea; se devuelven los del archivo al guardar.
  const conEol = s => a.md.eol ? s.replace(/\r?\n/g, '\r\n') : s
  txt.addEventListener('input', () => BORRADORES.set(ruta, { base: b.base, texto: txt.value }))
  $('#e-no').onclick = () => { BORRADORES.delete(ruta); atras() }
  $('#e-ok').onclick = async () => {
    const nuevo = conEol(txt.value)
    let pisa = false
    const ok = await guarda(() => escribeLista(ruta, disco => {
      if (disco !== b.base) pisa = !confirm('Esta lista ha cambiado por fuera mientras la editabas. ¿Guardar tu versión encima?')
      return pisa ? disco : nuevo
    }))
    if (!ok) return
    if (pisa) { status('No se ha guardado. Tu texto sigue aquí.', true); return }
    BORRADORES.delete(ruta)
    status('Lista guardada.')
    atras()
  }
}, true)

/* ---------- crear, renombrar, borrar ---------- */

// Abre una lista en un apartado, que puede estar plegado.
function abreLista (ruta, sec) {
  const s = sec && listaDe(ruta).md.secciones.find(x => clave(x.nombre) === clave(limpiaMd(sec)))
  if (s) ponPlegadas([clavePlegada(ruta, s)], false)
  ve('lista', ruta)
  const el = s && $(`[data-sec="${s.linea}"]`)
  if (el) el.scrollIntoView()
}

// Con `ruta` cambia esa lista; sin ella crea una.
registra('formLista', ruta => {
  if (ruta && !listaDe(ruta)) { status('Esa lista ya no está en la carpeta.', true); atras(); return }
  cabecera(ruta ? 'Lista' : 'Nueva lista', ruta ? nombreLista(ruta) : '')
  const suya = ruta ? ruta.split('/').slice(0, -1).join('/') : ''
  const carpetas = [...new Set(LISTAS.archivos.map(a => a.ruta.split('/').slice(0, -1).join('/')))].filter(Boolean).sort()
  pinta(`<label class="campo"><span>Nombre</span><input id="n-nombre" autocomplete="off" placeholder="Compras, Coche…"
      value="${esc(ruta ? nombreLista(ruta) : '')}"></label>
    ${carpetas.length ? `<label class="campo"><span>Carpeta</span><select id="n-carpeta">
      <option value="">${esc(LISTAS.nombre)}</option>
      ${carpetas.map(c => `<option value="${esc(c)}" ${c === suya ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>` : ''}
    <div class="botones"><button class="boton principal" id="n-ok">${ruta ? 'Guardar' : 'Crear'}</button>
      <button class="boton" id="n-no">Cancelar</button></div>
    ${ruta ? `<p class="pista">Al cambiar el nombre se corrigen los enlaces [[…]] de las demás listas. Si la
      enlazas desde notas de fuera de esta carpeta, cámbialo en MindMap.</p>
      <div class="botones"><button class="boton" id="n-texto">Editar el texto Markdown</button></div>
      <div class="botones"><button class="boton peligro" id="n-borrar">Borrar lista</button></div>` : ''}`)
  if (!ruta) $('#n-nombre').focus()
  $('#n-no').onclick = atras
  $('#n-ok').onclick = async () => {
    const nombre = limpiaNombre($('#n-nombre').value)
    if (!nombre) { status('Escribe un nombre para la lista.', true); return }
    const c = $('#n-carpeta')
    const nueva = (c && c.value ? c.value + '/' : '') + nombre + '.md'
    if (nueva === ruta) { atras(); return }
    if (LISTAS.archivos.some(a => a.ruta !== ruta && a.ruta.toLowerCase() === nueva.toLowerCase())) {
      status('Ya hay una lista con ese nombre.', true)
      return
    }
    if (ruta) {
      if (!await guarda(() => renombraLista(ruta, nueva))) return
      for (const p of PILA) if (p.arg === ruta) p.arg = nueva
      status('Lista cambiada.')
      atras()
      return
    }
    if (!await guarda(() => escribeLista(nueva, () => `# ${nombre}\n\n`, 'nueva'))) return
    status('Lista creada.')
    PILA.pop()
    ve('lista', nueva)
  }
  if (!ruta) return
  $('#n-texto').onclick = () => { PILA.pop(); ve('editaLista', ruta) }
  $('#n-borrar').onclick = async () => {
    const n = quedan(listaDe(ruta))
    if (!confirm(`¿Borrar la lista «${nombreLista(ruta)}»${n ? `, con ${n} por hacer` : ''}? Pasa a la carpeta oculta «.papelera».`)) return
    const vuelta = await borraLista(ruta)
    if (!vuelta) return
    PILA = PILA.filter(p => p.arg !== ruta)
    if (!PILA.length) PILA = [{ nombre: 'listas', arg: null }]
    sincronizaHistorial()
    status('Lista en la papelera.', false, vuelta)
    dibuja()
  }
}, true)
