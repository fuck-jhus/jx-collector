// IsThereAnyDeal's API (docs.isthereanydeal.com): prices and historical lows across stores.
const API_URL = "https://api.isthereanydeal.com";
const TIMEOUT_MS = 20_000;
// One prices request takes a limited list of games.
export const MAX_WATCHED = 200;

export type DealsProblem = "key" | "limit" | "network" | "answer";

export class DealsError extends Error {
    constructor(readonly problem: DealsProblem, message: string) {
        super(message);
    }
}

export interface Money { amount: number; amountInt: number; currency: string }
export interface GameMatch { id: string; title: string }
export interface Offer { shop: string; price: Money; regular: Money; cut: number; url: string }
export interface GamePrices { id: string; low: Money | null; offers: Offer[] }
export interface ListedDeal extends GameMatch { low: Money | null; offer: Offer }

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

function readMoney(value: unknown): Money | null {
    if (!isObject(value)) return null;
    const { amount, amountInt, currency } = value;
    return typeof amount === "number" && typeof amountInt === "number" && typeof currency === "string"
        ? { amount, amountInt, currency } : null;
}

// The link is opened by a click, so only https counts.
function readOffer(value: unknown): Offer | null {
    if (!isObject(value) || !isObject(value.shop)) return null;
    const price = readMoney(value.price);
    const regular = readMoney(value.regular);
    const { cut, url } = value;
    if (!price || !regular || typeof value.shop.name !== "string" || typeof cut !== "number") return null;
    if (typeof url !== "string" || !url.startsWith("https://")) return null;
    return { shop: value.shop.name, price, regular, cut, url };
}

function readMatch(value: unknown): GameMatch | null {
    return isObject(value) && typeof value.id === "string" && typeof value.title === "string"
        ? { id: value.id, title: value.title } : null;
}

const present = <T>(value: T | null): value is T => value !== null;

export function parsePrices(json: unknown): GamePrices[] {
    if (!Array.isArray(json)) throw new DealsError("answer", "prices: not a list");
    return json.filter(isObject).filter((game) => typeof game.id === "string").map((game) => ({
        id: game.id as string,
        low: isObject(game.historyLow) ? readMoney(game.historyLow.all) : null,
        offers: Array.isArray(game.deals) ? game.deals.map(readOffer).filter(present) : [],
    }));
}

export function parseDeals(json: unknown): ListedDeal[] {
    if (!isObject(json) || !Array.isArray(json.list)) throw new DealsError("answer", "deals: no list");
    return json.list.map((entry): ListedDeal | null => {
        const match = readMatch(entry);
        const deal = isObject(entry) ? entry.deal : null;
        const offer = readOffer(deal);
        return match && offer ? { ...match, offer, low: isObject(deal) ? readMoney(deal.historyLow) : null } : null;
    }).filter(present);
}

export function parseMatches(json: unknown): GameMatch[] {
    if (!Array.isArray(json)) throw new DealsError("answer", "search: not a list");
    return json.map(readMatch).filter(present);
}

async function request(path: string, key: string, params: Record<string, string>, body?: unknown): Promise<unknown> {
    let response: Response;
    try {
        response = await fetch(`${API_URL}${path}?${new URLSearchParams(params)}`, {
            // A header keeps the key out of addresses, which end up in logs.
            headers: { "ITAD-API-Key": key, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
            method: body === undefined ? "GET" : "POST",
            body: body === undefined ? undefined : JSON.stringify(body),
            credentials: "omit",
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
    } catch (e) {
        throw new DealsError("network", e instanceof Error ? e.message : String(e));
    }
    if (response.status === 401 || response.status === 403) throw new DealsError("key", `HTTP ${response.status}`);
    if (response.status === 429) throw new DealsError("limit", "HTTP 429");
    if (!response.ok) throw new DealsError("network", `HTTP ${response.status}`);
    try {
        return await response.json();
    } catch {
        throw new DealsError("answer", "not JSON");
    }
}

export async function searchGames(key: string, title: string): Promise<GameMatch[]> {
    return parseMatches(await request("/games/search/v1", key, { title, results: "8" }));
}

export async function loadPrices(key: string, country: string, ids: readonly string[]): Promise<GamePrices[]> {
    return parsePrices(await request("/games/prices/v3", key, { country }, ids.slice(0, MAX_WATCHED)));
}

export async function loadDeals(key: string, country: string): Promise<ListedDeal[]> {
    return parseDeals(await request("/deals/v2", key, { country, limit: "200" }));
}
