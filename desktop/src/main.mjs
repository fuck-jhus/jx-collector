import { app, BrowserWindow, ipcMain, Menu, nativeImage, nativeTheme, Notification, powerMonitor, session, shell, Tray } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Alarms } from "./alarms.mjs";
import { linkTarget, matchesPattern } from "./links.mjs";
import { startUpdates } from "./updates.mjs";

const HIDDEN_FLAG = "--hidden";
// What the installer starts the program with after an update.
const UPDATED_FLAG = "--updated";
const FIRST_WINDOW_DELAY_MS = 700;
const PORTABLE_ZIP = "https://github.com/fuck-jhus/jx-collector/releases/latest/download/JX-Collector-Portable.zip";
const PARTITION = "persist:jx-collector";
const extensionPath = join(import.meta.dirname, "../extension");
const iconPath = join(extensionPath, "icon/128.png");

let mainWindow = null;
let background = null;
let tray = null;
let alarms = null;
let extension = null;
let isQuitting = false;
// The tray menu's entry for a new version, once there is one.
let updateItem = null;
// Store pages, by the id chrome.tabs uses for them (their webContents id).
const storeWindows = new Map();
const notices = new Map();

// The own texts are Spanish only, so the rest follows, whatever language Windows is in.
app.commandLine.appendSwitch("lang", "es-419");
app.setAppUserModelId("com.jxnexus.collector");
// Fixed, so a notice left in Windows' notification center still opens this program after a restart.
if (process.platform === "win32") app.setToastActivatorCLSID("{F68CBF3C-196C-488D-94B1-D4200B8FB09B}");
if (process.env.JX_USER_DATA) app.setPath("userData", process.env.JX_USER_DATA);
// The portable copy comes with this folder beside the program (scripts/portable.mjs) and keeps everything in it.
const portableData = join(dirname(process.execPath), "datos");
const isPortable = app.isPackaged && existsSync(portableData);
if (isPortable) app.setPath("userData", portableData);

if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on("second-instance", showMain);
    app.on("before-quit", () => { isQuitting = true; });
    // It lives in the tray, so closing every window doesn't end it.
    app.on("window-all-closed", () => {});
    app.whenReady().then(start).catch((error) => {
        console.error("JX Collector could not start:", error);
        app.exit(1);
    });
}

async function start() {
    const jxSession = session.fromPartition(PARTITION);
    // A store page gets no camera, microphone, location or notices. Its sign-in and captcha frames may ask for
    // their own cookies.
    jxSession.setPermissionRequestHandler((_contents, permission, answer) =>
        answer(permission === "storage-access" || permission === "top-level-storage-access"));
    extension = await jxSession.extensions.loadExtension(extensionPath);
    alarms = new Alarms(join(app.getPath("userData"), "alarms.json"), (alarm) => sendToBackground("alarm", alarm));
    ipcMain.handle("jx", handleCall);

    createTray();
    background = new BrowserWindow({ show: false, webPreferences: ownPage() });
    guardOwnPage(background.webContents);
    // Without it nothing is checked: start it again rather than sit idle in the tray.
    background.webContents.on("render-process-gone", (_event, { reason }) => {
        console.error("The background stopped:", reason);
        if (!isQuitting) setTimeout(() => background.webContents.reload(), 5_000);
    });
    await background.loadURL(ownUrl("jx-background.html"));
    // On a first start the background still stores its defaults, which the window reads once as it opens.
    setTimeout(() => {
        createMain();
        if (!process.argv.includes(HIDDEN_FLAG) && !process.argv.includes(UPDATED_FLAG)) showMain();
    }, FIRST_WINDOW_DELAY_MS);
    powerMonitor.on("resume", () => alarms.check());
    if (app.isPackaged) startUpdates({ isPortable, isIdle, onReady: updateReady, onAvailable: updateAvailable });
}

