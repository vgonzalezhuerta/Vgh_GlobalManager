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
  pinta(html + '<div class="botones"><button class="boton principal" data-ir="nuevaLista">Nueva lista</button></div>')
  cableaBanda()
})

/* ---------- una lista ---------- */

let verHechas = false

registra('lista', ruta => {
  const a = listaDe(ruta)
  cabecera(nombreLista(ruta), carpetaLista(ruta),
    a ? '<button class="icono" id="l-editar" aria-label="Editar el texto de la lista">✏️</button>' : '')
  if (!a) { pinta('<div class="vacio"><strong>Esta lista está vacía</strong>Lo que apuntes en Hoy aparecerá en la Entrada.</div>'); return }

  const { L, inicio, titulo, secciones, tareas, puntos } = a.md
  const porLinea = new Map(tareas.map(t => [t.linea, t]))
  const cabs = new Map(secciones.map(s => [s.linea, s]))
  let html = cajaApuntar('l-rapida', 'Añadir a ' + nombreLista(ruta) + '…')
  let filas = []
  let texto = []
  let ocultas = 0
  const cierra = () => {
    if (filas.length) html += `<div class="tarjeta">${filas.join('')}</div>`
    const x = texto.join('\n').replace(/^\n+/, '').trimEnd()
    if (x) html += `<div class="texto">${esc(limpiaMd(x))}</div>`
    filas = []
    texto = []
  }

  for (let i = inicio; i < L.length; i++) {
    if (titulo && i === titulo.linea) continue
    const t = porLinea.get(i)
    const s = cabs.get(i)
    if (t) {
      if (t.hecha && !verHechas && !TOCADAS.has(claveDe(ruta, t.crudo))) ocultas++
      else {
        if (texto.some(l => l.trim())) cierra()
        filas.push(filaTarea(t, { detalle: true, sub: /^\s{2,}|^\t/.test(t.prefijo) }))
      }
      i = t.finPropio - 1
    } else if (s) {
      cierra()
      html += `<h2 class="sec ${s.nivel > 2 ? 'n3' : ''}">${esc(s.nombre)}</h2>`
    } else {
      if (filas.length && L[i].trim()) cierra()
      texto.push(L[i].replace(/\r$/, ''))
    }
  }
  cierra()
  if (!tareas.length && !puntos.length) html += '<p class="pista" style="margin-top:12px">Sin tareas todavía.</p>'

  html += '<div class="botones">' +
    (ocultas || verHechas ? `<button class="boton" id="l-hechas">${verHechas ? 'Ocultar hechas' : `Ver hechas (${ocultas})`}</button>` : '') +
    (puntos.length ? `<button class="boton" id="l-casillas">Poner casilla a ${puntos.length} punto(s)</button>` : '') + '</div>'
  pinta(html)

  cableaCaja('l-rapida', x => guarda(() => escribeLista(ruta, y => insertaTarea(y, null, { crudoTitulo: x }))))
  $('#l-editar').onclick = () => ve('editaLista', ruta)
  const h = $('#l-hechas')
  if (h) h.onclick = () => { verHechas = !verHechas; dibuja() }
  const c = $('#l-casillas')
  if (c) c.onclick = async () => { await guarda(() => escribeLista(ruta, ponCasillas)); dibuja() }
  ponFab(() => ve('tarea', { ruta }))
})

/* ---------- texto entero ---------- */

// Salir con «atrás» sin guardar no debe tirar lo escrito: se recupera al volver a entrar.
const BORRADORES = new Map()

registra('editaLista', ruta => {
  const a = listaDe(ruta)
  if (!a) { status('Esa lista ya no está en la carpeta.', true); atras(); return }
  const b = BORRADORES.get(ruta) || { base: a.texto, texto: a.texto }
  cabecera(nombreLista(ruta), 'Texto en Markdown')
  pinta(`${BORRADORES.has(ruta) ? '<p class="pista" style="margin-top:0">Recuperado lo que dejaste sin guardar.</p>' : ''}
    <textarea class="md" id="e-txt" spellcheck="false" aria-label="Texto de la lista"></textarea>
    <div class="botones"><button class="boton principal" id="e-ok">Guardar</button>
      <button class="boton" id="e-no">Descartar</button></div>
    <p class="pista"><code>## Apartado</code> · <code>- [ ] tarea</code> · <code>📅 2027-03-01</code> ·
      <code>⏰ 18:30</code> · <code>🔁 cada 6 meses</code></p>`)
  const txt = $('#e-txt')
  txt.value = b.texto
  // El textarea normaliza los saltos de línea; se devuelven los del archivo al guardar.
  const conEol = s => a.md.eol ? s.replace(/\r?\n/g, '\r\n') : s
  txt.oninput = () => BORRADORES.set(ruta, { base: b.base, texto: txt.value })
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

/* ---------- nueva ---------- */

registra('nuevaLista', () => {
  cabecera('Nueva lista')
  const carpetas = [...new Set(LISTAS.archivos.map(a => a.ruta.split('/').slice(0, -1).join('/')))].filter(Boolean).sort()
  pinta(`<label class="campo"><span>Nombre</span><input id="n-nombre" autocomplete="off" placeholder="Compras, Coche…"></label>
    ${carpetas.length ? `<label class="campo"><span>Carpeta</span><select id="n-carpeta">
      <option value="">${esc(LISTAS.nombre)}</option>
      ${carpetas.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select></label>` : ''}
    <div class="botones"><button class="boton principal" id="n-ok">Crear</button>
      <button class="boton" id="n-no">Cancelar</button></div>`)
  $('#n-nombre').focus()
  $('#n-no').onclick = atras
  $('#n-ok').onclick = async () => {
    const nombre = limpiaNombre($('#n-nombre').value)
    if (!nombre) { status('Escribe un nombre para la lista.', true); return }
    const c = $('#n-carpeta')
    const ruta = (c && c.value ? c.value + '/' : '') + nombre + '.md'
    if (LISTAS.archivos.some(a => a.ruta.toLowerCase() === ruta.toLowerCase())) { status('Ya hay una lista con ese nombre.', true); return }
    if (!await guarda(() => escribeLista(ruta, () => `# ${nombre}\n\n`, 'nueva'))) return
    status('Lista creada.')
    PILA.pop()
    ve('lista', ruta)
  }
}, true)
