// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';

vi.unmock('@/entrypoints/utils/storeModes.ts');

import { background } from '../background';
import { Platforms } from '../enums/platforms';
import { setStorageItem } from '../hooks/useStorage';
import { FreeGame } from '../types/freeGame';
import { STORE_MODES_KEY, storeMode } from '../utils/storeModes';

const game = (platform: Platforms, link: string) => ({ title: link, platform, link, img: '', description: '' }) as unknown as FreeGame;
const steam = game(Platforms.Steam, 'https://store.steampowered.com/app/1/');
const gog = game(Platforms.GOG, 'https://www.gog.com/game/1');
const epic = game(Platforms.Epic, 'https://store.epicgames.com/p/one');

function runnerWithTabs() {
  const runner = Object.create(background);
  const opened: string[] = [];
  runner.pickQueue = Promise.resolve();
  runner.wait = async () => {};
  runner.openClaimTab = async (g: FreeGame) => { opened.push(g.link); return undefined; };
  runner.readGrantedAccess = async () => new Set(['gog', 'indieGala']);
  return { runner, opened };
}

describe('store modes', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.permissions, 'contains').mockResolvedValue(true as never);
  });

  it('claims only on Epic until told otherwise, and never on a value it cannot read', () => {
    for (const stored of [null, undefined, 'auto', {}, { Steam: true }]) {
      expect(storeMode(stored, Platforms.Epic)).toBe('auto');
      for (const platform of [Platforms.Steam, Platforms.GOG, Platforms.IndieGala, Platforms.PrimeGaming]) {
        expect(storeMode(stored, platform)).toBe('notify');
      }
    }
  });

  it('opens no claim tab for a store that only notifies', async () => {
    const { runner, opened } = runnerWithTabs();
    await runner.claimGames([steam, gog, epic]);
    expect(opened).toEqual([epic.link]);
  });

  it('refuses a game picked by message too', async () => {
    const { runner, opened } = runnerWithTabs();
    await setStorageItem('steamGames', [steam]);
    await runner.claimPickedGame({ platform: Platforms.Steam, link: steam.link });
    expect(opened).toEqual([]);
  });

  it('claims on a store switched to automatic, and stops on Epic switched to notify', async () => {
    const { runner, opened } = runnerWithTabs();
    await setStorageItem(STORE_MODES_KEY, { [Platforms.Steam]: 'auto', [Platforms.Epic]: 'notify' });
    await runner.claimGames([steam, epic]);
    expect(opened).toEqual([steam.link]);
  });

  it('tells each store check whether it may claim', async () => {
    const { runner } = runnerWithTabs();
    const asked: Record<string, boolean> = {};
    runner.getEpicGamesList = async (may: boolean) => { asked.epic = may; };
    runner.getSteamGamesList = async (may: boolean) => { asked.steam = may; };
    runner.checkGog = async (_force: boolean, may: boolean) => { asked.gog = may; };
    runner.checkIndieGalaWheel = async (may: boolean) => { asked.wheel = may; };
    runner.getIndieGalaGamesList = async (may: boolean) => { asked.indieGala = may; };
    runner.checkPrimeGaming = async (_on: boolean, _force: boolean, may: boolean) => { asked.prime = may; };
    runner.runOutcomes = [];
    runner.storeChecksThisRun = 0;
    await setStorageItem('gogCheck', true);
    await setStorageItem('indieGalaCheck', true);
    await setStorageItem('indieGalaWheelCheck', true);

    await runner.runFreeGamesChecks(true);

    expect(asked).toEqual({ epic: true, steam: false, gog: false, wheel: false, indieGala: false, prime: false });
  });
});
