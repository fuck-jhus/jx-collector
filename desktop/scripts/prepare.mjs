// Turns the extension's Chrome build into the copy the program loads: the same code, plus the shim that
// stands in for the browser APIs Electron lacks, and the background run as a page that never sleeps.
import { cp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const source = join(root, "../wxt-dev-wxt/dist/chrome-mv3");
const target = join(root, "extension");
const LOCALE = "es_419";
const SHIM = '<script src="/jx-shim.js"></script>';

await rm(target, { recursive: true, force: true });
await cp(source, target, { recursive: true });
await cp(join(root, "src/shim.js"), join(target, "jx-shim.js"));

const manifest = JSON.parse(await readFile(join(target, "manifest.json"), "utf8"));
delete manifest.background;
delete manifest.action;
manifest.host_permissions = [...new Set([...manifest.host_permissions, ...(manifest.optional_host_permissions ?? [])])];
delete manifest.optional_host_permissions;
// The program's own texts are Spanish only, and Electron picks a catalog by the system's language.
manifest.default_locale = LOCALE;
for (const catalog of await readdir(join(target, "_locales"))) {
    if (catalog !== LOCALE) await rm(join(target, "_locales", catalog), { recursive: true });
}
// Electron has no runtime registration of content scripts. Prime Gaming's stay out: it isn't offered here.
manifest.content_scripts.push(
    { matches: ["https://www.gog.com/*"], js: ["content-scripts/gog.js"] },
    { matches: ["https://freebies.indiegala.com/*"], js: ["content-scripts/indiegala.js"] },
    { matches: ["https://www.indiegala.com/*"], js: ["content-scripts/indiegalaWheel.js"] },
);
await writeFile(join(target, "manifest.json"), JSON.stringify(manifest, null, 2));

const popup = await readFile(join(target, "popup.html"), "utf8");
if (!popup.includes("<head>")) throw new Error("popup.html has no <head>");
await writeFile(join(target, "popup.html"), popup
    .replace("<head>", `<head>${SHIM}`)
    .replace(/<title>.*?<\/title>/, "<title>JX Collector</title>"));
await writeFile(join(target, "jx-background.html"),
    `<!DOCTYPE html><meta charset="UTF-8"><title>JX Collector</title>${SHIM}<script src="/background.js"></script>`);
