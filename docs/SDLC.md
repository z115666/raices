# Raíces — Ciclo de vida (SDLC)

Proyecto: PWA *local-first* para planificar, registrar y medir la investigación genealógica de una persona
hasta N generaciones, con trazabilidad de fuentes. Objetivo final: publicar la **metodología + herramienta**
como proyecto open source en GitHub (sin datos personales).

Modelo de ciclo: **iterativo-incremental** (mini-cascada por iteración: Requisitos → Diseño → Implementación → Pruebas → Despliegue → Revisión).

---

## 1. Planificación

| Iteración | Objetivo | Estado |
|---|---|---|
| I0 | Privacidad, arquitectura, PWA base, tracking de progreso por generación | ✅ Hecha |
| I1 | Metodología de investigación (protocolo por fuente, estándares de prueba GPS) | ⏳ Próxima |
| I2 | Hermanos/colaterales, múltiples matrimonios, lugares normalizados | Pendiente |
| I3 | Asistente IA **local** (Ollama) para transcribir/leer actas y sugerir búsquedas | Pendiente |
| I4 | Importación GEDCOM, informes PDF, línea temporal y mapa | Pendiente |
| I5 | Empaquetado open source: docs, plantillas, CI, tests automáticos, licencia | Pendiente |

## 2. Requisitos

### Funcionales (FR)
- **FR1** Registrar antepasados directos con numeración **Sosa-Stradonitz/Ahnentafel** (1 = raíz, padre = 2n, madre = 2n+1).
- **FR2** Datos por persona: nombre, dos apellidos, nacimiento/bautismo, matrimonio, defunción, oficio, notas, **nivel de certeza** (hipótesis / probable / confirmado).
- **FR3** Fuentes por persona: tipo, archivo/repositorio, signatura/folio, URL, calidad (original / derivada / índice).
- **FR4** Tareas de investigación por persona (pendiente / en curso / hecha / sin resultado) con resultado.
- **FR5** Panel de progreso: % por generación, % confirmado, sugerencias de siguiente paso.
- **FR6** Vista de árbol (pedigrí) navegable hacia arriba.
- **FR7** Exportar copia cifrada, importar, exportar **GEDCOM 5.5.1**.
- **FR8** Catálogo de repositorios genealógicos (España e Iberoamérica primero).

### No funcionales (NFR)
- **NFR1 Privacidad**: los datos nunca salen del dispositivo. Sin backend, sin analítica, sin CDNs. CSP `connect-src 'self'`.
- **NFR2 Seguridad**: cifrado opcional en reposo AES-256-GCM, clave derivada con PBKDF2-SHA256 (600 000 iteraciones).
- **NFR3 Offline**: funciona sin conexión (Service Worker), instalable.
- **NFR4 Cero dependencias**: HTML/CSS/JS nativo, sin build. Auditable.
- **NFR5 UX**: responsive, modo claro/oscuro, accesible (teclado, contraste, ARIA básico).

## 3. Diseño

```
app/
 ├─ index.html          Shell + CSP
 ├─ styles.css          Diseño (variables, dark/light)
 ├─ js/app.js           UI, router por hash, vistas
 ├─ js/sosa.js          Lógica Ahnentafel (generación, parentesco)
 ├─ js/vault.js         Cifrado WebCrypto
 ├─ js/db.js            IndexedDB (clave-valor)
 ├─ js/gedcom.js        Exportación GEDCOM
 ├─ sw.js               Service Worker (cache-first)
 └─ manifest.webmanifest
```

Modelo de datos (un único documento, cifrado como un blob):

```json
{
  "schema": 1,
  "persons": { "1": {...}, "2": {...} },   // clave = número Sosa
  "sources": [{ "id", "sosa", "type", "title", "repository", "reference", "url", "quality", "notes" }],
  "tasks":   [{ "id", "sosa", "title", "repository", "status", "result" }],
  "settings": { "goalGen": 6 }
}
```

## 4. Implementación
Ver `app/`. Convenciones: módulos ES, sin estado global salvo `state`, todo texto de usuario escapado (anti-XSS).

## 5. Pruebas (plan)
| ID | Caso | Resultado esperado |
|---|---|---|
| T1 | Primer arranque con frase de paso | Se crea bóveda cifrada; recargar pide desbloqueo |
| T2 | Frase incorrecta | Error, sin acceso a datos |
| T3 | Alta de padre desde la raíz | Se crea Sosa 2, % gen. 1 = 50% |
| T4 | Offline | Recargar sin red sigue funcionando |
| T5 | Exportar/importar copia cifrada | Datos idénticos tras restaurar |
| T6 | GEDCOM | Abre en Gramps sin errores |
| T7 | Red | DevTools > Network: cero peticiones externas |

## 6. Despliegue
Local: `powershell -ExecutionPolicy Bypass -File serve.ps1` → http://localhost:8080 → "Instalar app".
Público (I5): GitHub Pages sirviendo solo el código; los datos siguen en el navegador de cada usuario.

## 7. Mantenimiento / Revisión
Al cierre de cada iteración: retro breve en `docs/CHANGELOG.md`, actualizar esta tabla.
