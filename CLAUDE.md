# GlobalManager — contexto del proyecto

App instalable (PWA) para ver, editar y crear las listas de tareas del usuario, y abrir sus otras
apps. Sin backend y sin build. Los recordatorios van a su Google Calendar.

## Fuente de verdad: MindMap

Decisión del usuario, y manda sobre lo demás: **la carpeta Markdown de MindMap es la única fuente
de verdad, y cada app específica modifica esos archivos a su manera, con un formato
documentado.** GlobalManager se ocupa de las listas. Por eso:

- No hay tareas, áreas ni listas guardadas dentro de la app. Lo que haya que recordar de una
  tarea se escribe en su `.md` como texto legible (`FORMATO-datos.md`), no en IndexedDB ni en un
  archivo propio.
- Tocar solo las líneas de la tarea que cambia. Lo que no se entiende se conserva tal cual.
- Cada archivo tiene que seguir leyéndose bien en MindMap. Nada de ids ni marcas invisibles.

## Restricciones que NO se pueden romper

Condicionan casi cada decisión. Antes de proponer un cambio, comprobar que no choca con
ninguna:

1. **Se usa desde Chrome en Android**, instalada desde la pantalla de inicio. El
   escritorio es el segundo escenario, no el primero.
2. **Sin bundler, sin npm, sin frameworks.** Varios archivos servidos tal cual desde
   GitHub Pages. Se edita, se sube y funciona.
3. **Tiene que funcionar sin conexión.** La carpeta es local y en IndexedDB hay una
   copia de la última lectura. Ninguna pantalla puede exigir red.
4. **Nada de OAuth, claves de API ni proyecto de Google Cloud.** Fue una etapa anterior y
   se quitó a propósito: obligaba al usuario a montar una consola de Google para una app
   personal. Si algo parece necesitarlo, es que hay otro camino.
5. **La carpeta se lee con la File System Access API** (`showDirectoryPicker`). No
   sustituir por subida de archivos ni por almacenamiento del navegador. Las listas no se
   suben a ningún sitio ni a este repositorio, que es público.
6. **Español en toda la interfaz**, incluidos los mensajes de error.
7. **No relajar la `Content-Security-Policy`** de `index.html`: solo deja conectar con el propio
   sitio. Nada de scripts en línea (`onclick="…"`) ni recursos de otros servidores.

## Arquitectura

Los scripts se cargan en orden en `index.html` y comparten el ámbito global. **`app.js` va
antes que las vistas**, porque cada vista se registra al cargarse llamando a `registra()`.

- **`config.js`** — constantes, ajustes de `localStorage` y `APPS`, los enlaces a las otras apps.
- **`util.js`** — `esc()`, fechas, `sumaISO()`, `sinTildes()`, `enCola()`, `limpiaNombre()`, `status()`.
- **`store.js`** — IndexedDB.
- **`md.js`** — `leeMd()` y las funciones que modifican el texto de una lista. Puras: texto
  entra, texto sale. Aquí está todo el formato.
- **`junta.js`** — junta una lista con su copia en conflicto de Syncthing. Pura.
- **`carpeta.js`** — permiso, `leeTodo()`, `escribeLista()`, `guarda()`, la Entrada y las consultas.
- **`vista.js`** — Markdown → HTML con las reglas de MindMap. Pura; todo pasa por `esc()`.
- **`mapa.js`** — la carpeta entera de MindMap, opcional y solo de lectura, para enlazar sus notas y secciones.
- **`calendar.js`** — enlace de plantilla de Google Calendar y generación de `.ics`.
- **`notify.js`** — permisos, aviso agrupado al abrir y registro de `periodicsync`.
- **`migra.js`** — pasa una vez a listas las tareas del modelo antiguo (hasta la v9). No borra lo
  viejo. Se podrá quitar cuando el usuario haya migrado todos sus dispositivos.
- **`instalar.js`** — instalación, diagnóstico y ciclo de actualización.
- **`app.js`** — pila de navegación, botón atrás, arranque y errores globales.
- **`views/`** — `comun.js` (fila de tarea y caja de apuntar), `editor.js` (botones de Markdown, vista y diálogos), `home.js`, `listas.js` (índice, una
  lista, su texto, crear/renombrar/borrar listas y secciones), `arrastre.js` (mover tareas),
  `tarea.js` (ficha y completar), `buscar.js`, `ajustes.js`, `viaje.js` (la lista de un viaje de
  Bitácoras), `revisar.js` (texto para una IA).

### Leer y escribir

- Todo acceso al disco va por `enSerie()`. **No llamar a `enSerie()` ni a `guarda()` desde dentro
  de la cola**: se bloquea. Un cambio pedido por el usuario es `guarda(() => escribeLista(ruta, fn))`.
- `fn` recibe el texto **recién leído del disco**, porque MindMap puede haberlo cambiado.
  `localiza()` busca la tarea por línea y texto; si no hay una coincidencia sin dudas lanza
  `ListaCambiada`, no se escribe nada y se relee.
