'use strict'

// Lo pone a true el acceso directo «Apuntar tarea» del icono de Android.
let enfocaRapida = false

const tiraApps = () => `<div class="apps">${APPS.map(a =>
  `<a href="${esc(a.url)}" target="_blank" rel="noopener"><b>${a.icono}</b>${esc(a.nombre)}</a>`).join('')}</div>`

registra('hoy', () => {
  cabecera('Hoy', fechaLarga())
  const conFecha = pendientes().filter(t => t.due).sort(ordenTareas)
  const tramo = (titulo, ts) => ts.length ? `<h2 class="sec">${titulo}</h2>` + listaTareas(ts, { ruta: true }) : ''
  const tarde = conFecha.filter(t => diasHasta(t.due) < 0)
  const listas = LISTAS.archivos.filter(quedan)

  let html = banda() + cajaApuntar('h-rapida', 'Apuntar algo…') + tiraApps()
  if (PEND.length) html += `<p class="pista" style="margin-top:8px">${PEND.length} apunte(s) esperando a la carpeta de listas.</p>`
  html += tramo(`Con retraso · ${tarde.length}`, tarde) +
    tramo('Hoy', conFecha.filter(t => diasHasta(t.due) === 0)) +
    tramo('Próximos 14 días', conFecha.filter(t => diasHasta(t.due) > 0 && diasHasta(t.due) <= 14))
  if (listas.length) html += `<h2 class="sec">Listas · ${pendientes().length} por hacer</h2><div class="tarjeta">${listas.map(filaLista).join('')}</div>`
  else if (LISTAS.leido) html += '<div class="vacio"><strong>Nada pendiente</strong>No queda nada sin marcar en tus listas.</div>'
  pinta(html)

  cableaCaja('h-rapida', async x => {
    if (await apunta(x)) status('Apuntado en la Entrada.')
    return true
  })
  ponFab(() => ve('tarea', {}))
  cableaBanda()
})

function fechaLarga () {
  const d = new Date()
  const dias = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
  const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
    'septiembre', 'octubre', 'noviembre', 'diciembre']
  return `${dias[d.getDay()]}, ${d.getDate()} de ${meses[d.getMonth()]}`
}

// Una sola banda de aviso y por orden de importancia: sin carpeta no hay listas.
function banda () {
  if (dormida) {
    return `<div class="banda">El navegador necesita que confirmes otra vez el permiso sobre tu carpeta
      de listas. Es normal después de cerrar y abrir. Mientras, ves la última lectura.
      <button class="boton" data-banda="reconectar">Reconectar la carpeta</button></div>`
  }
  if (!hayCarpeta()) {
    return `<div class="banda">Elige la carpeta de listas que usas en MindMap. Todo lo que ves y apuntas
      aquí se guarda en ella, en archivos Markdown.
      <button class="boton" data-banda="elegir">Elegir carpeta de listas</button></div>`
  }
  if (CONFLICTOS.length) {
    const c = CONFLICTOS[0]
    const hay = !!listaDe(c.principal)
    return `<div class="banda">«${esc(nombreLista(c.principal))}» se cambió en dos dispositivos a la vez y Syncthing guardó
      una de las versiones aparte. ${hay
        ? 'Al juntarlas se queda lo de las dos: algo que borraste puede volver a salir.'
        : 'La lista ya no está en la carpeta, solo queda esa versión.'}${CONFLICTOS.length > 1 ? ` Hay ${CONFLICTOS.length} copias.` : ''}
      <button class="boton" data-banda="juntar">${hay ? 'Juntar las dos' : 'Recuperar la lista'}</button>
      <button class="boton" data-banda="apartar">${hay ? 'Quedarme con la actual' : 'No hace falta'}</button></div>`
  }
  if (VIEJO) {
    const n = vivosDe(VIEJO, 'tasks').length
    return `<div class="banda">Las ${n} tarea(s) que tenías en la app todavía no están en tus listas. Se creará
      una lista por área, sin tocar las que ya tienes.
      <button class="boton" data-banda="migrar">Pasarlas a mis listas</button>
      <button class="boton" data-banda="descartar">No hace falta</button></div>`
  }
  if (hayNueva) {
    return `<div class="banda">Hay una versión nueva descargada.
      <button class="boton" data-banda="actualizar">Actualizar ahora</button></div>`
  }
  if (promptInstalar && !estaInstalada()) {
    return `<div class="banda">Puedes instalar GlobalManager como app y abrirla desde la pantalla
      de inicio, sin la barra del navegador.
      <button class="boton" data-banda="instalar">Instalar</button></div>`
  }
  if (!('Notification' in window)) return ''
  if (Notification.permission === 'default' && localStorage.getItem('gm_avisos') !== '0') {
    return `<div class="banda">¿Quieres que la app te avise de lo vencido al abrirla?
      <button class="boton" data-banda="avisos">Activar notificaciones</button></div>`
  }
  return ''
}

function cableaBanda () {
  const c = CONFLICTOS[0]
  const acciones = {
    elegir: async () => { await eligeCarpeta(); dibuja(); muestraViaje() },
    reconectar: async () => { await sincroniza(true); muestraViaje() },
    juntar: () => resuelveConflicto(c, true),
    apartar: () => resuelveConflicto(c, false),
    migrar: pasaALista,
    descartar: descartaViejo,
    instalar: instala,
    actualizar: aplicaActualizacion,
    avisos: async () => { if (await pidePermisoAvisos()) { status('Notificaciones activadas.'); dibuja() } }
  }
  $$('[data-banda]').forEach(b => {
    b.onclick = async () => { b.disabled = true; await acciones[b.dataset.banda](); b.disabled = false }
  })
}
