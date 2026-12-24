// The program against the real stores, signed out: `npx electron test/live.mjs`. Nothing can be ordered without an
// account. It shows whether each store lets this program in, which only a look at the stores can tell.
import { app, BrowserWindow } from "electron";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.JX_USER_DATA = mkdtempSync(join(tmpdir(), "jx-live-"));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(what, check, ms) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(500)) {
        const value = await check();
        if (value) return value;
    }
    console.log("TIMED OUT:", what);
    return null;
}
const findPage = (name) => BrowserWindow.getAllWindows().find((window) => window.webContents.getURL().endsWith(name));
const run = (window, code) => window.webContents.executeJavaScript(code);

const visited = new Set();
app.on("web-contents-created", (_event, contents) => {
    const note = () => {
        const address = contents.getURL();
        if (address.startsWith("https://")) visited.add(`${new URL(address).hostname}${new URL(address).pathname} | ${contents.getTitle()}`);
    };
    contents.on("page-title-updated", () => setTimeout(note, 0));
    contents.on("did-navigate", note);
});

await import("../src/main.mjs");
// Not awaited here: Electron is ready only once this module has finished loading.
void look();

async function look() { try {
    await app.whenReady();
    const main = await until("the window", () => findPage("/popup.html"), 30_000);
    const stored = () => run(main, "chrome.storage.local.get()");
    await until("Epic's list", async () => (await stored()).epicGames?.length, 60_000);
    await run(main, "chrome.storage.local.set({ gogCheck: true, indieGalaCheck: true, welcomePending: false })");
    await sleep(1000);
    await run(main, `[...document.querySelectorAll("button")].find((button) => button.textContent.trim() === "Reclamar ahora").click()`);
    await until("the run to end", async () => (await stored()).activityLog?.some(({ text }) => text.startsWith("run (")), 240_000);
    const all = await stored();
    for (const key of ["epicGames", "steamGames", "gogGames", "indieGalaGames"]) {
        console.log(key, JSON.stringify((all[key] ?? []).map(({ title, future }) => future ? `${title} (future)` : title)));
    }
    console.log("signed in:", JSON.stringify(Object.fromEntries(Object.entries(all).filter(([key]) => /LoggedIn$/.test(key)))));
    console.log("health:", JSON.stringify(Object.fromEntries(Object.entries(all).filter(([key]) => /Health$/.test(key))), null, 1));
    console.log("activity:", JSON.stringify(all.activityLog, null, 1));

    for (const address of ["https://www.epicgames.com/id/login", "https://store.steampowered.com/login/", "https://www.gog.com/"]) {
        await run(findPage("/jx-background.html"), `browser.tabs.create({ url: ${JSON.stringify(address)}, active: true })`);
        await sleep(12_000);
        for (const window of BrowserWindow.getAllWindows()) {
            if (!window.webContents.getURL().startsWith("https://")) continue;
            const seen = await run(window, `({ title: document.title, fields: document.querySelectorAll("input").length, text: document.body.innerText.replace(/\\s+/g, " ").slice(0, 160) })`);
            console.log("page", address, JSON.stringify(seen));
            window.destroy();
        }
    }
    console.log("visited:", JSON.stringify([...visited], null, 1));
    app.exit(0);
} catch (error) {
    console.error("LIVE LOOK FAILED:", error);
    app.exit(1);
} }
