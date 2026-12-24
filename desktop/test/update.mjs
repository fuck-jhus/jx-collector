// On Windows only, against the real installers: updating keeps the sessions, by hand and by itself.
//   node test/update.mjs <older installer> <this version's installer> <folder of a newer build>
// It replaces the JX Collector installed for this user, so it is for the workflow, not for your computer.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkKept, log, programVersion, running, serveUpdates, sleep, start, startWithSession, stop, until } from "./windows.mjs";

const [older, current, newerFolder] = process.argv.slice(2);
const programs = join(process.env.LOCALAPPDATA, "Programs");
// electron-builder names it after the package.
const folder = join(programs, "jx-collector");
const program = join(folder, "JX Collector.exe");
const updatesLog = join(process.env.APPDATA, "JX Collector", "updates.log");
const install = (installer) => execFileSync(installer, ["/S"], { timeout: 180_000 });

await stop();
install(older);
if (!existsSync(program)) throw new Error(`Not installed in ${folder}; there: ${readdirSync(programs)}`);
const olderVersion = programVersion(folder);
await startWithSession(folder);

// The installer closes the running program, as it does for a user.
install(current);
const currentVersion = programVersion(folder);
if (currentVersion === olderVersion) throw new Error("The installer changed nothing");
await checkKept(folder, `Installed over ${olderVersion}`);
await stop();

const updates = await serveUpdates(folder, newerFolder);
start(folder);
try {
    await until("the program to update itself", () => programVersion(folder) !== currentVersion && existsSync(program), 180_000);
    const command = await until("the program to start again", running);
    log("Started again:", command);
    if (!command.includes("--updated")) throw new Error("It would open its window after updating");
} catch (error) {
    console.error(existsSync(updatesLog) ? readFileSync(updatesLog, "utf8") : "No updates.log", updates.served);
    throw error;
}
await sleep(5_000);
await stop();
await checkKept(folder, "Updated by itself");
await stop();
updates.close();
log("UPDATE TEST PASSED");
