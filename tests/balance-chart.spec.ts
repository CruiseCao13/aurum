import {expect,test,type Page} from '@playwright/test';

const pass='synthetic chart test ledger';
const nav=(page:Page,name:string)=>page.getByRole('navigation').getByRole('link',{name,exact:true}).click();

async function start(page:Page,opening?:string) {
  await page.goto('/?ledger=local');
  await page.getByLabel('Ledger password',{exact:true}).fill(pass);
  await page.getByLabel('Repeat ledger password').fill(pass);
  await page.getByRole('button',{name:'Create private ledger'}).click();
  await page.getByRole('button',{name:'Add your first account'}).click();
  const form=page.getByRole('dialog');
  await form.getByLabel('Account name').fill('Example Savings');
  if(opening) await form.getByLabel('Opening balance').fill(opening);
  await form.getByRole('button',{name:'Save account'}).click();
  await expect(form).toHaveCount(0);
  return page.locator('.private-wealth-chart');
}

async function spend(page:Page) {
  await nav(page,'Capture');
  await page.getByRole('button',{name:'Manual entry'}).click();
  const form=page.getByRole('dialog');
  await form.getByLabel('Amount',{exact:true}).fill('12.75');
  await form.getByRole('button',{name:'Review entry',exact:true}).click();
  await form.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect(page.getByText('Entry posted.',{exact:true})).toBeVisible();
  await nav(page,'Overview');
}

test('a reconciled historical PDF shows an account curve even when net worth is incomplete',async({page},info)=>{
  const graph=await start(page);
  await expect(graph).toContainText('No posted balance');
  await nav(page,'Capture');
  await page.getByLabel('Choose files',{exact:true}).setInputFiles('tests/fixtures/dbs-recovery/payroll-deposits.pdf');
  const preview=page.locator('.draft-file');
  await preview.getByLabel('Statement account').selectOption({label:'Example Savings · SGD'});
  await preview.getByLabel(/Use the printed opening balance/).check();
  await page.getByRole('button',{name:'Confirm import',exact:true}).click();
  await expect(page.locator('.statement-status')).toContainText('Confirmed statements: 1',{timeout:15000});
  await nav(page,'Overview');
  await expect(page.locator('.net-number')).toContainText('Incomplete');
  await expect(graph).toHaveAttribute('data-series','balance');
  await expect(graph.locator('.wealth-line')).toBeVisible();
  await expect(graph.locator('.wealth-chart-label strong')).toContainText('2,798.50');
  await expect(graph.locator('.wealth-chart-label time')).toHaveAttribute('datetime','2025-07-31');
  await graph.getByRole('button',{name:'ALL',exact:true}).click();
  const slider=graph.getByRole('slider');
  await slider.press('Home');
  await expect(slider).toHaveAttribute('aria-valuetext',/800\.00/);
  await slider.press('End');
  await expect(slider).toHaveAttribute('aria-valuetext',/2,798\.50/);
  await slider.blur();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
  await graph.screenshot({path:info.outputPath('synthetic-balance.png')});
  const selector=graph.getByLabel('Trend source');
  await selector.selectOption('net');
  await expect(graph).toContainText('Net worth is incomplete');
  await selector.selectOption({index:1});
  await expect(graph.locator('.wealth-line')).toBeVisible();
  await page.getByRole('button',{name:'Hide amounts'}).click();
  await expect(graph).toHaveCount(0);
  await page.getByRole('button',{name:'Show amounts'}).click();
  await page.reload();
  await page.getByLabel('Ledger password',{exact:true}).fill(pass);
  await page.getByRole('button',{name:'Unlock ledger'}).click();
  await expect(graph.locator('.wealth-chart-label strong')).toContainText('2,798.50');
  await expect(graph.locator('.wealth-line')).toBeVisible();
  await spend(page);
  await expect(graph).toContainText('unreconciled');
  await expect(graph.locator('.wealth-chart-label strong')).toContainText('2,785.75');
  await expect(graph.locator('.wealth-change')).toHaveCount(0);
  await expect(graph.locator('.wealth-line')).toBeVisible();
});

test('a single point becomes a same-day balance curve after manual input',async({page})=>{
  const graph=await start(page,'150');
  await expect(graph).toContainText('One recorded balance');
  await expect(graph.locator('circle')).toHaveCount(1);
  await expect(graph.locator('.wealth-line')).toHaveCount(0);
  await spend(page);
  await expect(graph).toContainText('posting order');
  await expect(graph.locator('.wealth-line')).toBeVisible();
  await expect(graph.locator('.wealth-chart-label strong')).toContainText('137.25');
  await graph.getByRole('slider').press('Home');
  await expect(graph.locator('.wealth-chart-label strong')).toContainText('150.00');
  await graph.getByRole('slider').press('End');
  await expect(graph.locator('.wealth-change')).toContainText('12.75');
});
