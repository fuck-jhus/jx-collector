# JX Collector para Windows

El mismo código de la extensión (`wxt-dev-wxt/`) dentro de un programa con Electron: ventana propia, icono en la
bandeja, arranque opcional con Windows y sesiones de las tiendas separadas de tu navegador.

- `scripts/prepare.mjs` copia la extensión compilada a `extension/` y le añade `src/shim.js`, que suple las APIs de
  navegador que Electron no tiene (alarmas, pestañas, avisos, permisos). La extensión en sí no cambia.
- `src/main.mjs`: ventanas, bandeja y avisos. Solo las páginas del programa reciben el puente (`src/preload.cjs`);
  las de las tiendas, nunca. `src/alarms.mjs`: las alarmas, guardadas en disco.
- El agente de usuario es el de Electron, sin disfrazar. Un captcha lo resuelve la persona en la ventana que se abre.

```bash
npm --prefix ../wxt-dev-wxt ci && npm ci
npm run prepare-extension && npm start   # probar
npm test && npm run test:simulated       # pruebas; la segunda, con tiendas simuladas
npm run dist                             # instalador (en Windows)
```

`.github/workflows/escritorio.yml` compila y prueba el instalador en Windows; queda como artefacto `instalador`. Al subir
la versión en `package.json`, también lo publica en las versiones del repositorio.
