'use strict'

// Markdown → HTML, con las mismas reglas que MindMap para que se vea igual que allí. Todo el
// texto pasa por esc(): el HTML que haya escrito en una nota no se interpreta.
const vistaMd = texto => bloquesMd(texto.replace(/\u0000|\r/g, '').split('\n').map(l => l.replace(/^[ \t]+/, x => x.replace(/\t/g, '    '))), false)

const V_LISTA = /^( *)([-*+]|\d{1,9}[.)])(?: +(.*)|$)/
const V_RAYA = /^ {0,3}([-*_])(?: *\1){2,} *$/
const V_CERCA = /^ *(`{3,}|~{3,})/
const V_SEP = /^ *\|? *:?-+:? *(?:\| *:?-+:? *)*\|? *$/
const esTablaMd = (L, i) => L[i].includes('|') && i + 1 < L.length && L[i + 1].includes('|') && V_SEP.test(L[i + 1])
const empiezaMd = (L, i) => !L[i].trim() || V_RAYA.test(L[i]) || RE_TITULO.test(L[i]) || V_CERCA.test(L[i]) ||
  V_LISTA.test(L[i]) || /^ {0,3}>/.test(L[i]) || esTablaMd(L, i)

function bloquesMd (L, apretado) {
  let o = ''
  let i = 0
  let m
  while (i < L.length) {
    const l = L[i]
    if (!l.trim()) { i++; continue }
    if ((m = V_CERCA.exec(l))) {
      const s = sangria(l)
      const b = []
      i++
      while (i < L.length && !(L[i].trim().startsWith(m[1]) && !L[i].trim().replace(/^(`+|~+)/, ''))) {
        b.push(L[i].slice(Math.min(s, sangria(L[i]))))
        i++
      }
      i++
      o += `<pre><code>${esc(b.join('\n'))}</code></pre>`
    } else if (V_RAYA.test(l)) {
      o += '<hr>'
      i++
    } else if ((m = RE_TITULO.exec(l))) {
      o += `<h${m[1].length}>${lineaMd(m[2])}</h${m[1].length}>`
      i++
    } else if (/^ {0,3}>/.test(l)) {
      const b = []
      while (i < L.length && L[i].trim() && (/^ {0,3}>/.test(L[i]) || !empiezaMd(L, i))) b.push(L[i++].replace(/^ {0,3}> ?/, ''))
      o += `<blockquote>${bloquesMd(b, false)}</blockquote>`
    } else if (esTablaMd(L, i)) {
      const fila = (x, t) => '<tr>' + x.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/)
        .map(c => `<${t}>${lineaMd(c.trim())}</${t}>`).join('') + '</tr>'
      o += '<div class="tabla"><table>' + fila(l, 'th')
      i += 2
      while (i < L.length && L[i].trim() && L[i].includes('|')) o += fila(L[i++], 'td')
      o += '</table></div>'
    } else if ((m = V_LISTA.exec(l))) {
      const num = /\d/.test(m[2])
      const b0 = m[1].length
      o += num ? `<ol start="${parseInt(m[2], 10)}">` : '<ul>'
      while (i < L.length && (m = V_LISTA.exec(L[i])) && !V_RAYA.test(L[i]) && /\d/.test(m[2]) === num && m[1].length <= b0 + 1) {
        const s0 = m[1].length
        const ancho = m[2].length + 1 + s0
        let cab = m[3] || ''
        const caja = /^\[([ xX])\] +/.exec(cab)
        if (caja) cab = cab.slice(caja[0].length)
        const b = []
        i++
        while (i < L.length) {
          if (!L[i].trim()) {
            let j = i
            while (j < L.length && !L[j].trim()) j++
            if (j < L.length && sangria(L[j]) > s0 + 1) { b.push(''); i++; continue }
            break
          }
          if (sangria(L[i]) > s0 + 1) b.push(L[i].slice(Math.min(ancho, sangria(L[i]))))
          else if (empiezaMd(L, i)) break
          else b.push(L[i])
          i++
        }
        o += `<li${caja ? ' class="tarea"' : ''}>${caja ? `<input type="checkbox" disabled ${caja[1] === ' ' ? '' : 'checked'}> ` : ''}${
          bloquesMd([cab, ...b], true)}</li>`
        let j = i
        while (j < L.length && !L[j].trim()) j++
        if (j < L.length && V_LISTA.test(L[j])) i = j
      }
      o += num ? '</ol>' : '</ul>'
    } else {
      const p = [l]
      i++
      while (i < L.length && !empiezaMd(L, i)) p.push(L[i++])
      const h = lineaMd(p.map(x => x.trim()).join('\n')).replace(/\n/g, '<br>')
      o += apretado ? h + ' ' : `<p>${h}</p>`
    }
  }
  return o
}

