import { browser } from "wxt/browser";
import { getStorageItem, getStorageItems, setStorageItem } from "@/entrypoints/hooks/useStorage.ts";
import {
    DealsError, DealsProblem, GameMatch, GamePrices, ListedDeal, loadDeals, loadPrices, Money, Offer,
} from "@/entrypoints/utils/dealsApi.ts";

export const DEALS_KEY_KEY = "dealsApiKey";
export const DEALS_RULES_KEY = "dealsRules";
export const DEALS_WATCH_KEY = "dealsWatch";
export const DEALS_SNAPSHOT_KEY = "dealsSnapshot";
export const DEALS_NOTIFIED_KEY = "dealsNotified";
export const DEALS_ALARM = "jxDeals";

const PERIOD_MINUTES = 360;
const NOTICE_PREFIX = "jx-deal|";
const MAX_NOTICES = 3;
const TOP_LIMIT = 30;

export interface DealsRules { country: string; minCut: number; atLow: boolean; ownStoresOnly: boolean }
export const DEFAULT_RULES: DealsRules = { country: "GT", minCut: 50, atLow: true, ownStoresOnly: true };

// maxPrice: in the currency the prices come in.
export interface WatchedGame extends GameMatch { maxPrice: number | null }
export interface Deal extends GameMatch { offer: Offer; isLow: boolean; matches: boolean }
export interface DealsSnapshot { checkedAt: string | null; watched: Deal[]; top: Deal[]; problem: DealsProblem | null }
export type NotifiedDeals = Record<string, Money>;

const OWN_STORE = /^(steam$|epic\b|gog\b)/i;

const isAtLow = (price: Money, low: Money | null) =>
    low !== null && low.currency === price.currency && price.amountInt <= low.amountInt;

export function meetsRules(offer: Offer, isLow: boolean, rules: DealsRules, maxPrice: number | null = null): boolean {
    if (offer.cut <= 0) return false;
    if (maxPrice !== null && offer.price.amount > maxPrice) return false;
    return offer.cut >= rules.minCut || (rules.atLow && isLow);
}

const inScope = (offer: Offer, rules: DealsRules) => !rules.ownStoresOnly || OWN_STORE.test(offer.shop);

// The cheapest offer of each watched game, in the list's own order.
export function watchedDeals(games: readonly WatchedGame[], prices: readonly GamePrices[], rules: DealsRules): Deal[] {
    return games.flatMap((game) => {
        const found = prices.find((entry) => entry.id === game.id);
        const offers = (found?.offers ?? []).filter((offer) => inScope(offer, rules));
        if (!found || offers.length === 0) return [];
        const offer = offers.reduce((best, next) => next.price.amountInt < best.price.amountInt ? next : best);
        const isLow = isAtLow(offer.price, found.low);
        return [{ id: game.id, title: game.title, offer, isLow, matches: meetsRules(offer, isLow, rules, game.maxPrice) }];
    });
}

export function topDeals(listed: readonly ListedDeal[], rules: DealsRules): Deal[] {
    return listed
        .filter(({ offer }) => inScope(offer, rules))
        .map(({ id, title, offer, low }) => {
            const isLow = isAtLow(offer.price, low);
            return { id, title, offer, isLow, matches: meetsRules(offer, isLow, rules) };
        })
        .filter((deal) => deal.matches)
        .slice(0, TOP_LIMIT);
}

// Once per offer, and again only when it gets cheaper.
export function dealsToNotify(deals: readonly Deal[], notified: NotifiedDeals): Deal[] {
    return deals.filter((deal) => {
        if (!deal.matches) return false;
        const last = notified[deal.id];
        return !last || last.currency !== deal.offer.price.currency || deal.offer.price.amountInt < last.amountInt;
    });
}

// A game that stopped matching is forgotten, so its next sale is news. A price that went up during the
// same sale keeps the lowest one told.
export function nextNotified(deals: readonly Deal[], notified: NotifiedDeals): NotifiedDeals {
    const news = new Set(dealsToNotify(deals, notified).map((deal) => deal.id));
    return Object.fromEntries(deals.filter((deal) => deal.matches)
        .map((deal) => [deal.id, news.has(deal.id) ? deal.offer.price : notified[deal.id]]));
}

