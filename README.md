# Didac Vallhonesta Mendoza

Portfolio estático, sin build. Pensado para GitHub Pages.

El currículum va como una cadena: cada puesto se hashea con SHA-256 en el navegador y se enlaza al bloque anterior. «Manipular la historia» deja editar las viñetas; si cambias una, los bloques más nuevos se rompen hasta que vuelves a minar.

Inglés por defecto, con botón ES. Bajo «Acerca» queda una línea suelta: también hay música y fotografía, con otros nombres, sin enlaces ni secciones.

## Estructura

```
index.html          portfolio
404.html
assets/css/style.css
assets/js/main.js   tema, idioma, cadena
assets/js/i18n.js   textos EN / ES
assets/img/         retrato y favicon
assets/cv/          PDF del currículum, EN y ES
```

## Local

```sh
python -m http.server 8000
```

Hay que servirlo por HTTP. En `file://` el navegador no expone SHA-256 y la cadena usa un hash de reserva.

## GitHub Pages

Publicado desde `main` / `/ (root)` de [psybyte/didacvm](https://github.com/psybyte/didacvm).

**Live:** https://psybyte.github.io/didacvm/

`.nojekyll` está en la raíz para que GitHub Pages sirva `assets/` sin procesarlo con Jekyll.
