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
| Historial | puntos `- ✅ AAAA-MM-DD nota` debajo de la tarea, el último arriba |

- Lo que no se reconoce se queda en el texto de la tarea y se conserva al guardar.
- La cabecera YAML y los bloques de código no se miran.
- Una tarea que se repite no se marca: al completarla se apunta en su historial y se mueve `📅`.
- Lo apuntado deprisa va a `Entrada.md`, en la raíz de la carpeta.
- `papelera/`, `archived/` y `adjuntos/` son de MindMap y no se leen.

## Lo que se guarda en el dispositivo

En IndexedDB (`globalmanager`, almacén `meta`), nada que no se pueda rehacer salvo `pendEntrada`:

| Clave | Qué es |
|---|---|
| `notasRoot` | el handle de la carpeta |
| `listas` | copia de la última lectura, para verla sin permiso |
| `pendEntrada` | apuntes que esperan a poder escribirse en `Entrada.md` |
| `avisos` | resumen para las notificaciones del service worker |
| `modelo`, `root`, `migrando`, `migrado` | la versión anterior (`global.json`) y su paso a listas |
