// On Windows only: the portable copy keeps everything in its own folder and never installs an update.
//   node test/portable.mjs <extracted "JX Collector" folder> <folder of a newer build>
import { existsSync, readdirSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { checkKept, log, programVersion, serveUpdates, sleep, startWithSession, stop, until } from "./windows.mjs";

const [folder, newerFolder] = process.argv.slice(2);
const installedData = join(process.env.APPDATA, "JX Collector");
if (existsSync(installedData)) throw new Error("Run it before anything is installed");

const version = programVersion(folder);
const updates = await serveUpdates(folder, newerFolder);
await startWithSession(folder);
const updatesLog = () => readFileSync(join(folder, "datos/updates.log"), "utf8");
await until("the newer version to be seen", () => updatesLog().includes("99.0.0"));
await sleep(3_000);
if (updates.served.some((file) => file.endsWith(".exe"))) throw new Error(`It downloaded an installer: ${updates.served}`);
await stop();
if (existsSync(installedData)) throw new Error(`It left data in ${installedData}`);
log("In its folder:", readdirSync(join(folder, "datos")).join(", "));

// Moved elsewhere, as onto another disk.
const moved = `${folder} movida`;
renameSync(folder, moved);
await checkKept(moved, "Moved");
await stop();
if (programVersion(moved) !== version) throw new Error("It updated itself");
updates.close();
log("PORTABLE TEST PASSED");
