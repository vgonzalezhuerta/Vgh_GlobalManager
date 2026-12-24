'use strict'

// Dónde puede ir una tarea: cada lista y sus apartados.
const destinos = () => LISTAS.archivos.flatMap(a => [{ ruta: a.ruta, sec: null, nombre: a.ruta.replace(/\.md$/i, '') }]
  .concat(a.md.secciones.map(s => ({ ruta: a.ruta, sec: s, nombre: ' '.repeat((s.nivel - 1) * 3) + s.nombre }))))

// `arg.id` edita una tarea; sin él se crea una en `arg.ruta`, y en `arg.sec` si viene.
registra('tarea', arg => {
  const t = arg.id ? tareaDe(arg.id) : null
  if (arg.id && !t) { status('Esa tarea ya no está en la lista.', true); atras(); return }
  const v = t || { crudoTitulo: '', bloque: '', pri: '', due: null, time: null, repeat: null }
  const ds = destinos()
  const ruta = t ? t.ruta : arg.ruta || rutaEntrada()
  if (!ds.some(d => d.ruta === ruta)) ds.unshift({ ruta, sec: null, nombre: nombreLista(ruta) })
  const aqui = ds.findIndex(d => d.ruta === ruta && (d.sec ? d.sec.linea : null) === (t ? t.seccionLinea : arg.sec ? arg.sec.linea : null))
  const pris = [['', 'normal'], ['🔼', 'alta'], ['⏫', 'urgente']]
  if (v.pri && !pris.some(p => p[0] === v.pri)) pris.push([v.pri, v.pri])
  const r = v.repeat || { n: 1, unit: '', from: 'due' }
  const enlaces = [...new Set(`${v.crudoTitulo} ${v.bloque}`.match(/https?:\/\/[^\s)>\]]+/g) || [])]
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
    <label class="campo"><span>Detalles e historial (Markdown)</span><textarea id="t-det">\n${esc(v.bloque)}</textarea></label>
    ${enlaces.map(e => `<div class="botones"><a class="boton" href="${esc(e)}" target="_blank" rel="noopener">Abrir ${esc(new URL(e).hostname)}</a></div>`).join('')}
    <div class="botones"><button class="boton principal" id="t-ok">${t ? 'Guardar' : 'Crear'}</button>
      ${t ? `<button class="boton" id="t-hecha">${t.hecha ? 'Reabrir' : 'Hecha'}</button>` : ''}</div>
    ${t && t.due && !t.hecha ? `<div class="botones"><button class="boton" id="t-cal">Añadir a Google Calendar</button>
      <button class="boton" id="t-ics">.ics</button></div>
      <p class="pista">Se abre el evento ya montado y tú lo guardas. Si luego cambias la fecha o borras la
        tarea, cámbialo también en el calendario: la app no puede tocarlo.</p>` : ''}
    ${t ? '<div class="botones"><button class="boton peligro" id="t-borrar">Borrar</button></div>' : ''}`)
  if (!t) $('#t-tit').focus()

  $('#t-ok').onclick = async ev => {
    const d = {
      crudoTitulo: $('#t-tit').value.trim(),
      pri: $('#t-pri').value,
      due: $('#t-due').value || null,
      time: $('#t-time').value || null,
      repeat: $('#t-unit').value
        ? { n: Math.max(1, Math.floor(Number($('#t-n').value)) || 1), unit: $('#t-unit').value, from: $('#t-from').value }
        : null,
      bloque: $('#t-det').value.trimEnd()
    }
    if (!d.crudoTitulo) { status('Escribe qué hay que hacer.', true); return }
    if (d.repeat && !d.due) { status('Para que se repita hace falta una fecha.', true); return }
    const i = Number($('#t-dest').value)
    const { ruta: r2, sec } = ds[i]
    ev.target.disabled = true
    const ok = await guarda(async () => {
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
    })
    ev.target.disabled = false
    if (!ok) return
    status(t ? 'Guardada.' : 'Creada.')
    atras()
  }
  if (!t) return

  $('#t-hecha').onclick = async () => {
    if (t.repeat && !t.hecha) { PILA.pop(); ve('completar', arg.id); return }
    PILA.pop()
    sincronizaHistorial()
    await alterna(arg.id)
  }
  $('#t-borrar').onclick = async () => {
    if (!confirm(`¿Borrar «${t.title}»${t.bloque ? ' y todo lo que tiene debajo' : ''}?`)) return
    const c = await guarda(() => escribeLista(t.ruta, x => quitaTarea(x, t)))
    if (c) { status('Tarea borrada.', false, deshaz(c)); atras() }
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
