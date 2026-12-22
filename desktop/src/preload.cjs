// Only on the program's own pages, never on a store's.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("jxNative", {
    call: (name, args) => ipcRenderer.invoke("jx", name, args),
    onEvent: (listener) => ipcRenderer.on("jx-event", (_event, name, detail) => listener(name, detail)),
});
