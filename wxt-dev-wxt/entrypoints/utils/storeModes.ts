import {Platforms} from "@/entrypoints/enums/platforms.ts";

// Per store, what a run does with a free game: claim it, or only list it and let the user claim it on
// the store's own page. The store's checkbox still switches it off altogether.
export const STORE_MODES_KEY = "storeModes";

export type StoreMode = "auto" | "notify";
export type StoreModes = Partial<Record<Platforms, StoreMode>>;

// Steam's Subscriber Agreement (4.C) bans scripts and bots, and no other store's terms were confirmed to
// allow them, so an unset or unreadable mode never claims except on Epic.
const DEFAULT_MODES: Record<Platforms, StoreMode> = {
    [Platforms.Epic]: "auto",
    [Platforms.Steam]: "notify",
    [Platforms.GOG]: "notify",
    [Platforms.IndieGala]: "notify",
    [Platforms.PrimeGaming]: "notify",
};

export function storeMode(stored: unknown, platform: Platforms): StoreMode {
    const mode = typeof stored === "object" && stored !== null ? (stored as StoreModes)[platform] : undefined;
    return mode === "auto" || mode === "notify" ? mode : DEFAULT_MODES[platform];
}

export function isNotifyOnly(stored: unknown, platform: Platforms): boolean {
    return storeMode(stored, platform) === "notify";
}
