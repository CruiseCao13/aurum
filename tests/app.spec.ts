import {expect,test,type Page} from '@playwright/test';

async function enter(page: Page) {
  await page.goto('/');
  await page.getByRole('button',{name:'Enter demo'}).click();
  await expect(page.getByRole('heading',{name:'Overview',exact:true})).toBeVisible();
}
const go = (page: Page, name: string) => page.getByRole('navigation').getByRole('link',{name,exact:true}).click();

test('navigation, chart drill-down, keyboard and privacy', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror',error => errors.push(error.message));
  await enter(page);
  await expect(page.locator('.net-number')).toHaveText(/SGD\s+132,460/);
  await page.getByRole('button',{name:'View trend details'}).click();
  const chart = page.getByRole('dialog');
  await chart.getByRole('button',{name:'1Y'}).click();
  const slider = chart.getByRole('slider');
  await slider.focus();
  await slider.press('ArrowLeft');
  await expect(slider).not.toHaveValue('0');
  await chart.getByRole('button',{name:'Close'}).click();
  await page.getByRole('button',{name:'Hide balances'}).click();
  await expect(page.locator('.net-number')).toHaveText('••••');
  await expect(page.locator('.chart svg')).toHaveCount(0);
  await go(page,'Markets');
  await expect(page.getByText('No market connection')).toBeVisible();
  await expect(page.getByText(/18,600/)).toHaveCount(0);
  await go(page,'Settings');
  await page.getByRole('button',{name:'Exit demo'}).click();
  await expect(page.getByRole('button',{name:'Enter demo'})).toBeVisible();
  expect(errors).toEqual([]);
});

test('persisted locale, currency and system theme work across reload', async ({page}) => {
  await enter(page);
  await go(page,'Settings');
  await page.getByLabel('Theme',{exact:true}).selectOption('aurum');
  await page.getByLabel('Base currency').selectOption('USD');
  await page.getByLabel('Language').selectOption('zh');
  await expect(page.getByRole('heading',{name:'设置',exact:true})).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme','aurum');
  await expect(page.getByLabel('基准币种')).toHaveValue('USD');
  await go(page,'总览');
  await expect(page.locator('.net-number')).toHaveText(/USD\s+98,851/);
  await go(page,'设置');
  await page.getByLabel('主题',{exact:true}).selectOption('system');
  await page.emulateMedia({colorScheme:'dark'});
  await expect(page.locator('html')).toHaveCSS('color-scheme','dark');
});

test('account create, edit, search and archive persist', async ({page}) => {
  await enter(page);
  await go(page,'Assets');
  await page.getByRole('button',{name:'Add account'}).click();
  await page.getByLabel('Account name').fill('Synthetic wallet');
  await page.getByLabel('Account type').last().selectOption('cash');
  await page.getByLabel('Opening balance').fill('21.15');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('21.15');
  await page.getByRole('button',{name:'Edit account'}).click();
  await page.getByLabel('Account name').fill('Renamed synthetic wallet');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await page.getByRole('button',{name:'Close'}).click();
  await page.reload();
  await page.getByRole('textbox',{name:'Search accounts'}).fill('Renamed');
  await page.getByRole('button',{name:/Renamed synthetic wallet/}).click();
  await page.getByRole('button',{name:'Archive account'}).click();
  await page.getByRole('button',{name:'Archive account'}).click();
  await expect(page.getByText('No matching accounts')).toBeVisible();
  await expect(page.getByText(/Account archived/)).toBeVisible();
});

test('capture preview, accounting, duplicate guard and undo', async ({page}) => {
  await enter(page);
  await go(page,'Capture');
  await page.getByLabel('Account',{exact:true}).selectOption('everyday');
  await page.getByLabel('Amount').fill('1.001');
  await page.getByRole('button',{name:'Review entry'}).click();
  await expect(page.getByRole('alert')).toContainText('two decimal places');
  await page.getByLabel('Amount').fill('123.45');
  await page.getByLabel('Note').fill('Synthetic extra income');
  await page.getByRole('button',{name:'Review entry'}).click();
  const review = page.getByRole('dialog');
  await expect(review).toContainText('123.45');
  await review.getByRole('button',{name:'Confirm and post'}).click();
  await expect(page.getByRole('status')).toContainText('Entry posted');
  await page.getByRole('button',{name:'Review entry'}).click();
  await expect(page.getByRole('alert')).toContainText('matching entry');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(page.getByRole('status')).toContainText('Entry reversed');
  await go(page,'Overview');
  await expect(page.locator('.net-number')).toHaveText(/SGD\s+132,460/);
});

test('PWA caches the production shell for offline reload', async ({page,context}) => {
  await enter(page);
  await page.evaluate(async () => {await navigator.serviceWorker.ready;});
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('status')).toContainText('Offline');
  await go(page,'Assets');
  await expect(page.getByRole('button',{name:/Everyday account/})).toBeVisible();
});

test('corrupt data is reported and preserved', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('aurum.v1','{corrupt'));
  await enter(page);
  await expect(page.getByRole('alert')).toContainText('could not be read');
  await page.getByRole('button',{name:'Hide balances'}).click();
  expect(await page.evaluate(() => localStorage.getItem('aurum.v1'))).toBe('{corrupt');
});

test('partial receivable repayment moves value to cash and keeps net worth steady', async ({page}) => {
  await enter(page);
  await go(page,'Capture');
  await page.getByLabel('Entry type').selectOption('repayment');
  await page.getByLabel('Account',{exact:true}).selectOption('receivable');
  await page.getByLabel('Destination account').selectOption('everyday');
  await page.getByLabel('Amount').fill('100.00');
  await page.getByRole('button',{name:'Review entry'}).click();
  await expect(page.getByRole('dialog').getByText(/100\.00/)).toHaveCount(2);
  await page.getByRole('button',{name:'Confirm and post'}).click();
  await go(page,'Overview');
  await expect(page.locator('.net-number')).toHaveText(/SGD\s+132,460/);
  await expect(page.locator('.hero-side')).toContainText(/SGD\s+72,570/);
  await go(page,'Assets');
  await expect(page.getByRole('button',{name:/Shared trip reimbursement/})).toContainText(/1,720\.00/);
});

test('narrow and tablet layouts reflow at increased font size', async ({page}) => {
  await enter(page);
  for (const width of [320,768]) {
    await page.setViewportSize({width,height:900});
    await page.addStyleTag({content:'html { font-size: 125% !important; }'});
    for (const name of ['Overview','Assets','Capture','Markets','Settings']) {
      await go(page,name);
      await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
  }
});
