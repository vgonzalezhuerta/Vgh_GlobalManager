'use strict'

const tiraApps = () => `<div class="apps">${APPS.map(a =>
  `<a href="${esc(a.url)}" target="_blank" rel="noopener"><b>${a.icono}</b>${esc(a.nombre)}</a>`).join('')}</div>`

function filaCasilla (a, t) {
  return `<div class="fila ${t.hecha ? 'hecha' : ''}" style="cursor:default">
    <button class="check" data-casilla="${t.linea}" data-ruta="${esc(a.ruta)}" role="checkbox"
      aria-checked="${t.hecha}" aria-pressed="${t.hecha}" aria-label="${esc(t.texto)}">✓</button>
    <span class="cuerpo"><span class="tit">${esc(t.texto)}</span>
      ${t.seccion && t.seccion !== tituloNota(a.ruta) ? `<span class="meta">${esc(t.seccion)}</span>` : ''}</span>
  </div>`
}

// Resumen para Hoy: una fila por nota con lo que le queda.
function resumenNotas () {
  if (!hayNotas() && !notasDormida) return ''
  const con = notasPendientes()
  if (!con.length) return ''
  return `<h2 class="sec">Listas · ${cuentaNotas()} por hacer</h2><div class="tarjeta">${con.map(a =>
    `<button class="fila" data-ir="notas" data-arg="${esc(a.ruta)}"><span class="cuerpo">
      <span class="tit">${esc(tituloNota(a.ruta))}</span>
      ${carpetaNota(a.ruta) ? `<span class="meta">${esc(carpetaNota(a.ruta))}</span>` : ''}</span>
      <span class="cuenta">${pendientesNota(a).length}</span></button>`).join('')}</div>`
}

// Sin argumento, todas las listas; con la ruta de una nota, solo esa.
registra('notas', ruta => {
  cabecera(ruta ? tituloNota(ruta) : 'Listas', NOTAS.nombre ? 'Notas de ' + NOTAS.nombre : '')

  if (!hayNotas() && !notasDormida) {
    pinta(`<div class="vacio"><strong>Tus listas de MindMap, aquí</strong>
      Elige la carpeta de listas que usas en MindMap. Saldrán las tareas sin marcar
      (<code>- [ ]</code>) de todas sus notas.</div>
      <div class="botones"><button class="boton principal" id="n-elige">Elegir carpeta de listas</button></div>`)
    $('#n-elige').onclick = eligeNotas
    return
  }

  let html = ''
  if (notasDormida) {
    html += `<div class="banda">El navegador necesita que confirmes otra vez el permiso sobre la
      carpeta de listas. Lo de abajo es la última lectura.
      <button class="boton" id="n-reconecta">Reconectar las listas</button></div>`
  }

  const visibles = NOTAS.archivos.filter(a => !ruta || a.ruta === ruta)
    .map(a => ({ a, ts: a.tareas.filter(t => !t.hecha || t.tocada) })).filter(x => x.ts.length)
  html += visibles.map(({ a, ts }) => `<h2 class="sec">${esc([carpetaNota(a.ruta), tituloNota(a.ruta)]
    .filter(Boolean).join(' / '))} · ${pendientesNota(a).length}</h2>
    <div class="tarjeta">${ts.map(t => filaCasilla(a, t)).join('')}</div>`).join('')
  if (!visibles.length) html += '<div class="vacio"><strong>Nada por hacer</strong>No quedan casillas sin marcar.</div>'

  // Una lista escrita con guiones normales no saldría y parecería un fallo: se dice.
  const sin = ruta ? [] : NOTAS.archivos.filter(a => !a.tareas.length)
  if (sin.length) {
    html += `<details class="pista"><summary>${sin.length} nota(s) sin casillas</summary>
      ${sin.map(a => esc(a.ruta)).join('<br>')}<br>Para que salgan aquí, sus líneas tienen que empezar
      por <code>- [ ]</code>: en MindMap, botón «☑ Tarea».</details>`
  }
  html += `<div class="botones"><button class="boton" id="n-relee">Releer</button></div>
    ${NOTAS.leido ? `<p class="pista">Leído: ${esc(fmtFechaHora(NOTAS.leido))}. Se guardan en la propia
      nota; no se copian a Google Drive.</p>` : ''}`

  const app = pinta(html)
  const relee = async () => {
    if (await reconectaNotas(true)) { await leeNotas(); dibuja() } else status('Sigue sin permiso sobre la carpeta de listas.', true)
  }
  $('#n-relee').onclick = relee
  if (notasDormida) $('#n-reconecta').onclick = relee
  app.querySelectorAll('[data-casilla]').forEach(b => {
    b.onclick = async () => {
      b.disabled = true
      await marcaCasilla(b.dataset.ruta, Number(b.dataset.casilla))
      dibuja()
    }
  })
})
