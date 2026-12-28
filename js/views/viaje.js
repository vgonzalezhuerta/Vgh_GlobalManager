'use strict'

// Cada viaje de Bitácoras puede tener su lista. Lo único que las une es un enlace normal en la
// nota, con la carpeta del viaje: `[Ver el viaje en Bitácoras](https://…/#viaje=carpeta)`.

const RE_VIAJE = /\[[^\]\n]*\]\((https:\/\/[^)\s#]+#viaje=([^)\s&]+))\)/
const urlViaje = carpeta => APPS.find(a => a.nombre === 'Bitácoras').url + '#viaje=' +
  encodeURIComponent(carpeta).replace(/[()]/g, c => '%' + c.charCodeAt(0).toString(16))

function viajeDe (texto) {
  const m = RE_VIAJE.exec(texto)
  try { return m && { url: m[1], carpeta: decodeURIComponent(m[2]) } } catch (e) { return null }
}

// Bitácoras abre la app con `#viaje=carpeta&t=título`. Tras la almohadilla, para que no llegue al servidor.
let viajeP = null

function atiendeViaje () {
  const m = /^#viaje=([^&]+)(?:&t=(.*))?$/.exec(location.hash)
  if (!m) return false
  try { viajeP = { carpeta: decodeURIComponent(m[1]), titulo: decodeURIComponent(m[2] || '') } } catch (e) {
    status('El enlace del viaje no se entiende.', true)
  }
  history.replaceState(history.state, '', location.pathname)
  return true
}

// Sin permiso todavía sobre la carpeta espera: la banda de Hoy lo pide y luego sigue.
function muestraViaje () {
  if (!viajeP) return
  const v = viajeP
  const a = LISTAS.archivos.find(x => (viajeDe(x.texto) || {}).carpeta === v.carpeta)
  if (!a && (dormida || !hayCarpeta())) return
  viajeP = null
  PILA = [{ nombre: 'listas', arg: null }]
  if (a) ve('lista', a.ruta)
  else ve('listaViaje', v)
}

registra('listaViaje', v => {
  const nombre = limpiaNombre(v.titulo) || limpiaNombre(v.carpeta) || 'Viaje'
  cabecera('Lista del viaje', v.titulo || v.carpeta)
  const igual = LISTAS.archivos.find(a => sinTildes(nombreLista(a.ruta)) === sinTildes(nombre))
  pinta(`<p class="pista" style="margin-top:0">Este viaje todavía no tiene lista de tareas.</p>
    <label class="campo"><span>Lista</span><select id="v-lista">
      ${igual ? '' : `<option value="">Nueva: ${esc(nombre)}</option>`}
      ${LISTAS.archivos.map(a => `<option value="${esc(a.ruta)}" ${a === igual ? 'selected' : ''}>${esc(a.ruta.replace(/\.md$/i, ''))}</option>`).join('')}
    </select></label>
    <div class="botones"><button class="boton principal" id="v-ok">Usar esta lista</button>
      <button class="boton" id="v-no">Cancelar</button></div>
    <p class="pista">Se le añade un enlace al viaje. Lo demás de la lista no cambia.</p>`)
  $('#v-no').onclick = atras
  $('#v-ok').onclick = async () => {
    const suya = $('#v-lista').value
    const ruta = suya || nombre + '.md'
    const enlace = `[Ver el viaje en Bitácoras](${urlViaje(v.carpeta)})`
    $('#v-ok').disabled = true
    const ok = await guarda(() => escribeLista(ruta, y => {
      if (viajeDe(y)) throw new ListaCambiada('Esa lista ya es de otro viaje.')
      return meteEnlace(suya ? y : `# ${nombre}\n`, enlace)
    }, suya ? false : 'nueva'))
    if (!ok) { const b = $('#v-ok'); if (b) b.disabled = false; return }
    PILA.pop()
    ve('lista', ruta)
  }
}, true)
