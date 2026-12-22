// Where an address opens. Stores open in the program, whose session the claims use; the rest goes to the
// user's own browser.
const STORE_DOMAINS = ["epicgames.com", "steampowered.com", "steamcommunity.com", "gog.com", "indiegala.com"];

export function linkTarget(address) {
    let url;
    try {
        url = new URL(address);
    } catch {
        return "nowhere";
    }
    if (url.protocol !== "https:") return "nowhere";
    // The original project's welcome page is about its browser extension.
    if (url.hostname === "svitspindler.com" && url.searchParams.has("welcome")) return "nowhere";
    return STORE_DOMAINS.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`)) ? "store" : "browser";
}

// "https://store.epicgames.com/*", the only shape the background asks for.
export function matchesPattern(address, pattern) {
    return pattern.endsWith("*") ? address.startsWith(pattern.slice(0, -1)) : address === pattern;
}
