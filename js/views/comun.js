'use strict'

// Pintado compartido: Hoy, una lista y el buscador enseñan la misma fila de tarea.

// Lo marcado desde que se abrió la app sigue a la vista, tachado, por si fue sin querer.
const TOCADAS = new Set()
const claveDe = (ruta, crudo) => ruta + '\n' + crudo

function etiquetas (t) {
  const out = []
  const d = diasHasta(t.due)
  if (d !== null) {
    if (d < 0 && !t.hecha) out.push(`<span class="etq tarde">${-d} d de retraso</span>`)
    else if (d === 0) out.push('<span class="etq hoy">hoy</span>')
    else if (d === 1) out.push('<span class="etq">mañana</span>')
    else out.push(`<span class="etq">${esc(fmtFecha(t.due))}</span>`)
  }
  if (t.time) out.push(`<span class="etq">${esc(t.time)}</span>`)
  if (t.repeat) out.push(`<span class="etq per">${esc(fmtPeriodo(t.repeat))}</span>`)
  if (t.priority === 2) out.push('<span class="etq pri2">urgente</span>')
  if (t.priority === 1) out.push('<span class="etq hoy">alta</span>')
  const hijas = t.bloque ? leeMd(t.bloque).tareas.concat(cadenasDe(t.bloque).map(buscaCadena).filter(Boolean)) : []
  if (hijas.length) out.push(`<span class="etq">${hijas.filter(h => h.hecha).length}/${hijas.length}</span>`)
  return out.join('')
}

// Lo de debajo de la tarea, en texto corrido. Las encadenadas, con su estado.
const detalleDe = t => t.detalle.split('\n').map(l => {
  const c = leeCadena(l)
  const h = c && buscaCadena(c)
  return c ? `🔗 ${c.titulo}${h && h.hecha ? ' ✓' : ''}` : limpiaMd(l) && l.replace(l.trim(), () => limpiaMd(l))
}).join('\n')

function filaTarea (t, opts = {}) {
  const et = etiquetas(t)
  const id = esc(idDe(t))
  return `<div class="fila ${t.hecha ? 'hecha' : ''} ${opts.grupo != null ? 'sub' : ''}" data-tarea="${id}" data-linea="${t.linea}"
    ${opts.grupo != null ? `data-grupo="${opts.grupo}"` : ''} role="button" tabindex="0">
    <button class="check" data-check="${id}" role="checkbox" aria-checked="${t.hecha}"
      aria-pressed="${t.hecha}" aria-label="Completar: ${esc(t.title)}">✓</button>
    <span class="cuerpo">
      <span class="tit">${esc(t.title)}</span>
      ${opts.ruta ? `<span class="meta">${esc(rutaDe(t))}</span>` : ''}
      ${et ? `<span class="meta">${et}</span>` : ''}
      ${opts.detalle && t.detalle ? `<span class="detalle">${esc(detalleDe(t))}</span>` : ''}
    </span>
    ${opts.asa ? '<span class="asa" data-asa title="Arrastrar" aria-hidden="true">⠿</span>' : ''}
  </div>`
}

const listaTareas = (ts, opts) => ts.length
  ? `<div class="tarjeta">${ts.map(t => filaTarea(t, opts)).join('')}</div>`
  : ''

function filaLista (a) {
  const n = quedan(a)
  return `<button class="fila" data-ir="lista" data-arg="${esc(a.ruta)}"><span class="cuerpo">
    <span class="tit">${esc(nombreLista(a.ruta))}</span></span>
    ${n ? `<span class="cuenta">${n}</span>` : ''}</button>`
}

async function alterna (id) {
  const t = tareaDe(id)
  if (!t) { status('Esa tarea ya no está en la lista.', true); dibuja(); return }
  // Una periódica no se marca: se anota qué se hizo y se mueve su fecha.
  if (t.repeat && !t.hecha) { ve('completar', id); return }
  await guarda(() => escribeLista(t.ruta, texto => {
    const r = marcaTarea(texto, t)
    TOCADAS.add(claveDe(t.ruta, r.crudo))
    return r.texto
  }))
  dibuja()
}

// Los botones se cablean después de escribir el HTML. El check para y no deja que el
// toque llegue a la fila, que abriría la tarea.
function conecta (cont) {
  cont.querySelectorAll('[data-check]').forEach(el => {
    el.onclick = ev => { ev.stopPropagation(); el.disabled = true; alterna(el.dataset.check) }
    el.onkeydown = ev => ev.stopPropagation()
  })
  cont.querySelectorAll('[data-tarea]').forEach(el => {
    el.onclick = () => ve('tarea', { id: el.dataset.tarea })
    el.onkeydown = ev => { if (ev.key === 'Enter') el.onclick() }
  })
  cont.querySelectorAll('[data-ir]').forEach(el => {
    el.onclick = () => ve(el.dataset.ir, el.dataset.arg || null)
  })
}

function pinta (html) {
  const app = $('#app')
  app.innerHTML = html
  conecta(app)
  return app
}

// La misma caja en Hoy y dentro de cada lista. `anade` recibe el texto y dice si se guardó.
const cajaApuntar = (id, pista) => `<div class="rapida">
  <input id="${id}" placeholder="${esc(pista)}" autocomplete="off" enterkeyhint="done">
  <button class="boton principal" id="${id}-ok" aria-label="Añadir">+</button></div>`

function cableaCaja (id, anade) {
  const inp = $('#' + id)
  let ocupada = false
  const fn = async () => {
    const t = inp.value.trim()
    if (!t || ocupada) { inp.focus(); return }
    ocupada = true
    const ok = await anade(t)
    ocupada = false
    if (!ok) return
    inp.value = ''
    dibuja()
    // Volver a enfocar permite soltar varias seguidas sin tocar nada más.
    const nuevo = $('#' + id)
    if (nuevo) nuevo.focus()
  }
  $(`#${id}-ok`).onclick = fn
  inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); fn() } }
}
