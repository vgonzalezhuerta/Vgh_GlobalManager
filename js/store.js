'use strict'

// IndexedDB. Aquí no viven las tareas —viven en los .md de la carpeta de listas— sino la
// copia de la última lectura, el handle de la carpeta y lo que espera para escribirse.
let _db
function db () {
  if (_db) return _db
  _db = new Promise((ok, err) => {
    const r = indexedDB.open('globalmanager', 1)
    r.onupgradeneeded = () => {
      const d = r.result
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta')
      // De cuando la app guardaba fotos. `subidas` puede tener alguna sin volcar, y
      // migra.js la rescata.
      if (!d.objectStoreNames.contains('thumbs')) d.createObjectStore('thumbs')
      if (!d.objectStoreNames.contains('subidas')) d.createObjectStore('subidas')
    }
    r.onsuccess = () => ok(r.result)
    r.onerror = () => err(r.error)
  })
  return _db
}

async function idbGet (store, k) {
  const d = await db()
  return new Promise((ok, err) => {
    const r = d.transaction(store).objectStore(store).get(k)
    r.onsuccess = () => ok(r.result)
    r.onerror = () => err(r.error)
  })
}

async function idbSet (store, k, v) {
  const d = await db()
  return new Promise((ok, err) => {
    const t = d.transaction(store, 'readwrite')
    t.objectStore(store).put(v, k)
    t.oncomplete = () => ok()
    t.onerror = () => err(t.error)
  })
}

async function idbDel (store, k) {
  const d = await db()
  return new Promise((ok, err) => {
    const t = d.transaction(store, 'readwrite')
    t.objectStore(store).delete(k)
    t.oncomplete = () => ok()
    t.onerror = () => err(t.error)
  })
}
