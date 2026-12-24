'use strict'

// Hasta la v9 las tareas vivían en un modelo propio (IndexedDB y global.json en Drive).
// Esto las pasa una vez a listas .md. No borra nada de lo viejo: queda como copia.
let VIEJO = null

const vivosDe = (m, col) => (m[col] || []).filter(x => !x.deleted)

async function buscaViejo () {
  try {
    if (await idbGet('meta', 'migrado')) return
    const m = await idbGet('meta', 'modelo')
    if (m && ['tasks', 'projects', 'people'].some(c => vivosDe(m, c).length)) VIEJO = m
  } catch (e) {
    status('No se pudieron mirar las tareas de la versión anterior: ' + e.message, true)
  }
}

// El otro dispositivo pudo escribir después: por cada registro gana el más reciente.
function fusiona (local, remoto) {
  const out = {}
  for (const c of ['areas', 'projects', 'modules', 'people', 'tasks']) {
    const mapa = new Map((remoto[c] || []).map(x => [x.id, x]))
    for (const x of local[c] || []) {
      const y = mapa.get(x.id)
      if (!y || (x.updatedAt || 0) >= (y.updatedAt || 0)) mapa.set(x.id, x)
    }
    out[c] = Array.from(mapa.values())
  }
  return out
}

const isoDe = ms => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function tareaVieja (t) {
  const foto = f => `![[${f.name}]]`
  const bloque = [
    t.desc,
    t.url && !(t.desc || '').includes(t.url) && t.url,
    t.price && `- Precio: ${t.price} €`,
    t.qty && `- Cantidad: ${t.qty}`,
    ...(t.fields || []).map(f => `- ${f.k}: ${f.v}`),
    ...(t.photos || []).map(foto),
    // El de completar una tarea sin nota ni repetición no dice nada que no diga la casilla.
    ...(t.log || []).map(l => ['- ✅ ' + isoDe(l.at) + (l.note ? ' ' + l.note.replace(/\n/g, '\n  ') : ''),
      ...(l.photos || []).map(f => '  ' + foto(f))].join('\n'))
  ].filter(Boolean).join('\n')
  return {
    crudoTitulo: t.title || 'Sin título',
    pri: ['', '🔼', '⏫'][t.priority || 0] || '',
    due: t.due,
    time: t.due && t.time && t.time !== horaDefecto() ? t.time : null,
    repeat: t.repeat && t.repeat.n > 0 ? t.repeat : null,
    bloque
  }
}

function listaVieja (m, area) {
  const suyas = vivosDe(m, 'tasks').filter(t => t.areaId === area.id)
  const puestas = new Set()
  const out = [`# ${area.name}`, '']
  const pon = (ts) => {
    for (const t of ts.filter(x => !puestas.has(x.id))) {
      puestas.add(t.id)
      out.push(...montaTarea(tareaVieja(t), '- [', t.status === 'done', ''))
    }
    if (out[out.length - 1] !== '') out.push('')
  }
  const apartado = (nivel, nombre, notas, ts) => {
    out.push(`${'#'.repeat(nivel)} ${nombre}`, '')
    if (notas) out.push(notas, '')
    pon(ts)
  }

  const personas = area.kind === 'gifts' ? vivosDe(m, 'people') : []
  const tiendas = area.kind === 'shopping' ? [...new Set(suyas.map(t => t.store).filter(Boolean))] : []
  const proyectos = vivosDe(m, 'projects').filter(p => p.areaId === area.id)
  pon(suyas.filter(t => !personas.some(p => p.id === t.personId) && !tiendas.includes(t.store) &&
    !proyectos.some(p => p.id === t.projectId)))
  for (const p of personas) apartado(2, p.name, '', suyas.filter(t => t.personId === p.id))
  for (const s of tiendas) apartado(2, s, '', suyas.filter(t => t.store === s))
  for (const p of proyectos) {
    const mods = vivosDe(m, 'modules').filter(x => x.projectId === p.id)
    const del = suyas.filter(t => t.projectId === p.id)
    apartado(2, p.name, p.notes, del.filter(t => !mods.some(x => x.id === t.moduleId)))
    for (const x of mods) apartado(3, x.name, x.notes, del.filter(t => t.moduleId === x.id))
  }
  return out.join('\n').trimEnd() + '\n'
}

function nombreLibre (nombre) {
  const base = limpiaNombre(nombre) || 'Lista'
  const usado = n => LISTAS.archivos.some(a => a.ruta.toLowerCase() === (n + '.md').toLowerCase())
  let n = base
  for (let i = 1; usado(n); i++) n = `${base} (GlobalManager${i > 1 ? ' ' + i : ''})`
  return n + '.md'
}

async function pasaALista () {
  if (!VIEJO || !await reconecta(true)) { status('Hace falta la carpeta de listas.', true); return }

  let vieja = null
  try {
    const h = await idbGet('meta', 'root')
    if (h) {
      if (await permiso(h, true)) vieja = h
      if (!vieja) throw new Error('sin permiso')
      try {
        VIEJO = fusiona(VIEJO, JSON.parse(await (await (await vieja.getFileHandle('global.json')).getFile()).text()))
      } catch (e) { if (e.name !== 'NotFoundError') throw e }
    }
  } catch (e) {
    if (!confirm(`No se pudo leer el global.json de Google Drive (${e.message}). ¿Pasar solo lo que hay en este dispositivo?`)) return
  }

  let sinFoto = 0
  const ok = await guarda(async () => {
    await leeTodo()
    // Si se corta a medias, al repetir no se duplican las listas ya escritas.
    const hechas = await idbGet('meta', 'migrando') || []
    const una = async (id, fn) => {
      if (hechas.includes(id)) return
      await fn()
      hechas.push(id)
      await idbSet('meta', 'migrando', hechas)
    }
    const tareas = vivosDe(VIEJO, 'tasks')
    const areas = vivosDe(VIEJO, 'areas')
    const fotos = tareas.flatMap(t => [...(t.photos || []), ...(t.log || []).flatMap(l => l.photos || [])])
    for (const f of fotos) {
      await una('foto:' + f.name, async () => {
        let b = await idbGet('subidas', f.name)
        if (!b && vieja) {
          try { b = await (await vieja.getFileHandle(f.name)).getFile() } catch (e) { if (e.name !== 'NotFoundError') throw e }
        }
        if (b) await escribeBlob(await dirDe(['adjuntos'], true), f.name, b)
        else sinFoto++
      })
    }
    for (const a of areas) {
      await una(a.id, () => escribeLista(nombreLibre(a.name), () => listaVieja(VIEJO, a), 'nueva'))
    }
    const sueltas = tareas.filter(t => !areas.some(a => a.id === t.areaId))
    if (sueltas.length) {
      await una('entrada', () => escribeLista(rutaEntrada(), x => sueltas.reduce((y, t) =>
        insertaTarea(y, null, tareaVieja(t), t.status === 'done'), x || '# Entrada\n'), 'si falta'))
    }
    await idbSet('meta', 'migrado', ahora())
  })
  if (!ok) return
  VIEJO = null
  if (sinFoto) status(`Tareas pasadas a tus listas, pero ${sinFoto} foto(s) no estaban en la carpeta antigua.`, true)
  else status('Tus tareas ya están en las listas.')
  veRaiz('listas')
}

async function descartaViejo () {
  if (!confirm('¿No pasar las tareas antiguas desde este dispositivo? Elige esto si ya las pasaste desde otro. El global.json de Google Drive no se borra.')) return
  await idbSet('meta', 'migrado', ahora())
  VIEJO = null
  dibuja()
}
