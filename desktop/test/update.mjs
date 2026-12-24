// On Windows only, against the real installers: updating keeps the sessions, by hand and by itself.
//   node test/update.mjs <older installer> <this version's installer> <folder of a newer build>
// It replaces the JX Collector installed for this user, so it is for the workflow, not for your computer.
import { execFileSync, spawn } from "node:child_process";
import { createReadStream, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { basename, join } from "node:path";

const [older, current, newerFolder] = process.argv.slice(2);
const programs = join(process.env.LOCALAPPDATA, "Programs");
// electron-builder names it after the package.
const folder = join(programs, "jx-collector");
const program = join(folder, "JX Collector.exe");
const updatesLog = join(process.env.APPDATA, "JX Collector", "updates.log");
const DEBUG_PORT = 9333;
const COOKIE = { name: "jx_prueba", value: "sesion", domain: ".epicgames.com", path: "/", secure: true, httpOnly: true };

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);
async function until(what, check, ms = 60_000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(1000)) {
        const value = await Promise.resolve().then(check).catch(() => null);
        if (value) return value;
    }
    throw new Error(`Timed out waiting for: ${what}`);
}

const powershell = (command) => execFileSync("powershell", ["-NoProfile", "-Command", command], { encoding: "utf8" }).trim();
const running = () => powershell(`Get-CimInstance Win32_Process -Filter "Name='JX Collector.exe'" | Where-Object { $_.CommandLine -notmatch '--type=' } | ForEach-Object CommandLine`);
const installedVersion = () => JSON.parse(readFileSync(join(folder, "resources/app/package.json"), "utf8")).version;
const install = (installer) => execFileSync(installer, ["/S"], { timeout: 180_000 });
const start = (...flags) => spawn(program, ["--hidden", ...flags], { detached: true, stdio: "ignore" }).unref();
async function stop() {
    try { execFileSync("taskkill", ["/F", "/T", "/IM", "JX Collector.exe"], { stdio: "ignore" }); } catch { /* not running */ }
    await until("the program to end", () => !running());
}

// The program's own window, through Chromium's debugging port.
async function withPage(use) {
    const page = await until("the program's window", async () => (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json())
        .find(({ url }) => url.endsWith("/popup.html")));
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((done, fail) => { socket.onopen = done; socket.onerror = () => fail(new Error("No debugging connection")); });
    let last = 0;
    const waiting = new Map();
    socket.onmessage = ({ data }) => {
        const { id, result, error } = JSON.parse(data);
        const { done, fail } = waiting.get(id) ?? {};
        if (error) fail?.(new Error(error.message));
        else done?.(result);
    };
    const send = (method, params) => new Promise((done, fail) => {
        waiting.set(++last, { done, fail });
        socket.send(JSON.stringify({ id: last, method, params }));
    });
    try { return await use(send); } finally { socket.close(); }
}

async function checkKept(when) {
    start(`--remote-debugging-port=${DEBUG_PORT}`);
    await withPage(async (send) => {
        const { cookies } = await send("Network.getCookies", { urls: ["https://store.epicgames.com/"] });
        if (!cookies.some(({ name, value }) => name === COOKIE.name && value === COOKIE.value)) throw new Error(`${when}: the session cookie is gone`);
        const { result } = await send("Runtime.evaluate", { expression: "chrome.storage.local.get('jxPrueba').then((all) => all.jxPrueba)", awaitPromise: true, returnByValue: true });
        if (result.value !== "ajuste") throw new Error(`${when}: the settings are gone`);
    });
    log(`${when}: session and settings kept, version ${installedVersion()}`);
}

await stop();
install(older);
if (!existsSync(program)) throw new Error(`Not installed in ${folder}; there: ${readdirSync(programs)}`);
const olderVersion = installedVersion();
start(`--remote-debugging-port=${DEBUG_PORT}`);
await withPage(async (send) => {
    const { success } = await send("Network.setCookie", { ...COOKIE, expires: Date.now() / 1000 + 30 * 86_400 });
    if (!success) throw new Error("The cookie was refused");
    await send("Runtime.evaluate", { expression: "chrome.storage.local.set({ jxPrueba: 'ajuste' })", awaitPromise: true });
});
log(`${olderVersion} installed, with a session`);
// Chromium writes cookies to disk every 30 seconds. The installer then closes the program, as it does for a user.
await sleep(35_000);

install(current);
const currentVersion = installedVersion();
if (currentVersion === olderVersion) throw new Error("The installer changed nothing");
await checkKept(`Installed over ${olderVersion}`);
await stop();

const served = [];
const server = createServer((request, response) => {
    const file = join(newerFolder, basename(decodeURIComponent(new URL(request.url, "http://localhost").pathname)));
    served.push(basename(file));
    if (!existsSync(file)) return response.writeHead(404).end();
    createReadStream(file).pipe(response);
}).listen(0, "127.0.0.1");
await until("the server", () => server.listening);
const settings = join(folder, "resources/app-update.yml");
const published = readFileSync(settings, "utf8");
if (!published.includes("https://github.com/fuck-jhus/jx-collector/releases/latest/download")) throw new Error(`Wrong update address: ${published}`);
writeFileSync(settings, published.replace(/^url: .*$/m, `url: http://127.0.0.1:${server.address().port}`));

start();
try {
    await until("the program to update itself", () => installedVersion() !== currentVersion && existsSync(program), 180_000);
    const command = await until("the program to start again", running);
    log("Started again:", command);
    if (!command.includes("--updated")) throw new Error("It would open its window after updating");
} catch (error) {
    console.error(existsSync(updatesLog) ? readFileSync(updatesLog, "utf8") : "No updates.log", served);
    throw error;
}
await sleep(5_000);
await stop();
await checkKept("Updated by itself");
await stop();
server.close();
log("UPDATE TEST PASSED");