- Solo hay tres niveles: **lista (archivo), sección (cualquier encabezado) y tarea**. Una sección
  acaba en el siguiente encabezado, sea del nivel que sea. Plegarla es estado del dispositivo
  (`gm_plegadas`), no de la nota.
- `guarda()` devuelve los cambios; con `deshaz(cambios)` se pone «Deshacer» en el aviso. Todo lo que
  borre o mueva debe ofrecerlo. Borrar una lista la mueve a `.papelera/`, como MindMap.
- La carpeta la sincroniza Syncthing. Sus copias `*.sync-conflict-*.md` no son listas: `recorre()` las aparta en `CONFLICTOS`,
  Hoy lo avisa y `resuelveConflicto()` las junta **solo si el usuario lo pide**. No se conoce la versión común, así que
  `juntaListas()` solo suma: nunca quita nada de la lista actual.
- Durante un arrastre `repinta()` no hace nada: cambiar el DOM cortaría el gesto.
- Al mover entre listas se escribe primero el destino: si falla a medias queda repetida, no perdida.
- El navegador puede pedir otra vez el permiso, y eso **exige un gesto del usuario**: al arrancar
  solo se consulta y se pide con el primer toque (si se rechaza, queda el botón). Mientras, se ve la copia, y lo apuntado o compartido
  espera en `PEND`. `pickerBusy` impide dos selectores a la vez (Chrome falla).
- Las pantallas con formulario se registran como fijas (`registra(nombre, fn, true)`): `repinta()`
  no las toca, para no tragarse lo que se está escribiendo.

### Tareas encadenadas y enlaces

- Una encadenada es un punto `- 🔗 [[Lista#Apartado|tarea]]`: un enlace normal, sin ids. Todo lo que cambie el texto o el sitio
  de una tarea debe llamar antes a `siguenCadenas(t)` y después a lo que devuelve, dentro del mismo `guarda()`.
- En la ficha, tocar una subtarea o una cadena se guarda al momento (`cambiaBloque`); los demás campos esperan a «Guardar».
  Las pantallas con formulario ponen `sucia` en su entrada de `PILA`, y para salir de ellas se pasa por `puedeSalir()`.
- MindMap se abre con `#abre=Nota#Sección` (`urlMindMap`). **Siempre tras la almohadilla**: en `?…` el nombre de la nota
  llegaría al servidor de GitHub.

### Viajes y revisión con IA

- Un viaje de Bitácoras tiene, como mucho, una lista, y lo único que las une es un enlace normal en la nota
  (`…/#viaje=carpeta`). Decisión del usuario: que los enlaces sean lo más sencillos posible. No enlazar tarea a tarea.
- Bitácoras abre esta app con `#viaje=carpeta&t=título`; no pasarlo a `?…`, que llegaría al servidor.
- **Revisar con IA no envía nada**: prepara un texto que copia o comparte el usuario. Sin datos personales (decisión suya):
  no llevar detalles ni historial, y pasar por `sinPersonales()` todo lo que se añada.

### Las otras apps

En GitHub Pages **todas comparten origen**, y con él cachés, service workers, IndexedDB y
`localStorage`: borrar solo lo que empiece por `globalmanager-` o `gm_`.

Las carpetas propias de cada app llevan punto delante (`.papelera/`; en Casas, también `.adjuntos/` y `.copias/`) para que
MindMap no las enseñe.

### Accesos directos y compartir

Los widgets de Android no son posibles en una PWA —son código nativo dentro de un APK— así
que lo que hay son los `shortcuts` del manifiesto (`?ir=…`) y `share_target`. **Android graba
los accesos directos en el WebAPK al instalar, no al actualizar**: tocar el manifiesto no los
cambia en una app ya instalada hasta que Chrome regenera el paquete, que tarda. Si alguien
dice que no le salen, lo primero es que reinstale, no buscar el fallo en el manifiesto. Los dos entran
por `atiendeURL()`, que actúa y **limpia la URL** con `replaceState` para que recargar no
repita la acción. Al añadir una pantalla nueva que deba tener acceso directo, basta con
registrarla: `atiendeURL()` acepta cualquier nombre que esté en `PANTALLAS`.

Dos trampas que costaron encontrar y que conviene no reintroducir:

- `dibuja()` **conserva el valor y el foco** del campo que lo tuviera. Sin eso, un repintado
  disparado por algo asíncrono —el `beforeinstallprompt` de Chrome llega uno o dos segundos
  después de cargar— se tragaba lo que el usuario estuviera escribiendo en la caja de apuntar
  o en el buscador.
- El manejador de `controllerchange` **solo recarga si ya había un controlador** al arrancar.
  Sin esa condición, la primera visita se recargaba sola en cuanto el service worker tomaba
  el mando, perdiendo por el camino lo que trajera el acceso directo o el compartir.

### El botón atrás

En Android, sin entradas de historial, atrás cerraba la app desde cualquier pantalla. Se
lleva una pila propia (`PILA`) y se mantiene **una** entrada de historial mientras no
estemos en la raíz: esa entrada es la que recoge el toque. Toda pantalla nueva se registra
con `registra()` y se abre con `ve()`, nunca escribiendo en `PILA` a mano.

