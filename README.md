# Compendio · utilidades de viaje

Suite estática, offline-first e instalable (PWA) para GitHub Pages.

| Vista | Archivo |
|---|---|
| Entrada: redirige a la última vista usada (por defecto FX) | `index.html` |
| Conversor de divisas (calculadora, DCC, respaldo unificado) | `fx.html` |
| Reloj mundial y planificador 24 h | `worldtime.html` |
| Planificador de jet lag | `jetlag.html` |
| Conversor de talles | `sizes.html` |

Base compartida: `theme.css` (tokens y componentes), `shared.js` (navegación, persistencia, toasts, buscador de ciudades, respaldo), `sw.js` (caché offline), `manifest.json`.

Datos en `localStorage` bajo claves `compendio_*`. El respaldo JSON de la vista FX exporta e importa el estado de las cuatro vistas.

## Deploy

Settings → Pages → *Deploy from a branch* → `main` / root. Se sirve en `https://<usuario>.github.io/test/`.

Para probar local: `python -m http.server` y abrir `http://localhost:8000/`.
