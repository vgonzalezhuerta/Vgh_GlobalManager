# GlobalManager

Tus listas de tareas de **MindMap**, a mano: verlas, editarlas, crear otras y saber qué toca hoy.
Y los enlaces a tus otras apps. Sin backend y sin build: HTML, CSS y JavaScript servidos tal cual.

**La única fuente de verdad es la carpeta de listas de MindMap.** Cada lista es un archivo `.md`
en ella. La app no guarda tareas por su cuenta: lo que cambies aquí lo ves allí, y al revés.

---

## Puesta en marcha

No hay que crear ningún proyecto en Google Cloud, ni pedir claves, ni dar permisos de API.
La app usa las apps de Google que ya tienes instaladas.

### 1. Publicar la app en GitHub Pages

Hace falta **https**: sin él, Chrome no deja instalar la app ni registrar el service worker.

1. En el repositorio: **Settings → Pages**.
2. *Source*: **Deploy from a branch**. *Branch*: `main`, carpeta `/ (root)`. **Save**.
3. A los dos minutos la app está en `https://<tu-usuario>.github.io/vgh_globalmanager/`.

### 2. Instalarla en el móvil

**Ajustes → Aplicación → Instalar en este dispositivo.** La app trae su propio botón porque
Chrome cambia de sitio esa opción según la versión, y cuando no cumple algún requisito no
lo dice: simplemente no aparece.

Si el botón no está, justo debajo hay un **diagnóstico** que marca cuál de los cinco
requisitos falla. Los motivos habituales:

| Lo que ves | Qué pasa |
|---|---|
| *Origen seguro* en rojo | Estás en `http://` o en `file://`. Solo se instala desde `https://`, y GitHub Pages ya lo da |
| *Service worker activo* en rojo | La página no cargó del todo, o Pages devolvió un 404 |
| *Chrome ofrece instalar* en rojo con todo lo demás en verde | Suele bastar con volver a entrar en la página. **En pestaña de incógnito Chrome nunca instala**, y si ya la tenías instalada tampoco lo ofrece |

También puedes seguir usando el menú **⋮** de Chrome → *Instalar aplicación* / *Añadir a
pantalla de inicio*.

### 2b. Buscar actualizaciones

La versión instalada se ve arriba a la derecha, en todas las pantallas. Al tocarla busca una
nueva; cuando la hay se convierte en un botón **Actualizar**. Lo mismo está en
**Ajustes → Aplicación → Buscar actualizaciones.** Si hay una versión nueva se descarga y
queda esperando; el botón **Actualizar ahora** la aplica y recarga. La app también mira
al abrirse y al volver a ella, y avisa en la pantalla de inicio cuando encuentra algo.

La versión nueva **no entra sola** nunca, tampoco al cerrar la app: solo al pulsar el botón. Tus
listas sí se releen solas.

Si la app se queda atascada en una versión vieja, en la misma sección hay **Forzar recarga
completa**: borra la copia guardada y el service worker y la descarga otra vez. **Tus listas
no se tocan.**

> Esto es el talón de Aquiles de cualquier PWA: si una versión sale con el service worker
> mal configurado, la app instalada puede quedarse anclada a ella sin forma de salir desde
> dentro. Por eso se comprueba si hay versión nueva en cada arranque, y existe **Forzar
> recarga completa**.
> Desde una versión anterior a la v4, la salida es cerrar y abrir dos veces, o borrar los
> datos del sitio en los ajustes de Chrome.

### 3. Elegir la carpeta de listas

En **Hoy**, pulsa **Elegir carpeta de listas** y selecciona la misma que usas en MindMap.

> De vez en cuando el navegador vuelve a pedir permiso sobre la carpeta —normal después de
> cerrarlo y abrirlo—. Sale el aviso con tu primer toque; si lo rechazas, queda un botón en Hoy para reconectarla. Mientras, ves la
> última lectura, y lo que apuntes espera y se escribe al reconectar.

