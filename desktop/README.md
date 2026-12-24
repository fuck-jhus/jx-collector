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

- `src/texts.json`: los textos que en la extensión hablan de "navegador" o "extensión", dichos para un programa.

`.github/workflows/escritorio.yml` compila y prueba el instalador en Windows; queda como artefacto `instalador`.

## Actualizaciones

Al subir la versión en `package.json`, el workflow la publica como la última versión del repositorio y los programas
instalados la bajan solos (`src/updates.mjs`): miran al abrir y cada 6 horas, y la instalan cuando no hay ninguna ventana
abierta ni un canje en curso, o al elegir "Reiniciar para actualizar" en la bandeja. Lo que hicieron queda en
`%APPDATA%\JX Collector\updates.log`.

- El repositorio tiene que seguir público: el programa baja las versiones sin cuenta.
- Un cambio solo en `wxt-dev-wxt/` no llega al programa hasta que se sube la versión aquí.
- La versión portable (`scripts/portable.mjs`) es el mismo programa con una carpeta `datos` al lado, donde guarda todo. No
  se actualiza sola: avisa y ofrece el .zip nuevo. `test/portable.mjs` la prueba.
- `test/update.mjs` (en el workflow) actualiza desde la 0.2.0 y luego a una versión de mentira, y comprueba que la
  sesión y los ajustes siguen.
