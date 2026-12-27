'use strict'

// Caja para escribir Markdown: botones de formato y la vista de cómo queda. La usan la
// descripción de una tarea y el texto entero de una lista.
const BOTONES_MD = [
  ['b', '<b>N</b>', 'Negrita'], ['i', '<i>C</i>', 'Cursiva'], ['s', '<s>T</s>', 'Tachado'], ['m', '<mark>R</mark>', 'Resaltado'],
  ['nota', '[[ ]] MindMap', 'Enlazar una nota o sección de MindMap'], ['web', '🔗 Web', 'Enlazar una página web'],
  ['li', '• Lista', 'Lista'], ['num', '1. Lista', 'Lista numerada'], ['ta', '☑ Casilla', 'Casilla'],
  ['mas', '⇥', 'Meter hacia dentro'], ['menos', '⇤', 'Sacar hacia fuera'],
  ['h', 'Título', 'Título'], ['cita', '❝ Cita', 'Cita'], ['cod', '&lt;/&gt;', 'Código'], ['undo', '↶', 'Deshacer'], ['redo', '↷', 'Rehacer']
]

function editorMd (id, valor, { ver = false, alto = false, etiqueta = 'Descripción' } = {}) {
  return `<div class="ed" id="${id}-ed">
    <div class="seg"><button type="button" data-modo="escribir" aria-pressed="${!ver}">Escribir</button>
      <button type="button" data-modo="ver" aria-pressed="${ver}">Ver</button></div>
    <div class="ed-bar" role="toolbar" aria-label="Formato" ${ver ? 'hidden' : ''}>${BOTONES_MD.map(([k, t, n]) =>
      `<button type="button" data-md="${k}" title="${n}" aria-label="${n}">${t}</button>`).join('')}</div>
    <textarea id="${id}" class="${alto ? 'md' : ''}" spellcheck="false" aria-label="${esc(etiqueta)}" ${ver ? 'hidden' : ''}>\n${esc(valor)}</textarea>
    <div class="md-vista" ${ver ? '' : 'hidden'}></div></div>`
}

