// Runs first in the program's own pages (window and background). WXT's `browser` picks up globalThis.browser
// when it has a runtime id, so everything Electron lacks goes there; the rest stays Electron's.
(() => {
    const native = globalThis.jxNative;
    const { chrome } = globalThis;
    const isBackground = location.pathname === "/jx-background.html";

    const makeEvent = () => {
        const listeners = new Set();
        return {
            addListener: (fn) => void listeners.add(fn),
            removeListener: (fn) => void listeners.delete(fn),
            hasListener: (fn) => listeners.has(fn),
            fire: (...args) => { for (const fn of listeners) fn(...args); },
        };
    };
    const never = { addListener() {}, removeListener() {}, hasListener: () => false };
    const call = (name) => (...args) => native.call(name, args);

    const onAlarm = makeEvent();
    const onClicked = makeEvent();
    const onInstalled = makeEvent();
    const onStartup = makeEvent();
    const events = { alarm: onAlarm, noticeClicked: onClicked, installed: onInstalled, startup: onStartup };
    native.onEvent((name, detail) => events[name]?.fire(detail));

    // Methods lose their object when copied, so each is wrapped rather than spread.
    const over = (target, extra) => new Proxy(extra, {
        get: (own, key) => key in own ? own[key] : typeof target?.[key] === "function" ? target[key].bind(target) : target?.[key],
        has: (own, key) => key in own || (target != null && key in target),
    });

    const registered = new Map();
    globalThis.browser = over(chrome, {
        runtime: over(chrome.runtime, { id: chrome.runtime.id, onInstalled, onStartup, setUninstallURL: async () => {} }),
        alarms: {
            create: (name, info) => native.call("alarms.create", [name, info]),
            get: call("alarms.get"),
            getAll: call("alarms.getAll"),
            clear: call("alarms.clear"),
            onAlarm,
        },
        tabs: over(chrome.tabs, {
            create: call("tabs.create"), get: call("tabs.get"), query: call("tabs.query"),
            update: call("tabs.update"), remove: call("tabs.remove"),
        }),
        windows: {
            // A scheduled claim must not bring its window forward; one that waits for the user asks by itself.
            getLastFocused: async () => ({ focused: true }),
            update: call("windows.update"),
        },
        action: { setBadgeText: call("action.setBadgeText"), setBadgeBackgroundColor: async () => {} },
        notifications: {
            create: (...args) => native.call("notifications.create", args.length > 1 ? args : [null, args[0]]),
            clear: call("notifications.clear"),
            onClicked,
        },
        // The program's copy of the manifest already holds every site.
        permissions: { contains: async () => true, request: async () => true, onAdded: never, onRemoved: never },
        scripting: over(chrome.scripting, {
            getRegisteredContentScripts: async () => [...registered.values()],
            registerContentScripts: async (scripts) => { for (const script of scripts) registered.set(script.id, script); },
            unregisterContentScripts: async ({ ids }) => { for (const id of ids) registered.delete(id); },
        }),
    });

    if (isBackground) addEventListener("load", () => native.call("background.ready", []));
    // The window is wider than the extension's popup; this is its full-page layout.
    else document.documentElement.classList.add("android");
})();
