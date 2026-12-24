'use strict'

// Ninguna API de navegador puede escribir en el calendario del móvil: eso lo hacen las
// apps nativas con un permiso de Android que a una página web no se le da. Lo que sí se
// puede es abrir Google Calendar con el evento ya montado para que el usuario confirme
// de un toque, y exportar un .ics que Calendar importa entero.
const zona = () => (Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid')
const FREQ = { day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }
const DURACION = 30

// Solo la periodicidad contada desde la fecha prevista se puede escribir como RRULE.
// «Cada 6 meses desde que se hace» depende de cuándo se haga, así que va como evento
// suelto que se vuelve a proponer cada vez que se completa la tarea.
function rrule (rep) {
  if (!rep || !rep.n || rep.from === 'done') return null
  const f = FREQ[rep.unit]
  return f ? `RRULE:FREQ=${f};INTERVAL=${rep.n}` : null
}

const pad = n => String(n).padStart(2, '0')

function momentos (t) {
  const [h, m] = (t.time || horaDefecto()).split(':').map(Number)
  const [a, me, d] = t.due.split('-').map(Number)
  const ini = new Date(a, me - 1, d, h, m, 0)
  const fin = new Date(ini.getTime() + DURACION * 60000)
  const sello = f => `${f.getFullYear()}${pad(f.getMonth() + 1)}${pad(f.getDate())}T${pad(f.getHours())}${pad(f.getMinutes())}00`
  return { ini: sello(ini), fin: sello(fin) }
}

function cuerpoEvento (t) {
  return [rutaDe(t), t.bloque]
    .filter(Boolean).join('\n\n')
}

// Enlace de plantilla de Google Calendar. En Android lo recoge la app de Calendar y
// abre la pantalla de evento nuevo ya rellena.
function enlaceEvento (t) {
  const { ini, fin } = momentos(t)
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: t.title,
    dates: `${ini}/${fin}`,
    details: cuerpoEvento(t),
    ctz: zona()
  })
  const r = rrule(t.repeat)
  if (r) p.set('recur', r)
  return 'https://calendar.google.com/calendar/render?' + p.toString()
}

/* ---------- .ics ---------- */

const escIcs = s => String(s == null ? '' : s)
  .replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

// El formato obliga a partir las líneas de más de 75 octetos, con un espacio al empezar
// la continuación. Sin esto, una descripción larga rompe el archivo.
function pliega (linea) {
  const b = new TextEncoder().encode(linea)
  if (b.length <= 75) return linea
  const trozos = []
  let i = 0
  while (i < linea.length) {
    let corte = i
    let bytes = 0
    const tope = trozos.length ? 74 : 75
    while (corte < linea.length && bytes + new TextEncoder().encode(linea[corte]).length <= tope) {
      bytes += new TextEncoder().encode(linea[corte]).length
      corte++
    }
    trozos.push((trozos.length ? ' ' : '') + linea.slice(i, corte))
    i = corte
  }
  return trozos.join('\r\n')
}

// Con el mismo UID, volver a importar actualiza el evento en vez de duplicarlo.
function huella (s) {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0
  return h.toString(36)
}

// Las horas van «flotantes», sin zona ni Z: significan la hora local de quien lo importa,
// que es justo lo que se quiere en un recordatorio personal, y evita tener que meter un
// bloque VTIMEZONE entero en el archivo.
function ics (tareas) {
  const ahoraUTC = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const l = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GlobalManager//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH']
  for (const t of tareas) {
    if (!t.due) continue
    const { ini, fin } = momentos(t)
    l.push('BEGIN:VEVENT')
    l.push(`UID:gm-${huella(t.ruta + t.title)}@globalmanager`)
    l.push(`DTSTAMP:${ahoraUTC}`)
    l.push(`DTSTART:${ini}`)
    l.push(`DTEND:${fin}`)
    l.push(`SUMMARY:${escIcs(t.title)}`)
    const c = cuerpoEvento(t)
    if (c) l.push(`DESCRIPTION:${escIcs(c)}`)
    const r = rrule(t.repeat)
    if (r) l.push(r)
    l.push('BEGIN:VALARM', `TRIGGER:-PT${avisoDefecto()}M`, 'ACTION:DISPLAY',
      `DESCRIPTION:${escIcs(t.title)}`, 'END:VALARM')
    l.push('END:VEVENT')
  }
  l.push('END:VCALENDAR')
  return l.map(pliega).join('\r\n') + '\r\n'
}

function descargaIcs (tareas, nombre) {
  const conFecha = tareas.filter(t => t.due)
  if (!conFecha.length) { status('No hay ninguna tarea con fecha que exportar.', true); return 0 }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([ics(conFecha)], { type: 'text/calendar;charset=utf-8' }))
  a.download = nombre
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  return conFecha.length
}

function abreCalendario (t) {
  window.open(enlaceEvento(t), '_blank', 'noopener')
}
