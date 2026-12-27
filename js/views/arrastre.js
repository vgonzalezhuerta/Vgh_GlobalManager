'use strict'

// Arrastrar tareas dentro de una lista. Va con eventos de puntero y no con el arrastre de
// HTML5, que en Android no funciona con el dedo. Se coge del asa ⠿: así el resto de la fila
// sigue sirviendo para desplazarse.
let arrastrando = false

function cableaArrastre (cont, ruta, apartados) {
  cont.querySelectorAll('[data-asa]').forEach(asa => {
    asa.onclick = ev => ev.stopPropagation()
    asa.oncontextmenu = ev => ev.preventDefault()
    asa.onpointerdown = ev => {
      if (arrastrando || (ev.pointerType === 'mouse' && ev.button)) return
      ev.preventDefault()
      asa.setPointerCapture(ev.pointerId)
      arrastra(cont, ruta, apartados, asa, ev)
    }
  })
}

function arrastra (cont, ruta, apartados, asa, ini) {
  arrastrando = true
  const fila = asa.closest('[data-tarea]')
  const id = fila.dataset.tarea
  const caja = fila.getBoundingClientRect()
  const main = $('main')
  const grupo = f => [f, ...cont.querySelectorAll(`[data-grupo="${f.dataset.linea}"]`)]
  const suyas = grupo(fila)
  // Solo se suelta entre tareas de primer nivel: en medio de otra la partiría.
  const filas = [...cont.querySelectorAll('[data-tarea]')].filter(f => !f.dataset.grupo && f !== fila)
  const secciones = [...cont.querySelectorAll('[data-sec]')]

  const sombra = fila.cloneNode(true)
  sombra.classList.add('sombra')
  sombra.style.width = caja.width + 'px'
  sombra.style.left = caja.left + 'px'
  const hueco = document.createElement('div')
  hueco.className = 'hueco'
  const zona = document.createElement('div')
  zona.className = 'otra-lista'
  zona.textContent = 'Soltar aquí para llevarla a otra lista'
  document.body.append(sombra, zona)
  suyas.forEach(f => f.classList.add('cogida'))

  let y = ini.clientY
  let destino = null
  let cuadro = 0

  const situa = () => {
    sombra.style.top = (y - (ini.clientY - caja.top)) + 'px'
    secciones.forEach(s => s.classList.remove('encima'))
    hueco.remove()
    zona.classList.toggle('encima', y >= zona.getBoundingClientRect().top)
    if (zona.classList.contains('encima')) { destino = { otra: true }; return }
    const sec = secciones.filter(s => s.getBoundingClientRect().top <= y).pop() || secciones[0]
    const antes = filas.filter(f => sec.contains(f)).find(f => {
      const g = grupo(f)
      return (f.getBoundingClientRect().top + g[g.length - 1].getBoundingClientRect().bottom) / 2 > y
    })
    if (antes) antes.before(hueco)
    else sec.append(hueco)
    sec.classList.add('encima')
    destino = { sec, antes }
  }

  const paso = () => {
    const r = main.getBoundingClientRect()
    const abajo = zona.getBoundingClientRect().top
    if (y < r.top + 50) main.scrollTop -= 9
    else if (y > abajo - 60 && y < abajo) main.scrollTop += 9
    situa()
    cuadro = requestAnimationFrame(paso)
  }

  const fin = async suelta => {
    cancelAnimationFrame(cuadro)
    asa.onpointermove = asa.onpointerup = asa.onpointercancel = null
    sombra.remove()
    zona.remove()
    hueco.remove()
    suyas.forEach(f => f.classList.remove('cogida'))
    secciones.forEach(s => s.classList.remove('encima'))
    arrastrando = false
    if (!suelta || !destino) { dibuja(); return }
    if (destino.otra) { ve('mover', id); return }
    const t = tareaDe(id)
    const antes = destino.antes ? tareaDe(destino.antes.dataset.tarea) : null
    const linea = destino.sec.dataset.sec
    const sec = linea === '' ? null : apartados.find(s => s.linea === Number(linea))
    if (!t || (destino.antes && !antes)) status('La lista ha cambiado por fuera mientras arrastrabas. Repítelo.', true)
    else avisaMovida(await llevaTarea(t, ruta, sec, antes), sec ? sec.nombre : nombreLista(ruta))
    dibuja()
  }

  asa.onpointermove = ev => { y = ev.clientY }
  asa.onpointerup = ev => { y = ev.clientY; situa(); fin(true) }
  asa.onpointercancel = () => fin(false)
  paso()
}

// Devuelve los cambios hechos en los archivos, o false si no se pudo.
function llevaTarea (t, ruta, sec, antes = null) {
  return guarda(async () => {
    const sigue = siguenCadenas(t)
    if (ruta === t.ruta) {
      await escribeLista(ruta, x => mueveTarea(x, t, sec, antes))
      await sigue(ruta, sec, t.title)
      return
    }
    // Primero el destino: si algo falla a medias queda repetida, nunca perdida.
    let lineas
    await escribeLista(t.ruta, x => { lineas = cortaTarea(x, t).lineas; return x })
    await escribeLista(ruta, x => meteLineas(x, sec, null, lineas))
    await escribeLista(t.ruta, x => quitaTarea(x, t))
    await sigue(ruta, sec, t.title)
  })
}

function avisaMovida (cambios, donde) {
  if (cambios && cambios.length) status(`Movida a «${donde}».`, false, deshaz(cambios))
}

registra('mover', id => {
  const t = tareaDe(id)
  if (!t) { status('Esa tarea ya no está en la lista.', true); atras(); return }
  cabecera('Mover a…', t.title)
  const ds = destinos()
  pinta(LISTAS.archivos.map(a => `<div class="tarjeta">${ds.map((d, i) => d.ruta !== a.ruta ? '' : `
    <button class="fila ${d.sec ? 'sub' : ''}" data-dest="${i}" ${
      a.ruta === t.ruta && (d.sec ? d.sec.linea : null) === t.seccionLinea ? 'disabled' : ''}>
      <span class="cuerpo"><span class="${d.sec ? 'meta' : 'tit'}">${esc(d.sec ? d.sec.nombre : d.nombre)}</span></span>
    </button>`).join('')}</div>`).join(''))
  $$('[data-dest]').forEach(b => {
    b.onclick = async () => {
      const d = ds[Number(b.dataset.dest)]
      const c = await llevaTarea(t, d.ruta, d.sec)
      if (!c) return
      avisaMovida(c, nombreLista(d.ruta) + (d.sec ? ' · ' + d.sec.nombre : ''))
      atras()
    }
  })
}, true)