const ES_IMAGEN = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i

// Lo ya convertido se aparta en `caja` y deja una marca \0n\0, para que las reglas
// siguientes no lo toquen.
function lineaMd (s) {
  const caja = []
  const ap = h => '\u0000' + (caja.push(h) - 1) + '\u0000'
  const web = u => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">`
  const cad = leeCadena('- ' + s)
  if (cad) {
    return `<a href="#" class="cadena" data-dest="${esc(cad.destino)}" data-ancla="${esc(cad.sec)}" data-cadena="${esc(cad.titulo)}">${esc(cad.titulo)}</a>`
  }
  s = s.replace(/(`+)(?!`)([^\n]*?[^`])\1(?!`)/g, (_, a, c) => ap(`<code>${esc(c.trim() || c)}</code>`))
  s = s.replace(/(!?)\[\[([^[\]|#\n]*)(#[^[\]|\n]*)?(\|[^[\]\n]*)?\]\]/g, (todo, ex, d, a = '', al = '') => {
    d = d.trim()
    a = a.slice(1).trim()
    al = al.slice(1)
    if (!d && !a) return todo
    if (ES_IMAGEN.test(d)) return ap(`<img data-img="${esc(d)}" alt="${esc(/^\d+(x\d+)?$/.test(al) ? '' : al)}">`)
    return ap(`<a href="#" data-dest="${esc(d)}" data-ancla="${esc(a)}">`) + (al || (d ? d + (a ? ' › ' + a : '') : a)) + ap('</a>')
  })
  s = s.replace(/(!?)\[([^[\]\n]*)\]\((<[^<>\n]+>|[^()\s<>]+(?:\([^()\s]*\)[^()\s]*)*)(?:[ \t]+"[^"\n]*")?\)/g, (todo, ex, tx, d) => {
    d = d.replace(/^<|>$/g, '')
    if (/^(https?|mailto|tel|sms|geo):/i.test(d)) return ap(web(d)) + (tx || d) + ap('</a>')
    if (/^[a-z][a-z0-9+.-]*:/i.test(d) || !/\.md(#|$)/i.test(d)) return todo
    let r = d
    try { r = decodeURIComponent(d) } catch (e) {}
    const i = r.indexOf('#')
    return ap(`<a href="#" data-dest="${esc((i < 0 ? r : r.slice(0, i)).replace(/^(\.\.?\/)+/, '').replace(/\.md$/i, ''))}" data-ancla="${esc(i < 0 ? '' : r.slice(i + 1))}">`) + (tx || r) + ap('</a>')
  })
  s = s.replace(/\\([\\`*_{}[\]()#+\-.!|~=<>])/g, (_, c) => ap(esc(c)))
  s = s.replace(/\bhttps?:\/\/[^\s<>\u0000]+[^\s<>\u0000.,;:!?)"'*]/g, u => ap(web(u) + esc(u) + '</a>'))
  s = esc(s).replace(/\*\*(?=\S)(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\p{L}\p{N}_])__(?=\S)(.+?)__(?![\p{L}\p{N}_])/gu, '$1<strong>$2</strong>')
    .replace(/\*(?=[^\s*])([^*\n]+?)\*/g, '<em>$1</em>')
    .replace(/(^|[^\p{L}\p{N}_])_(?=[^\s_])([^_\n]+?)_(?![\p{L}\p{N}_])/gu, '$1<em>$2</em>')
    .replace(/~~(?=\S)(.+?)~~/g, '<del>$1</del>').replace(/==(?=\S)(.+?)==/g, '<mark>$1</mark>')
  const vuelve = x => x.replace(/\u0000(\d+)\u0000/g, (_, k) => vuelve(caja[k]))
  return vuelve(s)
}
