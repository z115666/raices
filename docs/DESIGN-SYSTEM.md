# Raíces — Sistema de Diseño y QA

Guía de interfaz para **Raíces** (y base para el futuro repositorio open source). Combina la disciplina visual de **Apple HIG** con la arquitectura de tokens y accesibilidad de **Google Material 3** y referencias open source como **shadcn/ui** y **Radix UI**, implementada en CSS/HTML nativo sin dependencias externas (garantizando privacidad y CSP `default-src 'self'`).

---

## 1. Principios de diseño

1. **Claridad ante todo (Apple HIG):** jerarquía tipográfica nítida, espacio en blanco generoso, bordes finos (`1px`) y cero decoración superflua.
2. **Elevación tonal (Material 3):** las capas se distinguen por sutiles diferencias de superficie (`canvas` → `surface` → `surface-subtle`) y bordes limpios en lugar de sombras pesadas o degradados estridentes.
3. **Funcionalidad inmediata:** cada vista responde en menos de 2 segundos a una pregunta clave (*¿cuánto llevo?*, *¿quién falta?*, *¿qué hago ahora?*).
4. **Contraste y precisión:** cifras alineadas (`font-variant-numeric: tabular-nums`), contraste WCAG 2.2 AA (≥ 4.5:1 en texto normal, ≥ 3:1 en bordes y controles), y un único color de acento primario (`#0071e3` en claro / `#2997ff` en oscuro).
5. **Privacidad visible sin ruido:** un indicador discreto en la barra lateral muestra el estado de cifrado y permite bloquear con un clic.

---

## 2. Arquitectura de tokens (3 capas)

Implementada en [styles.css](../app/styles.css) siguiendo el modelo **W3C Design Tokens**:

| Capa | Tokens principales | Propósito |
|---|---|---|
| **Superficies** | `--bg-canvas`, `--bg-sidebar`, `--bg-surface`, `--bg-subtle`, `--bg-hover` | Jerarquía de planos (claro alabastro `#f5f5f7` / oscuro obsidiana `#0b0c0e`) |
| **Tinta (texto)** | `--ink-primary`, `--ink-secondary`, `--ink-tertiary` | Contraste ≥ 4.5:1 en texto principal y secundario |
| **Bordes** | `--border-subtle`, `--border-strong` | Líneas finas tipo *hairline* |
| **Acento y semántica** | `--accent`, `--accent-soft`, `--ok`, `--warn`, `--danger`, `--pat`, `--mat` | Acción primaria, estados de certeza y ramas paterna/materna |
| **Espaciado y radio** | Escala base `4px / 8px`; radios `8px`, `12px`, `16px`, `999px` | Ritmo uniforme |
| **Movimiento** | `--ease: cubic-bezier(.2, .8, .2, 1)` | Transiciones breves (150–250 ms), desactivadas con `prefers-reduced-motion` |

---

## 3. Checklist de QA (UI y Accesibilidad)

Obligatorio antes de cerrar cualquier iteración de interfaz:

- [ ] **Contraste (WCAG 2.2 AA):** texto normal ≥ 4.5:1 y controles ≥ 3:1 tanto en modo claro como en modo oscuro.
- [ ] **Sin estado solo por color:** toda etiqueta de certeza (*Hipótesis*, *Probable*, *Confirmado*) y rama combina color + texto o icono.
- [ ] **Teclado y foco:** anillo de foco visible (`2px solid var(--accent)` con offset), orden lógico de tabulación y cierre con `Esc` en todos los diálogos nativos `<dialog>`.
- [ ] **Objetivos táctiles:** botones y enlaces de navegación ≥ `40–44px` de altura/área táctil.
- [ ] **Iconografía consistente:** iconos SVG propios de trazo fino (`1.5px`, estilo SF Symbols / Material Symbols), con `aria-hidden="true"` cuando acompañan texto o `aria-label` si van solos.
- [ ] **Responsive sin roturas:** probado en escritorio (`≥ 1024px`) y móvil (`390×844`), sin desbordamientos horizontales no deseados ni elementos ocultos/solapados.
- [ ] **Consola y red limpias:** `0` errores en consola y `0` peticiones externas en DevTools → Red.
