'use strict'

// Texto con lo pendiente para que lo revise una IA. La app no lo envía: lo copia o lo comparte
// el usuario, después de verlo entero y poder corregirlo.

const LETRAS = { a: 'aáàäâ', e: 'eéèëê', i: 'iíìïî', o: 'oóòöô', u: 'uúùüû', n: 'nñ', c: 'cç' }
const palabrasOcultas = () => localStorage.getItem('gm_ocultar') || ''

// Un nombre de persona no se distingue de otra palabra: esos los dice el usuario en `palabras`.
function sinPersonales (s, palabras) {
  s = s.normalize('NFC')
    .replace(/(?:https?:\/\/|www\.)\S+/gi, '[enlace]')
    .replace(/[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>().,;]+/g, '[correo]')
    .replace(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,}(?: ?[A-Z0-9]{1,4})?\b/g, '[cuenta]')
    .replace(/\b(?:\d{7,8}|[XYZ]\d{7})[- ]?[A-Z]\b/gi, '[documento]')
    .replace(/\b\d{4}[- ]?[BCDFGHJKLMNPRSTVWXYZ]{3}\b/g, '[matrícula]')
    .replace(/(?<![\p{L}\p{N}])(?:calle|c\/|avda\.?|avenida|plaza|paseo)\s?[^,;()\n]*?\d+/giu, '[dirección]')
    .replace(/\+?\(?\d(?:[ .\-/()]{0,2}\d){6,}/g, x => /^\d{1,4}([-/.])\d{1,2}\1\d{1,4}$/.test(x) ? x : '[número]')
  const ps = palabras.split(',').map(p => sinTildes(p.trim())).filter(Boolean).sort((a, b) => b.length - a.length)
  for (const p of ps) {
    const re = [...p].map(c => LETRAS[c] ? `[${LETRAS[c]}]` : /\s/.test(c) ? '\\s+' : c.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')).join('')
    s = s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${re}(?![\\p{L}\\p{N}])`, 'giu'), '[oculto]')
  }
  return s
}

// Los detalles y el historial se quedan fuera: es donde suele haber teléfonos, nombres y notas.
function textoRevision (palabras) {
  const limpio = s => sinPersonales(s, palabras)
  const out = []
  let n = 0
  for (const a of LISTAS.archivos) {
    const ts = a.md.tareas.filter(t => !t.hecha)
    if (!ts.length) continue
    out.push('', '## ' + limpio(nombreLista(a.ruta)))
    let sec = null
    for (const t of ts) {
      if (t.seccionLinea !== sec) { sec = t.seccionLinea; if (t.seccion) out.push('### ' + limpio(t.seccion)) }
      const nivel = ts.filter(m => m.linea < t.linea && m.fin > t.linea).length
      const datos = [t.due && 'vence ' + t.due, t.time, t.repeat && fmtPeriodo(t.repeat), ['', 'prioridad alta', 'urgente'][t.priority]].filter(Boolean)
      out.push(`${'   '.repeat(nivel)}${++n}. ${limpio(t.title)}${datos.length ? ` (${datos.join(', ')})` : ''}`)
    }
  }
  return `Revisa mis tareas pendientes. Hoy es ${hoyISO()}. Dime, en español y sin alargarte:

- qué haría primero y por qué
- cuáles están repetidas o se pueden juntar
- cuáles no se entienden o hay que partir en pasos
- a cuáles les falta fecha o la tienen mal puesta
- cuáles quitaría

Cita cada tarea por su número. Lo que va entre corchetes, como [oculto], lo he quitado yo: no preguntes por ello.
${out.join('\n')}
`
}

registra('revisar', () => {
  cabecera('Revisar con IA')
  if (!pendientes().length) { pinta('<div class="vacio"><strong>Nada pendiente</strong>No hay tareas que revisar.</div>'); return }
  pinta(`<p class="pista" style="margin-top:0">Copia este texto y pégalo en Claude o en la IA que uses. Van todas las tareas sin
      hacer, sin sus detalles, y se quitan enlaces, correos, teléfonos, cuentas, documentos, matrículas y direcciones.</p>
    <label class="campo"><span>Nombres y palabras que ocultar, separados por comas</span>
      <input id="r-ocultar" autocomplete="off" value="${esc(palabrasOcultas())}"></label>
    <p class="pista">La app no sabe qué palabras son nombres de personas: escríbelos aquí una vez y se acuerda en este dispositivo.</p>
    <label class="campo"><span>Lo que se va a copiar. Repásalo: puedes cambiarlo</span><textarea id="r-texto" class="md"></textarea></label>
    <div class="botones"><button class="boton principal" id="r-copiar">Copiar</button>
      ${navigator.share ? '<button class="boton" id="r-compartir">Compartir</button>' : ''}</div>`)
  const caja = $('#r-texto')
  const pon = () => { caja.value = textoRevision($('#r-ocultar').value) }
  pon()
  $('#r-ocultar').oninput = () => {
    localStorage.setItem('gm_ocultar', $('#r-ocultar').value)
    pon()
  }
  $('#r-copiar').onclick = async () => {
    try {
      await navigator.clipboard.writeText(caja.value)
      status('Copiado. Pégalo en la IA.')
    } catch (e) { status('No se pudo copiar: ' + e.message, true) }
  }
  const c = $('#r-compartir')
  if (c) {
    c.onclick = async () => {
      try { await navigator.share({ text: caja.value }) } catch (e) {
        if (e.name !== 'AbortError') status('No se pudo compartir: ' + e.message, true)
      }
    }
  }
}, true)
