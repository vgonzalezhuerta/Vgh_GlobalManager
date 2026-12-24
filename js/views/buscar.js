'use strict'

registra('buscar', () => {
  cabecera('Buscar')
  const app = $('#app')
  app.innerHTML = `<label class="campo">
      <input id="b-q" placeholder="filtro, regalo, revisión…" autocomplete="off"></label>
    <div class="linea"><input type="checkbox" id="b-hechas"><span>Incluir hechas</span></div>
    <div id="b-res"></div>`

  const inp = $('#b-q')
  const busca = () => {
    const ps = sinTildes(inp.value.trim()).split(/\s+/)
    const cont = $('#b-res')
    if (!cont) return
    if (ps.join('').length < 2) {
      cont.innerHTML = '<p class="pista">Escribe al menos dos letras.</p>'
      return
    }
    const casa = s => { const h = sinTildes(s); return ps.every(p => h.includes(p)) }
    const listas = LISTAS.archivos.filter(a => casa(a.ruta))
    const ts = ($('#b-hechas').checked ? todas() : pendientes())
      .filter(t => casa([t.title, t.bloque, rutaDe(t)].join(' '))).sort(ordenTareas)
    cont.innerHTML = (listas.length ? `<h2 class="sec">Listas</h2><div class="tarjeta">${listas.map(filaLista).join('')}</div>` : '') +
      (ts.length ? `<h2 class="sec">${ts.length} tarea(s)</h2>` + listaTareas(ts.slice(0, 60), { ruta: true }) : '') ||
      '<div class="vacio">Nada coincide.</div>'
    conecta(cont)
  }

  inp.oninput = debounce(busca, 180)
  $('#b-hechas').onchange = busca
  // Al volver de una tarea se conserva lo que se buscaba.
  inp.value = actual().q || ''
  inp.addEventListener('input', () => { actual().q = inp.value })
  busca()
  inp.focus()
})