function updateReady(version, install) {
    updateItem = { label: "Reiniciar para actualizar", click: install };
    updateTrayMenu();
    if (mainWindow?.isVisible()) {
        calls["notifications.create"](undefined, {
            title: `JX Collector ${version} está listo`,
            message: "Se instalará solo cuando cierres la ventana.",
        });
    }
}

// The portable copy only tells: nothing installs it, so nothing can replace it.
function updateAvailable(version) {
    updateItem = { label: `Descargar la versión ${version}`, click: () => void shell.openExternal(PORTABLE_ZIP) };
    updateTrayMenu();
    calls["notifications.create"](undefined, {
        title: `Hay una nueva versión: ${version}`,
        message: "Descárgala con clic derecho en el icono de JX Collector, junto al reloj.",
    });
}

// Nothing on screen and no claim going, so a restart interrupts nothing.
async function isIdle() {
    if (BrowserWindow.getAllWindows().some((window) => window.isVisible()) || storeWindows.size > 0) return false;
    const { isClaiming } = await background.webContents.executeJavaScript('chrome.storage.local.get("isClaiming")');
    return !isClaiming;
}

const ownUrl = (page) => `chrome-extension://${extension.id}/${page}`;
const isOwnUrl = (address) => typeof address === "string" && address.startsWith(ownUrl(""));
const ownPage = () => ({
    partition: PARTITION,
    preload: join(import.meta.dirname, "preload.cjs"),
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    backgroundThrottling: false,
});

// The program's pages hold the bridge, so nothing else may load in their windows.
function guardOwnPage(contents) {
    contents.on("will-navigate", (event) => { if (!isOwnUrl(event.url)) event.preventDefault(); });
    contents.setWindowOpenHandler(({ url }) => {
        openLink(url, true);
        return { action: "deny" };
    });
}

function openLink(url, isShown) {
    const target = linkTarget(url);
    if (target === "browser") void shell.openExternal(url);
    return target === "store" ? openStore(url, isShown) : null;
}

function openStore(url, isShown) {
    const window = new BrowserWindow({
        width: 1280, height: 860, show: isShown, icon: iconPath, autoHideMenuBar: true,
        webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
    });
    const { id } = window.webContents;
    storeWindows.set(id, window);
    window.on("closed", () => storeWindows.delete(id));
    // Sign-in with another account opens a window of its own that must report back to its opener.
    window.webContents.setWindowOpenHandler(({ url: next }) => next === "about:blank" || next.startsWith("https://")
        ? { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: iconPath } }
        : { action: "deny" });
    window.webContents.on("will-navigate", (event) => {
        if (!event.url.startsWith("https://")) event.preventDefault();
    });
    window.loadURL(url).catch((error) => console.error(`Loading ${new URL(url).hostname} failed:`, error.code));
    return window;
}

function createMain() {
    mainWindow = new BrowserWindow({
        width: 980, height: 720, minWidth: 380, minHeight: 480, show: false, title: "JX Collector",
        icon: iconPath, autoHideMenuBar: true, backgroundColor: nativeTheme.shouldUseDarkColors ? "#101216" : "#f4f5f7", webPreferences: ownPage(),
    });
    guardOwnPage(mainWindow.webContents);
    mainWindow.on("close", (event) => {
        if (isQuitting) return;
        event.preventDefault();
        mainWindow.hide();
    });
    void mainWindow.loadURL(ownUrl("popup.html"));
}

function showMain() {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    // Read anew, as the extension's popup is each time it opens.
    if (!mainWindow.isVisible()) mainWindow.webContents.reload();
    mainWindow.show();
    mainWindow.focus();
}

function createTray() {
    tray = new Tray(nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 }));
    tray.setToolTip("JX Collector");
    tray.on("click", showMain);
    updateTrayMenu();
}