function cableaEditor (id) {
  const caja = $(`#${id}-ed`)
  const t = $('#' + id)
  const vista = caja.querySelector('.md-vista')
  const barra = caja.querySelector('.ed-bar')
  const pintaVista = () => {
    if (vista.hidden) return
    vista.innerHTML = t.value.trim() ? vistaMd(t.value) : '<p class="pista" style="margin:0">Sin descripción. Pulsa «Escribir».</p>'
    cableaVista(vista)
  }
  caja.querySelectorAll('[data-modo]').forEach(b => {
    b.onclick = () => {
      const ver = b.dataset.modo === 'ver'
      vista.hidden = !ver
      t.hidden = barra.hidden = ver
      caja.querySelectorAll('[data-modo]').forEach(x => x.setAttribute('aria-pressed', x === b))
      if (ver) pintaVista(); else t.focus()
    }
  })
  // Sin esto el botón se lleva el foco: se cierra el teclado del móvil y se pierde la selección.
  barra.onpointerdown = barra.onmousedown = e => e.preventDefault()
  barra.onclick = e => { const b = e.target.closest('[data-md]'); if (b) formatoMd(t, b.dataset.md) }
  t.addEventListener('beforeinput', e => {
    if ((e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') && sigueLista(t)) e.preventDefault()
  })
  t.addEventListener('input', pintaVista)
  pintaVista()
  return t
}

// Con execCommand, y no cambiando `value`, para que funcione deshacer.
function insertaMd (t, s) {
  t.focus()
  const hecho = s ? document.execCommand('insertText', false, s) : document.execCommand('delete')
  if (!hecho && (s || t.selectionStart !== t.selectionEnd)) {
    t.setRangeText(s, t.selectionStart, t.selectionEnd, 'end')
    t.dispatchEvent(new Event('input'))
  }
}

function envuelveMd (t, x) {
  const v = t.value
  let a = t.selectionStart
  let b = t.selectionEnd
  while (a < b && /\s/.test(v[a])) a++
  while (b > a && /\s/.test(v[b - 1])) b--
  const n = x.length
  const s = v.slice(a, b)
  const suelto = n > 1 || (v[a - 2] !== '*' && v[b + 1] !== '*')
  if (v.slice(Math.max(0, a - n), a) === x && v.slice(b, b + n) === x && suelto) {
    t.setSelectionRange(a - n, b + n)
    insertaMd(t, s)
    t.setSelectionRange(a - n, b - n)
    return
  }
  t.setSelectionRange(a, b)
  insertaMd(t, x + s + x)
  t.setSelectionRange(a + n, b + n)
}

function lineasMd (t, fn) {
  const v = t.value
  const cur = t.selectionStart
  const varias = t.selectionEnd > cur
  const a = v.lastIndexOf('\n', cur - 1) + 1
  let b = v.indexOf('\n', Math.max(a, t.selectionEnd - (varias ? 1 : 0)))
  if (b < 0) b = v.length
  const antes = v.slice(a, b)
  const s = fn(antes.split('\n')).join('\n')
  if (s === antes) { t.focus(); return }
  t.setSelectionRange(a, b)
  insertaMd(t, s)
  if (varias) t.setSelectionRange(a, a + s.length)
  else { const c = Math.max(a, cur + s.length - antes.length); t.setSelectionRange(c, c) }
}

const MARCAS_MD = {
  li: [/^\s*[-*+] (?!\[[ xX]\] )/, () => '- '],
  num: [/^\s*\d+[.)] /, i => i + '. '],
  ta: [/^\s*[-*+] \[[ xX]\] /, () => '- [ ] '],
  cita: [/^\s*> /, () => '> '],
  h: [/^\s*#{1,6} /, () => '### ']
}

async function formatoMd (t, k) {
  const par = { b: '**', i: '*', s: '~~', m: '==' }[k]
  if (par) envuelveMd(t, par)
  else if (k === 'undo' || k === 'redo') { t.focus(); document.execCommand(k) }
  else if (k === 'mas') lineasMd(t, L => L.map(l => l.trim() || L.length === 1 ? '  ' + l : l))
  else if (k === 'menos') lineasMd(t, L => L.map(l => l.replace(/^(\t| {1,2})/, '')))
  else if (k === 'cod') {
    if (t.value.slice(t.selectionStart, t.selectionEnd).includes('\n')) lineasMd(t, L => ['```', ...L, '```'])
    else envuelveMd(t, '`')
  } else if (MARCAS_MD[k]) {
    const [es, pon] = MARCAS_MD[k]
    lineasMd(t, L => {
      const quita = L.every(l => es.test(l) || (L.length > 1 && !l.trim()))
      let i = 0
      return L.map(l => L.length > 1 && !l.trim() ? l
        : l.replace(/^(\s*)(?:[-*+] \[[ xX]\] |[-*+] |\d+[.)] |> |#{1,6} )?/, (_, e) => e + (quita ? '' : pon(++i))))
    })
  } else {
    const [a, b] = [t.selectionStart, t.selectionEnd]
    const sel = t.value.slice(a, b)
    const s = await (k === 'nota' ? eligeNota(sel) : eligeWeb(sel))
    if (!t.isConnected) return
    t.focus()
    t.setSelectionRange(a, b)
    if (s) insertaMd(t, s)
  }
}

// Intro dentro de una lista la continúa; en un punto vacío la termina. Devuelve si se ha ocupado.
function sigueLista (t) {
  if (t.selectionStart !== t.selectionEnd) return false
  const c = t.selectionStart
  const ini = t.value.lastIndexOf('\n', c - 1) + 1
  const m = /^(\s*)([-*+] \[[ xX]\] |[-*+] |> |(\d+)([.)]) )(.*)$/.exec(t.value.slice(ini, c))
  if (!m) return false
  // En otro turno: dentro de `beforeinput` el navegador no deja modificar el texto.
  setTimeout(() => {
    if (!m[5].trim()) { t.setSelectionRange(ini, c); insertaMd(t, m[1]); return }
    insertaMd(t, '\n' + m[1] + (m[3] ? Number(m[3]) + 1 + m[4] + ' ' : m[2].replace(/\[[xX]\]/, '[ ]')))
  })
  return true
}

/* ---------- la vista ---------- */

function cableaVista (cont) {
  cont.querySelectorAll('a[data-dest]').forEach(a => {
    const { dest, ancla, cadena } = a.dataset
    const t = cadena && buscaCadena({ destino: dest, sec: ancla, titulo: cadena })
    if (cadena) a.insertAdjacentText('beforebegin', t ? (t.hecha ? '✅ ' : '⬜ ') : '⚠️ ')
    const l = dest && buscaLista(dest)
    if (!t && !l && dest) {
      a.href = urlMindMap(dest, ancla)
      a.target = '_blank'
      a.rel = 'noopener'
      return
    }
    a.onclick = ev => {
      ev.preventDefault()
      if (!t && !l) return
      if (puedeSalir()) { if (t) ve('tarea', { id: idDe(t) }); else abreLista(l.ruta, ancla) }
    }
  })
  cont.querySelectorAll('img[data-img]').forEach(async img => {
    const f = await leeImagen(img.dataset.img)
    if (!f) { img.replaceWith(`🖼 ${img.alt || img.dataset.img}`); return }
    img.onload = () => URL.revokeObjectURL(img.src)
    img.src = URL.createObjectURL(f)
  })
}

async function leeImagen (nombre) {
  const n = nombre.split('/').pop()
  if (raiz) for (const d of ['adjuntos', '.adjuntos']) {
    try { return await (await (await dirDe([d])).getFileHandle(n)).getFile() } catch (e) {}
  }
  return null
}

/* ---------- diálogos ---------- */

// Va dentro de #app: si la pantalla cambia, desaparece con ella.
function dialogo (html) {
  const d = document.createElement('dialog')
  d.innerHTML = html + '<div class="botones"><button type="button" class="boton" data-cierra>Cancelar</button></div>'
  $('#app').append(d)
  d.addEventListener('close', () => d.remove())
  d.querySelector('[data-cierra]').onclick = () => d.close()
  d.showModal()
  return d
}

// Un buscador con resultados. `busca(texto)` devuelve [{ tit, sub, valor }]; `alElegir(valor)`
// devuelve true para seguir abierto.
function cableaBuscador (d, busca, alElegir) {
  const inp = d.querySelector('input')
  const res = d.querySelector('.res')
  let l = []
  const pinta = () => {
    l = busca(sinTildes(inp.value.trim()).split(/\s+/).filter(Boolean))
    res.innerHTML = l.slice(0, 60).map((x, i) => `<button type="button" class="fila" data-i="${i}"><span class="cuerpo">
      <span class="tit">${esc(x.tit)}</span>${x.sub ? `<span class="meta">${esc(x.sub)}</span>` : ''}</span></button>`).join('') ||
      '<p class="pista" style="margin:12px">Nada coincide.</p>'
  }
  inp.oninput = pinta
  res.onclick = e => { const b = e.target.closest('[data-i]'); if (b) alElegir(l[Number(b.dataset.i)].valor) }
  pinta()
  return pinta
}
const casaCon = (ps, s) => { const h = sinTildes(s); return ps.every(p => h.includes(p)) }

// → `[[Nota#Sección]]`, o null si se cancela.
function eligeNota (sel) {
  return new Promise(ok => {
    let r = null
    const d = dialogo('<h2>Enlazar con MindMap</h2><div class="aqui"></div>')
    d.addEventListener('close', () => ok(r))
    const aqui = d.querySelector('.aqui')
    const texto = sel.includes('\n') ? '' : sel.trim()
    const fin = (n, sec) => { r = enlaceA(n.destino, sec, texto); d.close() }

    const secciones = async n => {
      aqui.innerHTML = '<p class="pista" style="margin:0">Leyendo la nota…</p>'
      let ts
      try { ts = await titulosDe(n) } catch (e) { status('No se pudieron leer las secciones: ' + e.message, true); ts = [] }
      if (!d.open) return
      if (!ts.length) { fin(n); return }
      aqui.innerHTML = `<p class="pista" style="margin:0 0 8px">${esc(n.nombre)}: ¿a qué parte?</p><div class="tarjeta res">
        <button type="button" class="fila" data-i="-1"><span class="cuerpo"><span class="tit">Toda la nota</span></span></button>${
        ts.map((s, i) => `<button type="button" class="fila" data-i="${i}"><span class="cuerpo" style="padding-left:${(s.nivel - 1) * 14}px">
          <span class="meta">${esc(s.nombre)}</span></span></button>`).join('')}</div>`
      aqui.querySelector('.res').onclick = e => {
        const b = e.target.closest('[data-i]')
        if (b) fin(n, Number(b.dataset.i) < 0 ? '' : ts[Number(b.dataset.i)].crudoNombre)
      }
    }

    const notas = () => {
      aqui.innerHTML = `<input placeholder="Buscar nota…" aria-label="Buscar nota" autocomplete="off"><div class="tarjeta res"></div>
        <p class="pista" style="margin:0">${mapaRaiz ? `Notas de «${esc(MAPA.nombre)}» y tus listas.` : 'Solo salen tus listas. Para enlazar cualquier nota, elige la carpeta entera de MindMap: solo se lee.'}</p>
        <div class="botones"><button type="button" class="boton" data-mapa>${mapaRaiz ? 'Releer MindMap' : 'Elegir la carpeta de MindMap'}</button></div>`
      let todasLas = notasParaEnlazar()
      const pinta = cableaBuscador(aqui, ps => todasLas.filter(n => casaCon(ps, sinMd(n.ruta)))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }))
        .map(n => ({ tit: n.nombre, sub: carpetaLista(n.ruta), valor: n })), secciones)
      const relee = async pedir => {
        try { if (!await leeMapa(pedir) && pedir) status('Sin permiso no se puede leer la carpeta de MindMap.', true) } catch (e) {
          status('No se pudo leer la carpeta de MindMap: ' + e.message, true)
        }
        todasLas = notasParaEnlazar()
        if (aqui.querySelector('[data-mapa]')) pinta()
      }
      aqui.querySelector('[data-mapa]').onclick = async () => {
        if (mapaRaiz) await relee(true)
        else if (await eligeMapa()) notas()
      }
      if (mapaRaiz) relee(false)
    }
    notas()
  })
}