**Si vienes de una versión anterior**, sale además **Pasarlas a mis listas**: crea una lista por
cada área, con sus proyectos como apartados, sin tocar las que ya tengas. El `global.json` de
Google Drive se queda como estaba. Hazlo en un solo dispositivo si la carpeta es la misma.

### 4. Copias y otros dispositivos

La app no sube las listas a ningún sitio. Para tenerlas en el PC y en el móvil, o una copia de
seguridad, otro programa tiene que sincronizar o copiar esa carpeta, por ejemplo Syncthing.

Si cambias la misma lista en dos dispositivos antes de que se sincronicen, Syncthing guarda una de las
versiones aparte. **Hoy** lo avisa: **Juntar las dos** añade a tu lista lo que le falte, y la copia pasa a
`.papelera/`. Algo que borraste en uno de los dos puede volver a salir.

---

## Usar

- **Hoy** — caja para apuntar deprisa (va a `Entrada.md`), tus otras apps, lo vencido, lo de hoy, los
  próximos 14 días y cuánto queda en cada lista.
- **Listas** — todas las de la carpeta, con tres niveles: lista, sección y tarea. Se crean, cambian y
  borran las tres: ✏️ junto al nombre de la lista o de la sección, y tocando la tarea. Las secciones se
  pliegan tocando su nombre. Si una lista usa guiones normales, un botón les pone casilla.
- **Mover tareas** — arrástralas del asa ⠿ a otro sitio u otra sección. Suéltala en la franja de abajo
  para llevarla a otra lista.
- **Buscar** — en tareas, detalles e historial de todas las listas.
- **Viajes** — en Bitácoras, **✓ Tareas** abre aquí la lista de ese viaje, o la crea la primera vez. Desde la
  lista, **Ver el viaje** vuelve a él.
- **Revisar con IA** — en Listas. Prepara un texto con todo lo pendiente para pegarlo en Claude u otra IA. No
  lleva los detalles y quita correos, teléfonos, enlaces y similares; los nombres de personas hay que
  escribirlos en la casilla. La app no envía nada: lo copias tú, después de repasarlo.

Al renombrar una lista se corrigen los enlaces `[[…]]` de las demás listas de la carpeta; si la enlazas
desde notas de fuera, renómbrala en MindMap. Una lista borrada pasa a la subcarpeta `.papelera/`, que
MindMap no enseña.

**Dentro de una tarea** se pueden añadir subtareas y encadenar otras que ya existen: la encadenada sigue en
su lista y aquí se ve si está hecha. La descripción tiene botones de Markdown y una vista de cómo queda.
Con **[[ ]] MindMap** se enlaza cualquier nota o sección; para que salgan todas, y no solo tus listas, elige
la carpeta entera de MindMap (solo se lee).

Las fechas, repeticiones y prioridades se escriben en la propia línea, y el historial debajo:

```markdown
- [ ] Purgar los radiadores 🔼 📅 2027-03-03 🔁 cada 6 meses desde que se hace
  - ✅ 2026-09-03 Cambiada la junta
```

El formato completo está en [`FORMATO-datos.md`](FORMATO-datos.md). Los enlaces a las otras apps se
cambian en `APPS`, dentro de `js/config.js`.

---

## Accesos directos y compartir (lo más parecido a un widget)

**Los widgets de pantalla de inicio de Android no son posibles en una PWA.** Un widget es un
`AppWidgetProvider` dentro de un APK: código nativo que el sistema ejecuta y dibuja. No hay
API de navegador para registrar uno. Lo que sí hay, y cubre casi lo mismo:

**Accesos directos.** Mantén pulsado el icono de GlobalManager en la pantalla de inicio y
sale un menú con *Apuntar tarea*, *Entrada*, *Hoy* y *Buscar*. Cada uno se puede arrastrar
fuera y queda como un icono suelto en la pantalla. *Apuntar tarea* abre la app con el cursor
ya en la caja de captura.