function updateTrayMenu() {
    const { openAtLogin } = app.getLoginItemSettings({ args: [HIDDEN_FLAG] });
    tray.setContextMenu(Menu.buildFromTemplate([
        { label: "Abrir JX Collector", click: showMain },
        {
            label: "Iniciar con Windows", type: "checkbox", checked: openAtLogin, enabled: app.isPackaged,
            click: ({ checked }) => {
                app.setLoginItemSettings({ openAtLogin: checked, args: [HIDDEN_FLAG] });
                updateTrayMenu();
            },
        },
        { type: "separator" },
        updateItem ?? { label: `Versión ${app.getVersion()}`, enabled: false },
        { label: "Salir", click: () => app.quit() },
    ]));
}

function sendToBackground(name, detail) {
    if (background && !background.isDestroyed()) background.webContents.send("jx-event", name, detail);
}

// Tells the background whether this is the first start, a new version or a plain start, as a browser does.
function announceStart() {
    const file = join(app.getPath("userData"), "version.txt");
    const previousVersion = existsSync(file) ? readFileSync(file, "utf8") : null;
    if (previousVersion === null) sendToBackground("installed", { reason: "install" });
    else if (previousVersion !== extension.version) sendToBackground("installed", { reason: "update", previousVersion });
    else sendToBackground("startup");
    writeFileSync(file, extension.version);
}

const describeTab = ([id, window]) => ({
    id,
    windowId: window.id,
    url: window.webContents.getURL(),
    title: window.webContents.getTitle(),
    active: window.isVisible(),
    status: window.webContents.isLoading() ? "loading" : "complete",
});

function storeWindow(id) {
    const window = storeWindows.get(id);
    if (!window) throw new Error(`No tab with id: ${id}`);
    return window;
}

function bringForward(window) {
    window.show();
    window.focus();
}

let hasStarted = false;
const calls = {
    // After a reload too, when the start was announced already.
    "background.ready": () => {
        if (!hasStarted) announceStart();
        hasStarted = true;
        alarms.start();
    },
    "alarms.create": (name, info) => alarms.create(name, info),
    "alarms.get": (name) => alarms.get(name),
    "alarms.getAll": () => alarms.getAll(),
    "alarms.clear": (name) => alarms.clear(name),
    "tabs.create": ({ url, active }) => {
        const window = openLink(url, active !== false);
        return window ? describeTab([window.webContents.id, window]) : {};
    },
    "tabs.get": (id) => describeTab([id, storeWindow(id)]),
    "tabs.query": ({ url, active, windowId } = {}) => [...storeWindows].map(describeTab).filter((tab) =>
        (!url || matchesPattern(tab.url, url)) && (active === undefined || tab.active === active)
        && (windowId === undefined || tab.windowId === windowId)),
    "tabs.update": (id, { active } = {}) => {
        const window = storeWindow(id);
        if (active) bringForward(window);
        return describeTab([id, window]);
    },
    "tabs.remove": (id) => storeWindow(id).destroy(),
    "windows.update": (id, { drawAttention } = {}) => {
        if (drawAttention) BrowserWindow.fromId(id)?.flashFrame(true);
    },
    "action.setBadgeText": ({ text }) => tray.setToolTip(text ? `JX Collector: ${text}` : "JX Collector"),
    "notifications.create": (givenId, { title, message }) => {
        const id = givenId ?? crypto.randomUUID();
        const notice = new Notification({ title, body: message, icon: iconPath });
        // Held here: one that is garbage collected loses its click.
        notices.set(id, notice);
        notice.on("click", () => {
            if (givenId) sendToBackground("noticeClicked", id);
            else showMain();
        });
        notice.on("close", () => notices.delete(id));
        notice.show();
        return id;
    },
    "notifications.clear": (id) => {
        notices.get(id)?.close();
        return notices.delete(id);
    },
};

function handleCall(event, name, args) {
    if (!isOwnUrl(event.senderFrame?.url)) throw new Error("Not one of the program's pages");
    if (!Object.hasOwn(calls, name)) throw new Error(`Unknown call: ${name}`);
    return calls[name](...args);
}
