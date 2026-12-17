# Compendio · utilidades de viaje

Suite estática, offline-first e instalable (PWA) para GitHub Pages.

| Vista | Archivo |
|---|---|
| Entrada: redirige a la última vista usada (por defecto FX) | `index.html` |
| Conversor de divisas (calculadora, DCC, respaldo unificado) | `fx.html` |
| Reloj mundial y planificador 24 h | `worldtime.html` |
| Planificador de jet lag | `jetlag.html` |
| Conversor de talles: planos técnicos con cotas, prendas H/M, calzado y accesorios | `sizes.html` |

Base compartida: `theme.css` (tokens y componentes), `shared.js` (navegación, persistencia, toasts, buscador de ciudades, respaldo), `sw.js` (caché offline), `manifest.json`.

Talles: datos de `guide/Guía Internacional de Talles` (docx + md), calzado según tabla Nike, gorras según New Era con dibujos en `icons/gorras_svg/`.

Datos en `localStorage` bajo claves `compendio_*`. El respaldo JSON de la vista FX exporta e importa el estado de las cuatro vistas.

## Deploy

Settings → Pages → *Deploy from a branch* → `main` / root. Se sirve en `https://<usuario>.github.io/test/`.

Para probar local: `python -m http.server` y abrir `http://localhost:8000/`.