> **Si no aparecen:** Android graba los accesos directos dentro del WebAPK —el paquete que
> Chrome genera— **al instalar la app, no al actualizarla**. Si la instalaste antes de que
> existieran, el paquete instalado sigue sin ellos. Chrome acaba regenerándolo solo, pero
> tarda un día o más; **desinstalar y volver a instalar** lo arregla al momento. Las listas no
> se pierden: están en su carpeta, no en la app.
>
> El diagnóstico de Ajustes tiene dos líneas para comprobarlo: *Abierta como app instalada*
> (si dice «pestaña del navegador», lo que tienes es un acceso directo antiguo de tipo
> marcador, que nunca trae menú) y *Accesos directos declarados*.

**Compartir hacia la app.** Desde Chrome, una tienda, WhatsApp o donde sea: *Compartir →
GlobalManager*, y lo compartido entra como tarea en la Entrada con su enlace guardado. Para
apuntar un regalo con su página es más rápido que cualquier widget.

---

## Recordatorios: cómo funcionan aquí

Una app nativa como la del gimnasio escribe en tu calendario porque Android le da un
permiso de sistema (`CalendarContract`). **A una página web no se le da ese permiso**, y no
hay API de navegador equivalente. Así que la app hace lo que sí puede, que para el uso
diario cunde igual:

- **Añadir a Google Calendar** en la ficha de la tarea. Abre Google Calendar con el evento
  ya montado —título, fecha, hora, detalles y, si toca, la
  repetición— y tú lo guardas de un toque. En Android lo recoge la app de Calendar; en
  Windows, la web.
- **Exportar a `.ics`** desde Ajustes, para meter muchos eventos de golpe en vez de ir uno
  a uno.

A cambio, hay dos cosas que la app **no puede** hacer, y que por eso avisa en vez de
callarse:

- Si cambias la fecha de una tarea, el evento del calendario se queda con la vieja. La
  ficha lo recuerda: añades el nuevo y borras el viejo en Calendar.
- Si borras una tarea, su evento sigue en tu calendario.

Una vez guardado, el aviso lo da Google Calendar: suena con el móvil en el bolsillo y la
app cerrada, y aparece también en el PC.

---

## Notificaciones propias: lo que se puede y lo que no

- **Aviso al abrir la app**: agrupa lo vencido y lo de hoy en una sola notificación.
- **`periodicsync`**: solo en la app instalada, y el navegador la dispara cuando le parece
  — como mucho cada pocas horas. Es una cortesía, no un despertador.
- **Lo que no existe**: programar una notificación para una hora concreta con la app
  cerrada. La API que lo permitía nunca llegó a producción, y el push de verdad necesita un
  servidor, que este proyecto no tiene. Para eso está el evento de Calendar.

---

## Periodicidad

Dos formas, y la diferencia importa:

- **Desde la fecha** — cada 6 meses el día 1, pase lo que pase. Se escribe como `RRULE`
  y Google Calendar la repite solo.
- **Desde que se hace** — cada 6 meses contados desde la última vez que la marcaste.
  Es la que quieres en mantenimiento. No se puede expresar como `RRULE` porque depende
  de cuándo la hagas, así que va como evento único y la app lo recoloca cada vez que
  completas la tarea.

Completar una tarea periódica no la marca: anota lo que hiciste debajo de ella, mueve la
fecha y la deja abierta otra vez.

---

## Desarrollo

No hay nada que instalar ni que compilar. Para probar en el PC:

```sh
python3 -m http.server 8099
# http://127.0.0.1:8099/
```

`localhost` cuenta como origen seguro, así que el service worker y la instalación
funcionan igual que en producción.

**Al tocar cualquier archivo, sube `VERSION` en `sw.js`.** Si no, la app instalada sigue
sirviendo la versión cacheada y el cambio no llega al móvil.

El detalle de la arquitectura está en [`CLAUDE.md`](CLAUDE.md) y el formato de las listas en
[`FORMATO-datos.md`](FORMATO-datos.md).
