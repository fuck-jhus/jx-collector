// Turns electron-builder's unpacked program into the portable folder: a "datos" folder beside the program is what
// makes it keep everything there (see main.mjs).
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

// Chromium names the extension's storage after its folder unless the manifest has a public key, and this folder moves.
// Never add one to the installed copy: its users' settings are stored under the name without it.
const KEY = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAg//8qGpqVhlq2kdarixWvNbyUL08dRjixugtgty/ssA1r2bRssJCttV1mv1Tub+p2abEcL/D49xOv+lVr7yj/KnOP0IX7cpcv50fEKt2ZjY65fr+vIAGOgCbjsVUZzzSK4ludeM9W/JQj0MtDv42dyt129FNYSX7U7M3qV413mY/YiUgyPiV2HzNH/nry9Y6PuEsV/mZAPag8eJOWb1Wl3UkUfExun0GC69XaGWnvGRsbXnLsr10Hw9+aRKgmBf58I16n7wgmZnD/4EjQB8wcBxnTFPrbHgz/bvgS/UFVSxyeULPZi/ODGsSf1TX4YdNngrCDVzOcZFGUq+dffAT4wIDAQAB";
const out = fileURLToPath(new URL("../out", import.meta.url));
const folder = join(out, "portable/JX Collector");
const lines = (...text) => `\ufeff${text.join("\r\n")}\r\n`;

await rm(join(out, "portable"), { recursive: true, force: true });
await cp(join(out, "win-unpacked"), folder, { recursive: true });
const manifestPath = join(folder, "resources/app/extension/manifest.json");
await writeFile(manifestPath, JSON.stringify({ ...JSON.parse(await readFile(manifestPath, "utf8")), key: KEY }, null, 2));
await mkdir(join(folder, "datos"));
await writeFile(join(folder, "datos/LEEME.txt"), lines(
    "Aquí se guardan tus sesiones y ajustes. No compartas esta carpeta.",
    "Si la borras, el programa deja de ser portable.",
));
await writeFile(join(folder, "LEEME.txt"), lines(
    "JX COLLECTOR, VERSIÓN PORTABLE",
    "",
    "1. Extrae toda la carpeta \"JX Collector\" del .zip. No lo abras desde dentro del .zip.",
    "2. Abre \"JX Collector.exe\". Windows avisará que no conoce al editor, porque el programa no está firmado:",
    "   elige \"Más información\" y \"Ejecutar de todas formas\".",
    "3. Inicia sesión en tus tiendas desde el programa.",
    "",
    "- Al cerrar la ventana sigue en la bandeja, junto al reloj. Para cerrarlo del todo: clic derecho en su icono, Salir.",
    "- Tus sesiones y ajustes quedan en la carpeta \"datos\". Puedes mover la carpeta completa a otro lugar de esta",
    "  computadora. En otra computadora tendrás que iniciar sesión de nuevo, porque Windows cifra las sesiones.",
    "- Esta versión no se actualiza sola: te avisa cuando hay una nueva. Extráela encima de esta; \"datos\" se conserva.",
    "- No la uses al mismo tiempo que la versión instalada: cada una haría sus propios canjes.",
    "- Windows le crea un acceso directo en el menú Inicio, que necesita para mostrar los avisos.",
    "",
    "Código y licencia (GPL-3.0): https://github.com/fuck-jhus/jx-collector",
));
