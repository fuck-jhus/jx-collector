import { readFileSync, renameSync, writeFileSync } from "node:fs";

// setTimeout's limit is about 24.8 days, and a sleeping computer stops it, so alarms are checked on a tick.
const TICK_MS = 15_000;

// chrome.alarms for the background: kept on disk, and one missed while the program was closed fires once.
export class Alarms {
    #alarms = new Map();
    #file;
    #fire;
    #timer = null;

    constructor(file, fire) {
        this.#file = file;
        this.#fire = fire;
        try {
            for (const alarm of JSON.parse(readFileSync(file, "utf8"))) this.#alarms.set(alarm.name, alarm);
        } catch {
            // First start, or a file cut short: the background creates its alarms again.
        }
    }

    create(name, { when, delayInMinutes, periodInMinutes } = {}) {
        const scheduledTime = when ?? Date.now() + (delayInMinutes ?? periodInMinutes ?? 0) * 60_000;
        this.#alarms.set(name, { name, scheduledTime, ...(periodInMinutes ? { periodInMinutes } : {}) });
        this.#save();
    }

    get(name) { return this.#alarms.get(name); }
    getAll() { return [...this.#alarms.values()]; }

    clear(name) {
        const had = this.#alarms.delete(name);
        if (had) this.#save();
        return had;
    }

    start() {
        this.#timer ??= setInterval(() => this.check(), TICK_MS);
        this.check();
    }

    check(now = Date.now()) {
        const due = this.getAll().filter((alarm) => alarm.scheduledTime <= now);
        if (due.length === 0) return;
        for (const alarm of due) {
            if (alarm.periodInMinutes) {
                const period = alarm.periodInMinutes * 60_000;
                const missed = Math.floor((now - alarm.scheduledTime) / period) + 1;
                this.#alarms.set(alarm.name, { ...alarm, scheduledTime: alarm.scheduledTime + missed * period });
            } else {
                this.#alarms.delete(alarm.name);
            }
        }
        this.#save();
        for (const alarm of due) this.#fire(alarm);
    }

    #save() {
        // Written whole beside it first, so a crash can't leave half a file.
        writeFileSync(`${this.#file}.tmp`, JSON.stringify(this.getAll()));
        renameSync(`${this.#file}.tmp`, this.#file);
    }
}
