# Formato de las listas

La fuente de verdad es la carpeta de listas de **MindMap**. Cada lista es un archivo `.md`
normal: se lee y se edita igual en MindMap, en Obsidian o en un editor de texto. Si se cambia el
formato, hay que actualizar este documento en el mismo commit.

```markdown
# Casa

- [ ] Llamar al fontanero

## Caldera

- [ ] Purgar los radiadores 🔼 📅 2027-03-03 ⏰ 18:30 🔁 cada 6 meses desde que se hace
  - Presión: 1,5 bar
  - ✅ 2026-09-03 Purgado, y cambiada la junta
- [x] Comprar un manómetro
```

| Qué | Cómo se escribe |
|---|---|
| Lista | un archivo; `# Título` al principio |
| Apartado | un encabezado (`##`, `###`…) |
| Tarea | `- [ ]`; hecha, `- [x]`. Con más sangría, subtarea |
| Prioridad | `🔼` alta, `⏫` urgente |
| Fecha | `📅 AAAA-MM-DD` |
| Hora | `⏰ HH:MM`. Sin ella, la hora por defecto de Ajustes |
| Repetición | `🔁 cada [N] día(s), semana(s), mes(es) o año(s)`, y opcional `desde que se hace` |
| Detalles | lo que hay debajo con más sangría: texto, enlaces, imágenes, puntos |
| Tarea encadenada | punto `- 🔗 [[Lista#Apartado\|tarea]]` debajo de la tarea, antes de las subtareas |
| Historial | puntos `- ✅ AAAA-MM-DD nota` debajo de la tarea, el último arriba |

- Lo que no se reconoce se queda en el texto de la tarea y se conserva al guardar.
- La cabecera YAML y los bloques de código no se miran.
- Una tarea que se repite no se marca: al completarla se apunta en su historial y se mueve `📅`.
- Una tarea encadenada sigue en su lista: el enlace solo la señala, y su estado se lee de ella. Se la busca por lista,
  apartado y texto; al cambiarla o moverla desde la app se corrigen los enlaces que la señalan. Si se cambia desde MindMap y
  no queda otra igual, la ficha avisa de que ya no está.
- Un encabezado con sangría debajo de una tarea es parte de sus detalles, no un apartado.
- La lista de un viaje de Bitácoras lleva `[Ver el viaje en Bitácoras](https://…/#viaje=carpeta)` debajo de su título. Si se borra
  esa línea, la lista deja de ser del viaje.
- Lo apuntado deprisa va a `Entrada.md`, en la raíz de la carpeta.
- Las listas borradas van a `.papelera/`, con punto para que MindMap no la enseñe. Hasta la v13 era `papelera/`: al abrir la
  app se pasa sola a la nueva.
- Las copias `Lista.sync-conflict-….md` de Syncthing no son listas. Al juntarlas desde Hoy se añade lo que falte; una tarea hecha en
  uno de los dos sitios queda hecha, y si un dato es distinto vale el de la lista. La copia pasa a `.papelera/`.
- No se leen `papelera/`, `archived/`, `adjuntos/` ni lo que empieza por punto.

## Lo que se guarda en el dispositivo

En IndexedDB (`globalmanager`, almacén `meta`), nada que no se pueda rehacer salvo `pendEntrada`:

| Clave | Qué es |
|---|---|
| `notasRoot` | el handle de la carpeta |
| `listas` | copia de la última lectura, para verla sin permiso |
| `pendEntrada` | apuntes que esperan a poder escribirse en `Entrada.md` |
| `mapaRoot`, `mapa` | la carpeta entera de MindMap, si se elige, y los nombres de sus notas, para enlazarlas |
| `avisos` | resumen para las notificaciones del service worker |
| `modelo`, `root`, `migrando`, `migrado` | la versión anterior (`global.json`) y su paso a listas |
