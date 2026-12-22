// The whole program against made-up stores: no request leaves this computer. Run with `npm run test:simulated`
// (under xvfb-run on a machine without a screen). It clicks the window's own "claim now" button.
import { app, BrowserWindow, Notification, shell } from "electron";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const userData = process.env.JX_USER_DATA ?? mkdtempSync(join(tmpdir(), "jx-sim-"));
process.env.JX_USER_DATA = userData;
const shots = process.env.JX_SHOTS;
const day = 86_400_000;
const iso = (offset) => new Date(Date.now() + offset).toISOString();
const page = (body, title = "Juego") => new Response(`<!DOCTYPE html><html lang="en"><title>${title}</title><body>${body}</body></html>`, { headers: { "content-type": "text/html" } });

const epicFeed = { data: { Catalog: { searchStore: { elements: [{
    title: "Juego de prueba", description: "Un juego gratis simulado.", keyImages: [], categories: [],
    offerMappings: [{ pageSlug: "juego-de-prueba" }], price: { totalPrice: { discountPrice: 0, originalPrice: 1999 } },
    promotions: { promotionalOffers: [{ promotionalOffers: [{ startDate: iso(-day), endDate: iso(5 * day), discountSetting: { discountPercentage: 0 } }] }], upcomingPromotionalOffers: [] },
}] } } } };
const product = (isSignedIn) => `<egs-navigation isloggedin="${isSignedIn}"></egs-navigation>
    <button data-testid="purchase-cta-button" onclick="const f=document.createElement('iframe');f.src='/purchase?x=1';f.width=600;f.height=300;document.body.append(f)">Get</button>`;
const checkout = `<div><span>Total</span><span>$0.00</span></div>
    <button onclick="fetch('/orden').then(()=>document.body.innerHTML='<p>Thanks for your order!</p>')">Add to library</button>`;

const usd = (amount) => ({ amount, amountInt: Math.round(amount * 100), currency: "USD" });
const deal = { shop: { id: 61, name: "Steam" }, price: usd(6.24), regular: usd(24.99), cut: 75, url: "https://itad.link/x/" };
function prices(pathname) {
    if (pathname.startsWith("/games/prices/")) return [{ id: "g1", historyLow: { all: usd(6.24) }, deals: [deal] }];
    return { list: [{ id: "a", title: "Oferta de prueba", deal: { ...deal, historyLow: usd(5) } }] };
}

const log = { orders: 0, hosts: new Set(), notices: [], opened: [], errors: [] };
const isSignedIn = process.env.JX_SIGNED_OUT !== "1";

async function answer(request) {
    const { hostname, pathname } = new URL(request.url);
    log.hosts.add(hostname);
    if (hostname === "store-site-backend-static-ipv4.ak.epicgames.com") return Response.json(epicFeed);
    if (hostname === "api.isthereanydeal.com") return Response.json(prices(pathname));
    if (hostname === "store.epicgames.com") {
        if (pathname === "/purchase") return page(checkout);
        if (pathname === "/orden") { log.orders++; return new Response("ok"); }
        if (pathname === "/graphql") return Response.json({ data: { Catalog: { searchStore: { elements: [], paging: { count: 40, total: 0 } } } } });
        if (pathname.includes("/p/")) return page(product(isSignedIn));
    }
    return new Response("simulado", { status: 503 });
}

app.on("session-created", (created) => created.protocol.handle("https", answer));
app.on("web-contents-created", (_event, contents) => contents.on("console-message", ({ level, message }) => {
    if (level === "error" && !message.includes("503")) log.errors.push(message.slice(0, 200));
}));
shell.openExternal = async (url) => { log.opened.push(url); };
const show = Notification.prototype.show;
Notification.prototype.show = function () { log.notices.push(`${this.title}: ${this.body}`); return show.call(this); };

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const findPage = (name) => BrowserWindow.getAllWindows().find((window) => window.webContents.getURL().endsWith(name));
async function until(what, check, ms = 30_000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) {
        const value = await check();
        if (value) return value;
    }
    throw new Error(`Timed out waiting for: ${what}`);
}
const run = (window, code) => window.webContents.executeJavaScript(code);
const click = (window, label) => run(window, `[...document.querySelectorAll("button")].find((button) => button.textContent.trim() === ${JSON.stringify(label)}).click()`);
const stored = (window, key) => run(window, `chrome.storage.local.get(${JSON.stringify(key)}).then((all) => all[${JSON.stringify(key)}])`);
const shoot = async (window, name) => shots && writeFileSync(join(shots, `${name}.png`), (await window.webContents.capturePage()).toPNG());

