import { app } from "electron";
import updater from "electron-updater";
import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const { autoUpdater } = updater;
const CHECK_EVERY_MS = 6 * 60 * 60_000;
const IDLE_RETRY_MS = 60_000;

// Downloads new versions by itself, from the address in package.json ("publish"), and installs one when the
// program is idle: it lives in the tray for weeks, so waiting for it to be closed could take that long.
// The portable copy only says there is one, once per start.
export function startUpdates({ isPortable, isIdle, onReady, onAvailable }) {
    // Of this start only. The program has no console once installed.
    const file = join(app.getPath("userData"), "updates.log");
    writeFileSync(file, "");
    const log = (level) => (message) => appendFileSync(file, `${new Date().toISOString()} ${level} ${message}\n`);
    autoUpdater.logger = { info: log("info"), warn: log("warn"), error: log("error") };

    const install = () => autoUpdater.quitAndInstall(true, true);
    const installWhenIdle = async () => {
        if (await isIdle().catch(() => false)) install();
        else setTimeout(installWhenIdle, IDLE_RETRY_MS);
    };
    let isWaiting = false;
    autoUpdater.on("update-downloaded", ({ version }) => {
        onReady(version, install);
        // A later check reports the same download again.
        if (!isWaiting) void installWhenIdle();
        isWaiting = true;
    });
    if (isPortable) {
        autoUpdater.autoDownload = false;
        autoUpdater.once("update-available", ({ version }) => onAvailable(version));
    }
    // Already in the log; without a listener it would be thrown.
    autoUpdater.on("error", () => {});
    const check = () => autoUpdater.checkForUpdates().catch(() => {});
    void check();
    setInterval(check, CHECK_EVERY_MS);
}