export function formatMoney(money: Money): string {
    try {
        return new Intl.NumberFormat("es-GT", { style: "currency", currency: money.currency }).format(money.amount);
    } catch {
        return `${money.amount} ${money.currency}`;
    }
}

export function dealLine({ offer, isLow }: Deal): string {
    if (offer.cut <= 0) return `${formatMoney(offer.price)} en ${offer.shop}, sin descuento`;
    return `${formatMoney(offer.price)} (-${offer.cut} %) en ${offer.shop}${isLow ? ", mínimo histórico" : ""}`;
}

async function notifyDeals(deals: readonly Deal[]): Promise<void> {
    const iconUrl = browser.runtime.getURL("/icon/128.png");
    if (deals.length > MAX_NOTICES) {
        const names = deals.slice(0, 5).map((deal) => `${deal.title}: ${formatMoney(deal.offer.price)}`);
        await browser.notifications.create({
            type: "basic", iconUrl, title: `${deals.length} juegos de tu lista en oferta`, message: names.join("\n"),
        });
        return;
    }
    for (const deal of deals) {
        await browser.notifications.create(`${NOTICE_PREFIX}${deal.offer.url}`, {
            type: "basic", iconUrl, title: `${deal.title} en oferta`, message: dealLine(deal),
        });
    }
}

async function runCheck(): Promise<void> {
    const stored = await getStorageItems([DEALS_KEY_KEY, DEALS_RULES_KEY, DEALS_WATCH_KEY, DEALS_NOTIFIED_KEY]);
    const key: unknown = stored[DEALS_KEY_KEY];
    if (typeof key !== "string" || key === "") return;
    const rules: DealsRules = { ...DEFAULT_RULES, ...stored[DEALS_RULES_KEY] };
    const games: WatchedGame[] = stored[DEALS_WATCH_KEY] ?? [];
    const notified: NotifiedDeals = stored[DEALS_NOTIFIED_KEY] ?? {};
    try {
        const prices = games.length > 0 ? await loadPrices(key, rules.country, games.map((game) => game.id)) : [];
        const watched = watchedDeals(games, prices, rules);
        const top = topDeals(await loadDeals(key, rules.country), rules);
        const snapshot: DealsSnapshot = { checkedAt: new Date().toISOString(), watched, top, problem: null };
        await setStorageItem(DEALS_SNAPSHOT_KEY, snapshot);
        // Recorded after the notice, so one the browser refused is tried again.
        await notifyDeals(dealsToNotify(watched, notified));
        await setStorageItem(DEALS_NOTIFIED_KEY, nextNotified(watched, notified));
    } catch (e) {
        console.error("Deals check failed:", e);
        if (!(e instanceof DealsError)) return;
        // The last prices stay, with the problem beside them.
        const last = await getStorageItem<DealsSnapshot>(DEALS_SNAPSHOT_KEY);
        await setStorageItem(DEALS_SNAPSHOT_KEY, { checkedAt: null, watched: [], top: [], ...last, problem: e.problem });
    }
}

// Two checks at once would tell the same offer twice.
let current: Promise<void> | null = null;
export function checkDeals(): Promise<void> {
    current ??= runCheck().finally(() => { current = null; });
    return current;
}

async function keepDealsAlarm(): Promise<void> {
    // Recreating it at each worker start would push it back forever.
    if (await browser.alarms.get(DEALS_ALARM)) return;
    await browser.alarms.create(DEALS_ALARM, { delayInMinutes: 1, periodInMinutes: PERIOD_MINUTES });
}

// Its own listeners and alarm, apart from the claimer's, so upstream's changes merge cleanly.
export function registerDeals(): void {
    browser.alarms.onAlarm.addListener((alarm) => {
        if (alarm.name === DEALS_ALARM) void checkDeals();
    });
    browser.runtime.onMessage.addListener((message: unknown, _sender: unknown, sendResponse: (answer?: unknown) => void) => {
        if ((message as { target?: unknown } | null)?.target !== "deals") return;
        void checkDeals().finally(() => sendResponse(true));
        return true;
    });
    browser.notifications.onClicked.addListener((id) => {
        if (!id.startsWith(`${NOTICE_PREFIX}https://`)) return;
        void browser.tabs.create({ url: id.slice(NOTICE_PREFIX.length) });
        void browser.notifications.clear(id);
    });
    keepDealsAlarm().catch((e: unknown) => console.error("Setting the deals alarm failed:", e));
}