await import("../src/main.mjs");

// Not awaited here: Electron is ready only once this module has finished loading.
void simulate();

async function simulate() { try {
    await app.whenReady();
    const main = await until("the window", () => findPage("/popup.html"));
    await until("the background", () => findPage("/jx-background.html"));
    const games = await until("Epic's list", async () => { const list = await stored(main, "epicGames"); return list?.length && list; });
    console.log("listed:", games.map((game) => game.title).join());
    await sleep(1500);
    await shoot(main, "inicio");
    const labels = await run(main, `[...document.querySelectorAll("button")].map((b) => b.textContent.trim())`);
    console.log("buttons:", JSON.stringify(labels));
    await click(main, "Reclamar ahora");
    if (isSignedIn) {
        await until("the claim", async () => (await stored(main, "epicClaimed"))?.length, 60_000);
        console.log("claimed:", JSON.stringify(await stored(main, "epicClaimed")), "orders:", log.orders);
    } else {
        await until("signed out", async () => JSON.stringify(await run(main, "chrome.storage.local.get()")).match(/Logged[^,]*false|ogin[^,]*false/), 60_000);
        console.log("signed out seen; orders:", log.orders);
    }
    await until("the store window to close", () => BrowserWindow.getAllWindows().length === 2);
    await until("the run to end", async () => !(await stored(main, "isClaiming")), 60_000);
    await sleep(1000);
    await shoot(main, "despues");
    await run(main, `chrome.storage.local.set({ dealsApiKey: "clave", dealsWatch: [{ id: "g1", title: "Hades", maxPrice: 10 }] })`);
    await click(main, "Ofertas");
    await sleep(500);
    await click(main, "Buscar ofertas ahora");
    await until("the notice about a price", () => log.notices.some((notice) => notice.includes("Hades")));
    await sleep(500);
    await shoot(main, "ofertas");
    // A link out of the stores goes to the user's browser, and a window waiting for the user shows itself.
    await run(main, `[...document.querySelectorAll("a")].find((link) => link.href.startsWith("https://itad.link")).click()`);
    await until("the deal in the browser", () => log.opened.includes("https://itad.link/x/"));
    const background = findPage("/jx-background.html");
    const tab = await run(background, `browser.tabs.create({ url: "https://store.epicgames.com/espera", active: false })`);
    const store = findPage("/espera") ?? await until("the store page", () => findPage("/espera"));
    if (store.isVisible()) throw new Error("A claim's window showed itself");
    await run(background, `browser.tabs.update(${tab.id}, { active: true })`);
    if (!store.isVisible()) throw new Error("A window that needs the user stayed hidden");
    if (await run(store, "typeof jxNative") !== "undefined") throw new Error("A store page has the bridge");
    main.close();
    if (main.isDestroyed() || main.isVisible()) throw new Error("Closing the window must only hide it");
    console.log(JSON.stringify({ ...log, hosts: [...log.hosts] }, null, 1));
    console.log("activity:", JSON.stringify((await stored(main, "activityLog"))?.slice(-12), null, 1));
    console.log("SIMULATION PASSED");
    app.exit(0);
} catch (error) {
    console.error("SIMULATION FAILED:", error.message, JSON.stringify({ ...log, hosts: [...log.hosts] }, null, 1));
    const main = findPage("/popup.html");
    if (main) console.error(JSON.stringify(await run(main, "chrome.storage.local.get()"), null, 1).slice(0, 5000));
    app.exit(1);
} }
