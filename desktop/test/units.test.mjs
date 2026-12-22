import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Alarms } from "../src/alarms.mjs";
import { linkTarget, matchesPattern } from "../src/links.mjs";

const file = () => join(mkdtempSync(join(tmpdir(), "jx-")), "alarms.json");
const MINUTE = 60_000;

test("an alarm missed for days fires once and keeps its rhythm", () => {
    const fired = [];
    const alarms = new Alarms(file(), (alarm) => fired.push(alarm.name));
    const start = Date.now();
    alarms.create("daily", { when: start, periodInMinutes: 60 });
    alarms.check(start + 5 * 60 * MINUTE + MINUTE);
    assert.deepEqual(fired, ["daily"]);
    assert.equal(alarms.get("daily").scheduledTime, start + 6 * 60 * MINUTE);
});

test("a one-time alarm fires once, and alarms outlive a restart", () => {
    const path = file();
    new Alarms(path, () => {}).create("first", { when: 1000 });
    const fired = [];
    const alarms = new Alarms(path, (alarm) => fired.push(alarm.name));
    alarms.check();
    alarms.check();
    assert.deepEqual(fired, ["first"]);
    assert.deepEqual(new Alarms(path, () => {}).getAll(), []);
});

test("a damaged file starts empty", () => {
    const path = file();
    writeFileSync(path, '[{"na');
    assert.deepEqual(new Alarms(path, () => {}).getAll(), []);
});

test("stores open here, other sites in the browser, the rest nowhere", () => {
    assert.equal(linkTarget("https://store.epicgames.com/p/x"), "store");
    assert.equal(linkTarget("https://www.gog.com/"), "store");
    assert.equal(linkTarget("https://epicgames.com.evil.example/"), "browser");
    assert.equal(linkTarget("https://notgog.com/"), "browser");
    assert.equal(linkTarget("https://svitspindler.com/free-game-claimer?welcome=1#setup"), "nowhere");
    for (const address of ["file:///C:/Windows/system32/calc.exe", "ms-settings:", "http://gog.com", "nada"]) {
        assert.equal(linkTarget(address), "nowhere");
    }
});

test("tab patterns", () => {
    assert.ok(matchesPattern("https://store.epicgames.com/p/x", "https://store.epicgames.com/*"));
    assert.ok(!matchesPattern("https://store.steampowered.com/", "https://store.epicgames.com/*"));
});
