import {test,expect} from '@playwright/test';

test('a CNY wallet retains excluded card payments for review and keeps both independent payments',async({page},info)=>{
  const ios=info.project.name==='ios-bundle';
  const outbound:string[]=[];
  page.on('request',request=>{
    const url=new URL(request.url());
    if(/^https?:$/.test(url.protocol)&&(url.origin!==info.project.use.baseURL||url.pathname.startsWith('/api/'))) outbound.push(url.pathname);
  });
  await page.goto(ios?'/':'/?ledger=local');
  if(ios) await expect(page.locator('meta[name="aurum-build"]')).toHaveAttribute('content','ios-local');
  const pass='synthetic wallet test ledger';
  await page.getByLabel('Ledger password',{exact:true}).fill(pass);
  await page.getByLabel('Repeat ledger password').fill(pass);
  await page.getByRole('button',{name:'Create private ledger'}).click();
  await page.getByRole('button',{name:'Add your first account'}).click();
  const form=page.getByRole('dialog');
  await form.getByLabel('Institution',{exact:true}).selectOption({label:'Alipay'});
  await expect(form.getByLabel('Currency',{exact:true})).toHaveValue('CNY');
  await expect(form.getByLabel('Account type',{exact:true})).toHaveValue('cash');
  await form.getByRole('button',{name:'Save account'}).click();
  await expect(form).toHaveCount(0);
  await page.getByRole('navigation').getByRole('link',{name:'Capture'}).click();
  const choosing=page.waitForEvent('filechooser');
  await page.getByRole('button',{name:'Choose screenshots from Photos'}).click();
  const picker=await choosing;
  expect(picker.isMultiple()).toBe(true);
  await picker.setFiles([]);
  const rows=[
    '支付宝交易记录明细查询','支付宝账号：[synthetic-wallet]',
    '交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注',
    '2025-11-01 10:01:01,餐饮美食,示例,,商品,支出,12.10,余额,交易成功,EXAMPLE001,,',
    '2025-11-01 10:02:01,餐饮美食,示例,,商品,支出,12.10,余额,交易成功,EXAMPLE002,,',
    '2025-11-01 11:00:01,餐饮美食,示例,,商品,支出,12.10,银行卡,交易成功,EXAMPLE003,,'
  ];
  await page.getByLabel('Choose files',{exact:true}).setInputFiles({
    name:'synthetic.csv',mimeType:'text/csv',buffer:Buffer.from(rows.join('\n'))
  });
  const held=page.getByText('Alipay · 1 rows held outside the ledger',{exact:true});
  await expect(held).toBeVisible();
  await page.getByLabel('Statement account').selectOption({label:'Alipay · CNY'});
  await page.getByRole('button',{name:'Confirm import',exact:true}).click();
  await expect(page.locator('.statement-status')).toContainText('Confirmed statements: 1',{timeout:15000});
  await page.getByText('Entries posted',{exact:true}).click();
  await expect(page.getByText('2 extracted transaction rows',{exact:true})).toBeVisible();
  await held.click();
  await expect(page.getByText(/Check the funding account or card statement/)).toBeVisible();
  await page.getByRole('navigation').getByRole('link',{name:'Overview'}).click();
  await expect(page.locator('.net-number')).toContainText('Incomplete');
  await page.getByRole('button',{name:'Personal statement',exact:true}).click();
  const sheet=page.getByRole('dialog');
  await sheet.getByRole('combobox',{name:'Period'}).selectOption('2025');
  await sheet.getByRole('button',{name:'Generate statement'}).click();
  await sheet.getByText('Monthly savings goal',{exact:true}).click();
  await sheet.getByRole('combobox',{name:'Goal currency'}).selectOption('CNY');
  await sheet.getByLabel('Effective month').fill('2025-11');
  await sheet.getByLabel('Monthly target').fill('100.00');
  await sheet.getByRole('button',{name:'Save goal'}).click();
  await expect(sheet.getByText('Monthly goal saved.')).toBeVisible();
  await expect(sheet.getByText(/Goal .*100.00.*24.20%/)).toBeVisible();
  expect(outbound).toEqual([]);
});
