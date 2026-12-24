import { expect, it } from 'vitest';
import { By } from 'selenium-webdriver';
import {
  backgroundCrashes, FIREFOX_BUILD, firefoxExtensionErrors, firefoxStorage, openFirefoxExtensionPage, setFirefoxStorage, startFirefox,
} from './browsers';

// The narrowest and widest common phones, as Firefox for Android shows the popup: a page of its own.
const PHONES = [{ width: 360, height: 740 }, { width: 430, height: 932 }];
const TABS = ['Settings', 'Free Games', 'Ofertas', 'Claimed'];

it('fits a phone and may show notices in Firefox', async () => {
  const driver = await startFirefox();
  try {
    const startedAt = Date.now();
    await driver.installAddon(FIREFOX_BUILD, true);
    await driver.sleep(3000);
    await openFirefoxExtensionPage(driver, 'popup.html');
    const usd = (amount: number) => ({ amount, amountInt: Math.round(amount * 100), currency: 'USD' });
    const deal = {
      id: 'g1', title: 'A game with quite a long name: Definitive Collector Edition', isLow: true, matches: true,
      offer: { shop: 'Steam', price: usd(6.24), regular: usd(24.99), cut: 75, url: 'https://itad.link/x/' },
    };
    await setFirefoxStorage(driver, {
      dealsApiKey: 'test', dealsWatch: [{ id: 'g1', title: deal.title, maxPrice: 10 }],
      dealsSnapshot: { checkedAt: new Date().toISOString(), watched: [deal], top: [deal], problem: null },
    });
    for (const phone of PHONES) {
      // In a frame, since a desktop Firefox window can't get as narrow as a phone.
      await driver.executeScript(`
        document.body.replaceChildren(Object.assign(document.createElement('iframe'), { src: 'popup.html' }));
        document.querySelector('iframe').style.cssText = 'border:0;width:${phone.width}px;height:${phone.height}px';`);
      await driver.sleep(1000);
      await driver.switchTo().frame(0);
      // main.tsx adds it on Android.
      await driver.executeScript("document.documentElement.classList.add('android')");
      for (const tab of TABS) {
        await driver.findElement(By.xpath(`//nav//button[starts-with(normalize-space(.),'${tab}')]`)).click();
        await driver.sleep(400);
        const seen = await driver.executeScript('return [innerWidth, document.documentElement.scrollWidth]') as [number, number];
        expect(seen[0], tab).toBe(phone.width);
        expect(seen[1], `${tab} at ${phone.width} px`).toBeLessThanOrEqual(phone.width);
      }
      await driver.switchTo().defaultContent();
    }
    const shown = await driver.executeAsyncScript(`
      const done = arguments[arguments.length - 1];
      browser.notifications.create('jx-test', { type: 'basic', title: 'JX', message: 'x', iconUrl: browser.runtime.getURL('icon/128.png') })
        .then(() => browser.notifications.getAll()).then((all) => done(Object.keys(all)), (error) => done(String(error)));`);
    expect(shown).toEqual(['jx-test']);
    const { activityLog } = await firefoxStorage(driver, ['activityLog']);
    expect(await firefoxExtensionErrors(driver, startedAt)).toEqual([]);
    expect(backgroundCrashes(activityLog)).toEqual([]);
  } finally {
    await driver.quit();
  }
});
