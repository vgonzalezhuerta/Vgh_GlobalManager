'use strict'

registra('ajustes', () => {
  cabecera('Ajustes')
  pinta(`
    <h2 class="sec">Carpeta de listas</h2>
    <p class="pista" style="margin-top:0">${LISTAS.nombre
      ? `«${esc(LISTAS.nombre)}» · ${LISTAS.archivos.length} listas · ${pendientes().length} por hacer${
        LISTAS.leido ? ' · leída el ' + esc(fmtFechaHora(LISTAS.leido)) : ''}`
      : 'Elige la carpeta de listas que usas en MindMap.'}</p>
    <div class="botones">
      <button class="boton principal" id="a-carpeta">${LISTAS.nombre ? 'Cambiar carpeta' : 'Elegir carpeta'}</button>
      ${LISTAS.nombre ? '<button class="boton" id="a-sync">Releer</button>' : ''}
    </div>
    ${LISTAS.nombre ? '<div class="botones"><button class="boton peligro" id="a-olvidar">Olvidar la carpeta</button></div>' : ''}
    <p class="pista">Es lo único que guarda tus tareas: un archivo Markdown por lista, los mismos que ves en
      MindMap. La app no los copia a ningún sitio. Para verlos en otro dispositivo o tener una copia de
      seguridad, tiene que sincronizar o copiar esa carpeta otro programa.</p>

    <h2 class="sec">Carpeta de MindMap</h2>
    <p class="pista" style="margin-top:0">${MAPA.nombre
      ? `«${esc(MAPA.nombre)}» · ${MAPA.notas.length} notas. Solo se lee, para poder enlazarlas.`
      : 'Elige la carpeta entera de MindMap si quieres enlazar tus tareas con cualquier nota o sección. Solo se lee.'}</p>
    <div class="botones"><button class="boton" id="a-mapa">${MAPA.nombre ? 'Cambiar carpeta' : 'Elegir carpeta'}</button>
      ${MAPA.nombre ? '<button class="boton" id="a-mapa-no">Olvidar</button>' : ''}</div>

    <h2 class="sec">Recordatorios</h2>
    <div class="dos">
      <label class="campo"><span>Hora por defecto</span>
        <input id="a-hora" type="time" value="${esc(horaDefecto())}"></label>
      <label class="campo"><span>Avisar antes</span>
        <select id="a-aviso">${[
          [0, 'a la hora'], [30, '30 min'], [120, '2 h'], [540, '9 h'], [1440, '1 día'], [2880, '2 días']
        ].map(([m, l]) => `<option value="${m}" ${avisoDefecto() === m ? 'selected' : ''}>${esc(l)}</option>`).join('')}
        </select></label>
    </div>
    <div class="botones">
      <button class="boton" id="a-ics">Exportar todo a .ics</button>
    </div>
    <p class="pista">El .ics se abre con Google Calendar y mete todos los eventos de una vez.
      Es la forma rápida de poner al día el calendario sin ir tarea por tarea.</p>

    <div class="linea">
      <input type="checkbox" id="a-notif" ${avisosOn() ? 'checked' : ''}>
      <span>Avisar de lo vencido al abrir la app</span>
    </div>
    <p class="pista">La web no puede lanzar un aviso a una hora concreta con la app cerrada, ni
      escribir en el calendario del móvil: eso lo hacen las apps nativas con un permiso de Android
      que a una página no se le da. Por eso el aviso de verdad es el evento de Google Calendar.</p>

    <h2 class="sec">Aplicación</h2>
    ${estaInstalada()
      ? '<p class="pista">Está funcionando como app instalada.</p>'
      : promptInstalar
        ? `<div class="botones"><button class="boton principal" id="a-instalar">Instalar en este dispositivo</button></div>`
        : `<p class="pista">Chrome todavía no ofrece instalar esta página. Abajo está el porqué.</p>`}
    <div class="botones">
      <button class="boton" id="a-buscar">Buscar actualizaciones</button>
      ${hayNueva ? '<button class="boton principal" id="a-aplicar">Actualizar ahora</button>' : ''}
    </div>
    <p class="pista">Versión instalada: <span id="version">…</span>${
      ultimaBusqueda() ? ' · comprobado el ' + esc(fmtFechaHora(ultimaBusqueda())) : ''}${
      hayNueva ? ' · hay una versión nueva descargada, esperando a que la apliques' : ''}</p>
    <div class="botones"><button class="boton peligro" id="a-reinstalar">Forzar recarga completa</button></div>
    <p class="pista">Si la app se queda atascada en una versión vieja: borra la copia guardada y la
      descarga otra vez. Tus listas no se tocan.</p>

    <h2 class="sec">Diagnóstico de instalación</h2>
    <div id="a-diag"><p class="pista">Comprobando…</p></div>
    <p class="pista">Android guarda los accesos directos del icono <strong>al instalar</strong> la app,
      no al actualizarla. Si se añadieron después, hay que desinstalarla y volver a instalarla para
      que aparezcan. Tus listas no se pierden: están en su carpeta.</p>`)

  $('#a-carpeta').onclick = async () => { if (await eligeCarpeta()) dibuja() }
  if (LISTAS.nombre) {
    $('#a-sync').onclick = () => sincroniza(true)
    $('#a-olvidar').onclick = async () => {
      if (!confirm('¿Olvidar la carpeta? Las listas siguen en ella; solo se dejan de ver aquí.')) return
      await olvidaCarpeta()
      status('Carpeta olvidada.')
      dibuja()
    }
  }

  $('#a-mapa').onclick = async () => { if (await eligeMapa()) dibuja() }
  if (MAPA.nombre) $('#a-mapa-no').onclick = async () => { await olvidaMapa(); dibuja() }

  $('#a-hora').onchange = e => setHoraDefecto(e.target.value)
  $('#a-aviso').onchange = e => setAvisoDefecto(Number(e.target.value))

  $('#a-ics').onclick = () => {
    const n = descargaIcs(pendientes(), `globalmanager-${hoyISO()}.ics`)
    if (n) status(`${n} evento(s) en el archivo. Ábrelo con Google Calendar.`)
  }
  $('#a-notif').onchange = async e => {
    if (e.target.checked) e.target.checked = await pidePermisoAvisos()
    else localStorage.setItem('gm_avisos', '0')
  }

  const inst = $('#a-instalar')
  if (inst) inst.onclick = instala
  $('#a-buscar').onclick = buscaActualizacion
  const apl = $('#a-aplicar')
  if (apl) apl.onclick = aplicaActualizacion
  $('#a-reinstalar').onclick = reinstala

  // El diagnóstico lee el manifiesto y el registro del service worker, así que llega
  // después de pintar.
  diagnostico().then(lineas => {
    const cont = $('#a-diag')
    if (!cont) return
    cont.innerHTML = '<div class="tarjeta">' + lineas.map(([que, ok, detalle]) =>
      `<div class="fila" style="cursor:default">
        <span class="emoji">${ok ? '✅' : '⚠️'}</span>
        <span class="cuerpo"><span class="tit">${esc(que)}</span>
        <span class="meta">${esc(detalle)}</span></span></div>`).join('') + '</div>'
  }).catch(e => {
    const cont = $('#a-diag')
    if (cont) cont.innerHTML = `<p class="pista">No se pudo completar el diagnóstico: ${esc(e.message)}</p>`
  })

  pintaVersion()
})
