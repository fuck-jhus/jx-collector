// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { getStorageItem, setStorageItem } from '../hooks/useStorage';
import {
  checkDeals, DEALS_KEY_KEY, DEALS_SNAPSHOT_KEY, DEALS_WATCH_KEY, DealsSnapshot, DEFAULT_RULES, meetsRules, topDeals, watchedDeals,
} from './deals';
import { DealsError, parseDeals, parsePrices } from './dealsApi';

const usd = (amount: number) => ({ amount, amountInt: Math.round(amount * 100), currency: 'USD' });
const offer = (shop: string, price: number, cut: number) =>
  ({ shop: { id: 1, name: shop }, price: usd(price), regular: usd(20), cut, url: `https://itad.link/${shop}/` });
const prices = (low: number, ...deals: unknown[]) => [{ id: 'g1', historyLow: { all: usd(low) }, deals }];
const game = { id: 'g1', title: 'Hades', maxPrice: null };

describe('reading IsThereAnyDeal', () => {
  it('drops offers it cannot read and links that are not https', () => {
    const [read] = parsePrices(prices(5, offer('Steam', 5, 75), { shop: null }, { ...offer('GOG', 1, 95), url: 'javascript:alert(1)' }));
    expect(read.offers.map((entry) => entry.shop)).toEqual(['Steam']);
  });

  it('says so when the answer has another shape', () => {
    expect(() => parsePrices({ error: 'x' })).toThrow(DealsError);
    expect(() => parseDeals([])).toThrow(DealsError);
  });
});

describe('rules', () => {
  const read = (low: number, ...deals: unknown[]) => parsePrices(prices(low, ...deals));

  it('takes the cheapest offer among the user\'s stores', () => {
    const found = read(1, offer('Steam', 8, 60), offer('Epic Game Store', 7, 65), offer('Humble Store', 4, 80));
    expect(watchedDeals([game], found, DEFAULT_RULES)[0].offer.shop).toBe('Epic Game Store');
    expect(watchedDeals([game], found, { ...DEFAULT_RULES, ownStoresOnly: false })[0].offer.shop).toBe('Humble Store');
  });

  it('matches by discount or historical low, within the price limit', () => {
    const [low] = watchedDeals([game], read(14, offer('Steam', 14, 30)), DEFAULT_RULES);
    expect(low).toMatchObject({ isLow: true, matches: true });
    expect(meetsRules(low.offer, false, DEFAULT_RULES)).toBe(false);
    expect(meetsRules(low.offer, true, { ...DEFAULT_RULES, atLow: false })).toBe(false);
    expect(meetsRules(low.offer, true, DEFAULT_RULES, 10)).toBe(false);
  });

  it('never matches a game at full price, even if that is its low', () => {
    expect(watchedDeals([game], read(20, offer('Steam', 20, 0)), DEFAULT_RULES)[0].matches).toBe(false);
  });

  it('lists only matching deals', () => {
    const entry = (id: string, shop: string, cut: number) => ({ id, title: id, deal: { ...offer(shop, 5, cut), historyLow: usd(1) } });
    const listed = parseDeals({ list: [entry('a', 'Steam', 80), entry('b', 'Steam', 10), entry('c', 'Fanatical', 90)] });
    expect(topDeals(listed, DEFAULT_RULES).map((deal) => deal.id)).toEqual(['a']);
  });
});

describe('checkDeals', () => {
  let current: unknown[];
  const notices: string[] = [];
  const fetchMock = vi.fn(async (url: string) =>
    new Response(JSON.stringify(url.includes('/deals/') ? { list: [] } : current)));

  beforeEach(async () => {
    fakeBrowser.reset();
    notices.length = 0;
    fetchMock.mockClear();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(fakeBrowser.runtime, 'getURL' as never).mockReturnValue('icon' as never);
    vi.spyOn(fakeBrowser.notifications, 'create').mockImplementation((async (_id: string, o: { title: string }) => { notices.push(o.title); }) as never);
    await setStorageItem(DEALS_KEY_KEY, 'secret');
    await setStorageItem(DEALS_WATCH_KEY, [game]);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('tells an offer once, again when it gets cheaper, and anew at the next sale', async () => {
    const steps: Array<[price: number, cut: number, told: number]> =
      [[8, 60, 1], [8, 60, 1], [6, 70, 2], [8, 60, 2], [20, 0, 2], [8, 60, 3]];
    for (const [price, cut, told] of steps) {
      current = prices(1, offer('Steam', price, cut));
      await checkDeals();
      expect(notices).toHaveLength(told);
    }
  });

  it('asks for Guatemala and keeps the key out of the address', async () => {
    current = prices(1, offer('Steam', 8, 60));
    await checkDeals();
    for (const [url] of fetchMock.mock.calls) {
      expect(url).toContain('country=GT');
      expect(url).not.toContain('secret');
    }
  });

  it('asks nothing without a key', async () => {
    await setStorageItem(DEALS_KEY_KEY, '');
    await checkDeals();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the last prices and names the problem when the key is refused', async () => {
    current = prices(1, offer('Steam', 8, 60));
    await checkDeals();
    fetchMock.mockResolvedValueOnce(new Response('', { status: 403 }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await checkDeals();
    const snapshot = await getStorageItem<DealsSnapshot>(DEALS_SNAPSHOT_KEY);
    expect(snapshot?.problem).toBe('key');
    expect(snapshot?.watched).toHaveLength(1);
  });
});