### Instalación

Chrome esconde «Instalar aplicación» en sitios distintos según la versión y, si falla algún
requisito, no lo dice: la opción simplemente no sale. Por eso `instalar.js` captura
`beforeinstallprompt` (con `preventDefault()`, sin él Chrome enseña su propio aviso y luego
ya no se puede lanzar a mano) y ofrece un botón propio, más un diagnóstico de los cinco
requisitos. En incógnito Chrome nunca instala: si algo no cuadra al depurar, mirar eso
primero.

### Recordatorios

**Ninguna API de navegador puede escribir en el calendario del móvil.** Las apps nativas lo
hacen con `CalendarContract` y un permiso de Android que a una página no se le da. Lo que
hay:

- `enlaceEvento(t)` abre Google Calendar con el evento montado y el usuario lo guarda.
- `ics(tareas)` genera un archivo importable, con horas **flotantes** (sin zona ni `Z`)
  para no tener que meter un bloque `VTIMEZONE` entero.

La app no puede modificar ni borrar un evento que ya está en el calendario, y la ficha lo dice.

No prometer en la interfaz que la app toca el calendario del usuario. No lo hace.

### Periodicidad

`repeat.from` distingue dos cosas que no son la misma:

- `due` — cada N unidades desde la fecha prevista. Se traduce a `RRULE`, va en el enlace
  y en el `.ics`, y Calendar la repite solo. Si la tarea está muy atrasada, `siguienteFecha()` avanza la fecha hasta pasar de
  hoy en vez de dejarla otra vez en el pasado.
- `done` — cada N unidades desde que se marca. Es la de mantenimiento. **No es expresable
  como `RRULE`**, así que va como evento único que se recrea al completar.

Completar una tarea periódica no la marca: escribe debajo una línea `- ✅ fecha nota`, mueve la
fecha y la deja abierta.

### Notificaciones

No existe forma de programar una notificación futura con la app cerrada: la API que lo
permitía nunca llegó a producción y el push de verdad necesita un servidor. Lo que hay:

- **Google Calendar** es el aviso fiable, y por eso el evento no es un extra.
- Aviso agrupado al abrir la app (`avisaPendientes()`), una vez al día.
- `periodicsync` en el service worker, que el navegador dispara cuando le parece. Lee un
  resumen ligero que la app deja en `meta.avisos`, porque ahí no hay acceso a la carpeta.

No prometer en la interfaz avisos que el navegador no puede dar.

## Al terminar cualquier cambio

**Se trabaja siempre en `main`**, por decisión del usuario: commit y push ahí, sin ramas ni
pull requests. Es lo que publica GitHub Pages, así que se prueba antes de subir.

1. **Sube `VERSION` en `sw.js`** (`globalmanager-vN` → `vN+1`). Sin eso la app instalada
   sigue sirviendo la versión cacheada y el cambio no llega. Es el error más fácil de
   cometer aquí. Ese número es el único que se escribe: la insignia de la cabecera y la de Ajustes
   se lo preguntan al service worker con `postMessage('version')`.

   El service worker **no llama a `skipWaiting()` al instalarse**: la versión nueva espera
   a que el usuario pulse «Actualizar ahora», que le manda el mensaje `'actualiza'`. Si
   entrase sola, la página seguiría corriendo el JavaScript viejo con los archivos ya
   cambiados debajo.

   **La app solo cambia de versión al pulsar «Actualizar»**, por decisión del usuario; las listas sí se
   releen solas. Como el navegador activa solo el service worker que espera en cuanto se cierra la app,
   `sw.js` apunta la versión elegida en la caché `globalmanager-elegida` y sirve siempre la caché de esa,
   también la página. No volver a red primero ni refrescar la caché por detrás. `reinstala()` en
   `instalar.js` es la salida de emergencia: borra cachés y registro sin tocar IndexedDB.
2. Si añades o quitas un archivo, mételo también en `SHELL` de `sw.js`.
3. Comprueba que el JS sigue siendo válido (`node --check`) y que no se han roto los datos
   existentes. **Prueba también sirviendo desde un subdirectorio** (`/Vgh_GlobalManager/`),
   que es como vive en GitHub Pages: todas las rutas del proyecto son relativas y en la raíz
   del servidor un fallo de ruta no se ve.
4. No dejes `console.log` de depuración; los errores se enseñan con `status(msg, true)`.

## Estilo del código

- Sin punto y coma al final de línea, comillas simples, `const`/`let`.
- Comentarios en español y solo donde explican un *por qué* que no se ve en el código (una
  limitación de la API de Google, un fallo de Chrome, una decisión de diseño). No comentar
  lo que el código ya dice.
- Los textos de interfaz se escapan con `esc()` antes de meterlos en plantillas.
- Errores: nunca fallar en silencio. `try/catch` y `status()` con un mensaje que diga qué
  hacer. La excepción es lo que no es un error para el usuario, que se calla.