function eligeWeb (sel) {
  return new Promise(ok => {
    let r = null
    const es = /^(https?:\/\/|www\.)\S+$/i.test(sel.trim())
    const d = dialogo(`<h2>Enlace web</h2><label class="campo"><span>Dirección</span><input id="w-url" type="url" inputmode="url" autocomplete="off"
        placeholder="https://" value="${es ? esc(sel.trim()) : ''}"></label>
      <label class="campo"><span>Texto (opcional)</span><input id="w-txt" autocomplete="off" value="${es ? '' : esc(sel.trim())}"></label>
      <div class="botones"><button type="button" class="boton principal" id="w-ok">Insertar</button></div>`)
    d.addEventListener('close', () => ok(r))
    $('#w-ok').onclick = () => {
      let u = $('#w-url').value.trim()
      if (u && !/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u
      if (!/^(https?:\/\/|mailto:|tel:)\S+$/i.test(u)) {
        // Un aviso normal quedaría tapado por el diálogo.
        $('#w-url').setCustomValidity('Esa dirección no es válida.')
        $('#w-url').reportValidity()
        return
      }
      u = u.replace(/\(/g, '%28').replace(/\)/g, '%29')
      const t = $('#w-txt').value.replace(/[[\]\n]/g, ' ').trim()
      r = t ? `[${t}](${u})` : u
      d.close()
    }
    $('#w-url').oninput = e => e.target.setCustomValidity('')
    $('#w-url').focus()
  })
}

// → la tarea elegida, o null.
function eligeTarea (vale) {
  return new Promise(ok => {
    let r = null
    const d = dialogo('<h2>Encadenar una tarea</h2><input placeholder="Buscar tarea…" aria-label="Buscar tarea" autocomplete="off"><div class="tarjeta res"></div>')
    d.addEventListener('close', () => ok(r))
    const ts = pendientes().filter(vale).sort(ordenTareas)
    cableaBuscador(d, ps => ts.filter(t => casaCon(ps, t.title + ' ' + rutaDe(t)))
      .map(t => ({ tit: t.title, sub: rutaDe(t), valor: t })), t => { r = t; d.close() })
  })
}
