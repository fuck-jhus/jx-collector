// What the tests on Windows share: starting, stopping and looking into the built program.
import { execFileSync, spawn } from "node:child_process";
import { createReadStream, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { basename, join } from "node:path";

const DEBUG_PORT = 9333;
const COOKIE = { name: "jx_prueba", value: "sesion", domain: ".epicgames.com", path: "/", secure: true, httpOnly: true };

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
export const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);
export async function until(what, check, ms = 60_000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(1000)) {
        const value = await Promise.resolve().then(check).catch(() => null);
        if (value) return value;
    }
    throw new Error(`Timed out waiting for: ${what}`);
}

const powershell = (command) => execFileSync("powershell", ["-NoProfile", "-Command", command], { encoding: "utf8" }).trim();
export const running = () => powershell(`Get-CimInstance Win32_Process -Filter "Name='JX Collector.exe'" | Where-Object { $_.CommandLine -notmatch '--type=' } | ForEach-Object CommandLine`);
export const programVersion = (folder) => JSON.parse(readFileSync(join(folder, "resources/app/package.json"), "utf8")).version;
export const start = (folder, ...flags) => spawn(join(folder, "JX Collector.exe"), ["--hidden", ...flags], { detached: true, stdio: "ignore" }).unref();
export async function stop() {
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

// Leaves the program running with a made-up session and setting, written to disk.
export async function startWithSession(folder) {
    start(folder, `--remote-debugging-port=${DEBUG_PORT}`);
    await withPage(async (send) => {
        const { success } = await send("Network.setCookie", { ...COOKIE, expires: Date.now() / 1000 + 30 * 86_400 });
        if (!success) throw new Error("The cookie was refused");
        await send("Runtime.evaluate", { expression: "chrome.storage.local.set({ jxPrueba: 'ajuste' })", awaitPromise: true });
    });
    log(`${programVersion(folder)} started, with a session`);
    // Chromium writes cookies to disk every 30 seconds.
    await sleep(35_000);
}

export async function checkKept(folder, when) {
    start(folder, `--remote-debugging-port=${DEBUG_PORT}`);
    await withPage(async (send) => {
        const { cookies } = await send("Network.getCookies", { urls: ["https://store.epicgames.com/"] });
        if (!cookies.some(({ name, value }) => name === COOKIE.name && value === COOKIE.value)) throw new Error(`${when}: the session cookie is gone`);
        const { result } = await send("Runtime.evaluate", { expression: "chrome.storage.local.get('jxPrueba').then((all) => all.jxPrueba)", awaitPromise: true, returnByValue: true });
        if (result.value !== "ajuste") throw new Error(`${when}: the settings are gone`);
    });
    log(`${when}: session and settings kept, version ${programVersion(folder)}`);
}

// Makes the program in `folder` look for updates in `builds`, served from this computer. Returns what it asks for.
export async function serveUpdates(folder, builds) {
    const served = [];
    const server = createServer((request, response) => {
        const file = join(builds, basename(decodeURIComponent(new URL(request.url, "http://localhost").pathname)));
        served.push(basename(file));
        if (!existsSync(file)) return response.writeHead(404).end();
        createReadStream(file).pipe(response);
    }).listen(0, "127.0.0.1");
    await until("the server", () => server.listening);
    const settings = join(folder, "resources/app-update.yml");
    const published = readFileSync(settings, "utf8");
    if (!published.includes("https://github.com/fuck-jhus/jx-collector/releases/latest/download")) throw new Error(`Wrong update address: ${published}`);
    writeFileSync(settings, published.replace(/^url: .*$/m, `url: http://127.0.0.1:${server.address().port}`));
    return { served, close: () => server.close() };
}
