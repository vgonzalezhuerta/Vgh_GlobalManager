'use strict'

// Dónde puede ir una tarea: cada lista y sus apartados.
const destinos = () => LISTAS.archivos.flatMap(a => [{ ruta: a.ruta, sec: null, nombre: a.ruta.replace(/\.md$/i, '') }]
  .concat(a.md.secciones.map(s => ({ ruta: a.ruta, sec: s, nombre: ' '.repeat((s.nivel - 1) * 3) + s.nombre }))))

// `arg.id` edita una tarea; sin él se crea una en `arg.ruta`, y en `arg.sec` si viene.
registra('tarea', arg => {
  let t = arg.id ? tareaDe(arg.id) : null
  if (arg.id && !t) { status('Esa tarea ya no está en la lista.', true); atras(); return }
  const v = t || { crudoTitulo: '', bloque: '', pri: '', due: null, time: null, repeat: null }
  let ds = destinos()
  const ruta = t ? t.ruta : arg.ruta || rutaEntrada()
  if (!ds.some(d => d.ruta === ruta)) ds.unshift({ ruta, sec: null, nombre: nombreLista(ruta) })
  const aqui = ds.findIndex(d => d.ruta === ruta && (d.sec ? d.sec.linea : null) === (t ? t.seccionLinea : arg.sec ? arg.sec.linea : null))
  const pris = [['', 'normal'], ['🔼', 'alta'], ['⏫', 'urgente']]
  if (v.pri && !pris.some(p => p[0] === v.pri)) pris.push([v.pri, v.pri])
  const r = v.repeat || { n: 1, unit: '', from: 'due' }
  const enlaces = [...new Set(v.crudoTitulo.match(/https?:\/\/[^\s)>\]]+/g) || [])]
  const sel = (o, x) => `<option value="${esc(o[0])}" ${o[0] === x ? 'selected' : ''}>${esc(o[1])}</option>`

  cabecera(t ? 'Tarea' : 'Nueva tarea', t ? rutaDe(t) : '')
  pinta(`
    <label class="campo"><span>Tarea</span><input id="t-tit" autocomplete="off" value="${esc(v.crudoTitulo)}"></label>
    <label class="campo"><span>Lista y sección</span><select id="t-dest">${ds.map((d, i) =>
      `<option value="${i}" ${i === aqui ? 'selected' : ''}>${esc(d.nombre)}</option>`).join('')}</select></label>
    <div class="dos">
      <label class="campo"><span>Fecha</span><input id="t-due" type="date" value="${esc(v.due || '')}"></label>
      <label class="campo"><span>Hora</span><input id="t-time" type="time" value="${esc(v.time || '')}"></label>
      <label class="campo"><span>Se repite cada</span><input id="t-n" type="number" min="1" inputmode="numeric" value="${r.n}"></label>
      <label class="campo"><span>&nbsp;</span><select id="t-unit">${[['', 'no se repite']]
        .concat(Object.entries(UNIDADES).map(([k, u]) => [k, u[1]])).map(o => sel(o, r.unit)).join('')}</select></label>
      <label class="campo"><span>Contando</span><select id="t-from">
        ${[['due', 'desde la fecha'], ['done', 'desde que se hace']].map(o => sel(o, r.from)).join('')}</select></label>
      <label class="campo"><span>Prioridad</span><select id="t-pri">${pris.map(o => sel(o, v.pri)).join('')}</select></label>
    </div>
    <div class="campo"><span>Descripción e historial</span>${editorMd('t-det', v.bloque, { ver: !!v.bloque })}</div>
    <h2 class="sec">Subtareas y tareas encadenadas</h2>
    <div id="t-hijas"></div>
    <div class="rapida"><input id="t-sub" placeholder="Nueva subtarea…" autocomplete="off" enterkeyhint="done">
      <button class="boton" id="t-sub-ok" aria-label="Añadir subtarea">+</button></div>
    <div class="botones" style="margin-top:8px"><button class="boton" id="t-cadena">🔗 Encadenar una tarea que ya existe</button></div>
    <div id="t-desde"></div>
    ${enlaces.map(e => `<div class="botones"><a class="boton" href="${esc(e)}" target="_blank" rel="noopener">Abrir ${esc(new URL(e).hostname)}</a></div>`).join('')}
    <div class="botones"><button class="boton principal" id="t-ok">${t ? 'Guardar' : 'Crear'}</button>
      ${t ? `<button class="boton" id="t-hecha">${t.hecha ? 'Reabrir' : 'Hecha'}</button>` : ''}</div>
    ${t && t.due && !t.hecha ? `<div class="botones"><button class="boton" id="t-cal">Añadir a Google Calendar</button>
      <button class="boton" id="t-ics">.ics</button></div>
      <p class="pista">Se abre el evento ya montado y tú lo guardas. Si luego cambias la fecha o borras la
        tarea, cámbialo también en el calendario: la app no puede tocarlo.</p>` : ''}
    ${t ? '<div class="botones"><button class="boton peligro" id="t-borrar">Borrar</button></div>' : ''}`)
  if (!t) $('#t-tit').focus()

  const det = cableaEditor('t-det')
  const campos = () => JSON.stringify(['tit', 'dest', 'due', 'time', 'n', 'unit', 'from', 'pri', 'det'].map(k => $('#t-' + k).value))
  let limpio = campos()
  const p = actual()
  p.sucia = () => !!$('#t-det') && campos() !== limpio

  // Lo que se toca en las subtareas se guarda al momento si la tarea ya existe, y se lleva con
  // ello la descripción, que es el mismo texto. Los demás campos esperan a «Guardar».
  const ponBloque = async texto => {
    det.value = texto
    det.dispatchEvent(new Event('input'))
    if (!t) return
    const otros = JSON.parse(campos()).slice(0, -1).join() === JSON.parse(limpio).slice(0, -1).join()
    const bloque = texto.trimEnd()
    if (!await guarda(() => escribeLista(t.ruta, x => cambiaBloque(x, t, bloque)))) return
    const n = listaDe(t.ruta).md.tareas.filter(x => x.crudo === t.crudo)
    t = n.find(x => x.linea === t.linea) || n[0]
    arg.id = idDe(t)
    const d2 = destinos()
    if (d2.length === ds.length) ds = d2
    if (otros && $('#t-det')) limpio = campos()
  }

  const pintaHijas = () => {
    const cont = $('#t-hijas')
    if (!cont) return
    const subs = leeMd(det.value).tareas
    const cs = cadenasDe(det.value).map(c => Object.assign(c, { t: buscaCadena(c) }))
    const casilla = (dato, hecha, tit) => `<button class="check" ${dato} role="checkbox" aria-checked="${hecha}" aria-pressed="${hecha}"
      aria-label="Completar: ${esc(tit)}">✓</button>`
    cont.innerHTML = subs.length || cs.length ? `<div class="tarjeta">${subs.map((s, i) => `
      <div class="fila ${s.hecha ? 'hecha' : ''}" data-sub="${i}" role="button" tabindex="0" style="padding-left:${14 + Math.min(sangria(s.crudo), 12) * 8}px">
        ${casilla(`data-sub-ok="${i}"`, s.hecha, s.title)}<span class="cuerpo"><span class="tit">${esc(s.title)}</span>
        ${etiquetas(s) ? `<span class="meta">${etiquetas(s)}</span>` : ''}</span></div>`).join('')}${cs.map((c, i) => `
      <div class="fila ${c.t && c.t.hecha ? 'hecha' : ''}" data-cad="${i}" role="button" tabindex="0">
        ${c.t ? casilla(`data-cad-ok="${i}"`, c.t.hecha, c.titulo) : '<span>⚠️</span>'}<span class="cuerpo"><span class="tit">🔗 ${esc(c.t ? c.t.title : c.titulo)}</span>
        <span class="meta">${c.t ? esc(rutaDe(c.t)) : `Ya no está en «${esc(c.destino)}»`}</span></span>
        <button class="icono" data-cad-x="${i}" aria-label="Desencadenar ${esc(c.titulo)}">✕</button></div>`).join('')}</div>` : ''
    const cada = (sel, fn) => cont.querySelectorAll(sel).forEach(el => {
      el.onclick = ev => { ev.stopPropagation(); fn(el) }
      el.onkeydown = ev => { ev.stopPropagation(); if (ev.key === 'Enter' && el.tagName !== 'BUTTON') fn(el) }
    })
    cada('[data-sub-ok]', async el => {
      const s = subs[Number(el.dataset.subOk)]
      if (s.repeat && !s.hecha) { abreSub(s, true); return }
      await ponBloque(marcaTarea(det.value, s).texto)
      pintaHijas()
    })
    cada('[data-sub]', el => abreSub(subs[Number(el.dataset.sub)]))
    cada('[data-cad-ok]', async el => {
      const c = cs[Number(el.dataset.cadOk)].t
      if (c.repeat && !c.hecha) { if (puedeSalir()) ve('completar', idDe(c)); return }
      if (await guarda(() => escribeLista(c.ruta, x => marcaTarea(x, c).texto))) pintaHijas()
    })
    cada('[data-cad]', el => {
      const c = cs[Number(el.dataset.cad)].t
      if (c && puedeSalir()) ve('tarea', { id: idDe(c) })
    })
    cada('[data-cad-x]', async el => {
      const L = det.value.split('\n')
      L.splice(cs[Number(el.dataset.cadX)].linea, 1)
      await ponBloque(L.join('\n'))
      pintaHijas()
    })
  }
  // Una subtarea es una tarea más de la lista, con su propia ficha.
  const abreSub = (s, completa) => {
    if (!t) { status('Crea antes la tarea y podrás abrir sus subtareas.'); return }
    if (!puedeSalir()) return
    const h = listaDe(t.ruta).md.tareas.find(x => x.linea === t.linea + 1 + s.linea)
    if (!h) { status('Guarda antes los cambios de la descripción.', true); return }
    ve(completa ? 'completar' : 'tarea', completa ? idDe(h) : { id: idDe(h) })
  }
  pintaHijas()
  det.addEventListener('input', debounce(pintaHijas, 200))
  const anadeSub = async () => {
    const inp = $('#t-sub')
    const x = inp.value.trim()
    if (!x) { inp.focus(); return }
    inp.value = ''
    await ponBloque(meteSubtarea(det.value, x))
    pintaHijas()
    inp.focus()
  }
  $('#t-sub-ok').onclick = anadeSub
  $('#t-sub').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); anadeSub() } }
  $('#t-cadena').onclick = async () => {
    const ya = cadenasDe(det.value).map(buscaCadena)
    // Ni ella misma, ni las que la contienen o ya están dentro, ni las ya encadenadas.
    const c = await eligeTarea(x => !ya.some(y => igualTarea(x, y)) &&
      !(t && x.ruta === t.ruta && ((x.linea >= t.linea && x.linea < t.fin) || (t.linea >= x.linea && t.linea < x.fin))))
    if (!c || !det.isConnected) return
    await ponBloque(meteCadena(det.value, enlaceDe(c)))
    pintaHijas()
  }
  const desde = t ? quienEncadena(t) : []
  if (desde.length) {
    $('#t-desde').innerHTML = `<h2 class="sec">Encadenada desde</h2><div class="tarjeta">${desde.map((x, i) => `
      <button class="fila" data-desde="${i}"><span class="cuerpo"><span class="tit">${esc(x.title)}</span>
      <span class="meta">${esc(rutaDe(x))}</span></span></button>`).join('')}</div>`
    $$('[data-desde]').forEach(b => { b.onclick = () => { if (puedeSalir()) ve('tarea', { id: idDe(desde[Number(b.dataset.desde)]) }) } })
  }

  $('#t-ok').onclick = async ev => {
    const d = {
      crudoTitulo: $('#t-tit').value.trim(),
      pri: $('#t-pri').value,
      due: $('#t-due').value || null,
      time: $('#t-time').value || null,
      repeat: $('#t-unit').value
        ? { n: Math.max(1, Math.floor(Number($('#t-n').value)) || 1), unit: $('#t-unit').value, from: $('#t-from').value }
        : null,
      bloque: det.value.trimEnd()
    }
    if (!d.crudoTitulo) { status('Escribe qué hay que hacer.', true); return }
    if (d.repeat && !d.due) { status('Para que se repita hace falta una fecha.', true); return }
    const i = Number($('#t-dest').value)
    const { ruta: r2, sec } = ds[i]
    ev.target.disabled = true
    const ok = await guarda(async () => {
      const sigue = t && siguenCadenas(t)
      if (!t) await escribeLista(r2, x => insertaTarea(x || `# ${nombreLista(r2)}\n`, sec, d), 'si falta')
      else if (i === aqui) await escribeLista(r2, x => editaTarea(x, t, d))
      else if (r2 === t.ruta) await escribeLista(r2, x => insertaTarea(quitaTarea(x, t), sec, d, t.hecha))
      else {
        // Primero se comprueba que sigue en el origen y se escribe en el destino: si algo
        // falla a medias queda repetida, nunca perdida.
        await escribeLista(t.ruta, x => { quitaTarea(x, t); return x })
        await escribeLista(r2, x => insertaTarea(x, sec, d, t.hecha))
        await escribeLista(t.ruta, x => quitaTarea(x, t))
      }
      if (t) await sigue(r2, sec, leeCampos(d.crudoTitulo).title)
    })
    ev.target.disabled = false
    if (!ok) return
    p.sucia = null
    status(t ? 'Guardada.' : 'Creada.')
    atras()
  }
  if (!t) return

  $('#t-hecha').onclick = async () => {
    if (!puedeSalir()) return
    if (t.repeat && !t.hecha) { PILA.pop(); ve('completar', arg.id); return }
    PILA.pop()
    sincronizaHistorial()
    await alterna(arg.id)
  }
  $('#t-borrar').onclick = async () => {
    if (!confirm(`¿Borrar «${t.title}»${t.bloque ? ' y todo lo que tiene debajo' : ''}?`)) return
    const c = await guarda(() => escribeLista(t.ruta, x => quitaTarea(x, t)))
    if (c) { p.sucia = null; status('Tarea borrada.', false, deshaz(c)); atras() }
  }
  const cal = $('#t-cal')
  if (cal) {
    cal.onclick = () => abreCalendario(t)
    $('#t-ics').onclick = () => descargaIcs([t], `${limpiaNombre(t.title).slice(0, 40) || 'tarea'}.ics`)
  }
}, true)

registra('completar', id => {
  const t = tareaDe(id)
  if (!t) { status('Esa tarea ya no está en la lista.', true); atras(); return }
  cabecera('Completar', t.title)
  pinta(`<label class="campo"><span>¿Qué se ha hecho? (opcional)</span>
      <textarea id="c-nota" placeholder="Filtro cambiado, referencia XYZ-12…"></textarea></label>
    <p class="pista">Se repite ${esc(fmtPeriodo(t.repeat))}: no se marca, pasa al ${esc(fmtFecha(siguienteFecha(t)))}
      y esto queda apuntado debajo de la tarea.</p>
    <div class="botones"><button class="boton principal" id="c-ok">Hecha</button>
      <button class="boton" id="c-no">Cancelar</button></div>`)
  $('#c-no').onclick = atras
  $('#c-ok').onclick = async () => {
    if (!await guarda(() => escribeLista(t.ruta, x => completaPeriodica(x, t, $('#c-nota').value)))) return
    status(`Hecha. Próxima: ${fmtFecha(siguienteFecha(t))}.`)
    atras()
  }
}, true)
