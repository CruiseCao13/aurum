import {chromium,expect,test,webkit,type Page} from '@playwright/test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {bankHeader} from '../src/finance/evidence.ts';

const password='synthetic device password';
const backupPassword='synthetic archive password';
const nav=(page:Page,name:string)=>page.getByRole('navigation').getByRole('link',{name,exact:true}).click();

test('static private workspace reopens, works offline and restores ledger plus originals without an API',async({browserName,baseURL},info)=>{
  test.setTimeout(100_000);
  const root=await mkdtemp(join(tmpdir(),'aurum-static-profile-'));
  const options={viewport:info.project.name==='desktop'?{width:1440,height:900}:{width:390,height:844},
    isMobile:info.project.name!=='desktop',hasTouch:info.project.name!=='desktop',locale:'en-SG'};
  const launch=(folder:string)=>browserName==='webkit'?
    webkit.launchPersistentContext(folder,{...options,executablePath:process.env.WEBKIT_PATH}):
    chromium.launchPersistentContext(folder,{...options,executablePath:process.env.CHROMIUM_PATH});
  const context=await launch(join(root,'saved'));
  try {
    const page=context.pages()[0]??await context.newPage();
    const requests:string[]=[];
    context.on('request',request=>{if(new URL(request.url()).pathname.startsWith('/api/')) requests.push(request.url());});
    await page.goto(baseURL+'/?ledger=local');
    await page.getByLabel('Ledger password',{exact:true}).fill(password);
    await page.getByLabel('Repeat ledger password').fill(password);
    await page.getByRole('button',{name:'Create private ledger'}).click();
    await page.getByRole('button',{name:'Add your first account'}).click();
    const sheet=page.getByRole('dialog');
    await sheet.getByLabel('Account name').fill('Synthetic device account');
    await sheet.getByLabel('Opening balance').fill('20');
    await sheet.getByRole('button',{name:'Save account'}).click();
    await expect(page.locator('.net-number')).toContainText('20.00');

    await nav(page,'Capture');
    await page.getByRole('button',{name:'Manual entry'}).click();
    await sheet.getByRole('button',{name:'Expense',exact:true}).click();
    await sheet.getByLabel('Account',{exact:true}).selectOption({label:'Synthetic device account · SGD'});
    await sheet.getByLabel('Amount',{exact:true}).fill('2');
    await sheet.getByRole('button',{name:'Review entry',exact:true}).click();
    await sheet.getByRole('button',{name:'Confirm',exact:true}).click();
    await expect(page.getByText('Entry posted.',{exact:true})).toBeVisible();

    const posted=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Singapore',dateStyle:'short'}).format(new Date());
    const source=bankHeader+'\nPOSB,device-test,LOCAL-001,'+posted+','+posted+',,SGD,5.21,income,Synthetic file entry,,\n'+
      'POSB,device-test,LOCAL-002,'+posted+','+posted+',,SGD,-2.00,expense,Synthetic overlapping expense,,';
    const doc={name:'local-synthetic.csv',mimeType:'text/csv',buffer:Buffer.from(source)};
    await page.getByLabel('Choose files').setInputFiles(doc);
    await page.getByLabel('Statement account').selectOption({label:'Synthetic device account · SGD'});
    await page.getByRole('button',{name:'Confirm import'}).click();
    await expect(page.getByText('Confirmed statements: 1',{exact:true})).toBeVisible();
    await page.getByLabel('Match to an existing manual entry').selectOption({index:1});
    await page.getByRole('button',{name:'Link to entry'}).click();
    await expect(page.getByText('Ledger updated.',{exact:true})).toBeVisible();
    await nav(page,'Overview');
    await expect(page.locator('.net-number')).toContainText('23.21');
    await nav(page,'Settings');
    await page.getByText('Backup and recovery',{exact:true}).click();
    await page.getByLabel('New backup password').fill(backupPassword);
    const download=page.waitForEvent('download');
    await page.getByRole('button',{name:'Download encrypted backup'}).click();
    const backup=join(root,'backup.aurum');
    await (await download).saveAs(backup);
    await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
    assertNoRequests(requests);
    await context.close();

    const restarted=await launch(join(root,'saved'));
    try {
      await restarted.setOffline(true);
      const offline=restarted.pages()[0]??await restarted.newPage();
      await offline.goto(baseURL+'/?ledger=local');
      await offline.getByLabel('Ledger password',{exact:true}).fill(password);
      await offline.getByRole('button',{name:'Unlock ledger'}).click();
      await expect(offline.locator('.net-number')).toContainText('23.21',{timeout:20_000});
      await nav(offline,'Capture');
      await offline.getByText('local-synthetic.csv',{exact:true}).click();
      const exported=offline.waitForEvent('download');
      await offline.getByRole('button',{name:'Download original'}).click();
      expect(await (await exported).path()).toBeTruthy();
    } finally {await restarted.close();}

    const fresh=await launch(join(root,'fresh'));
    try {
      const offline=fresh.pages()[0]??await fresh.newPage();
      await offline.goto(baseURL+'/?ledger=local');
      await offline.getByLabel('Ledger password',{exact:true}).fill(password);
      await offline.getByLabel('Repeat ledger password').fill(password);
      await offline.getByRole('button',{name:'Create private ledger'}).click();
      await nav(offline,'Settings');
      await offline.getByText('Backup and recovery',{exact:true}).click();
      await offline.getByLabel('Select a local backup').setInputFiles(backup);
      await offline.getByLabel('Backup password',{exact:true}).fill(backupPassword);
      await offline.getByRole('button',{name:'Verify backup'}).click();
      await expect(offline.getByText(/Verified backup.*1 originals/)).toBeVisible();
      await offline.getByLabel('Confirm with ledger password').fill(password);
      await offline.getByRole('button',{name:'Replace and restore'}).click();
      await nav(offline,'Overview');
      await expect(offline.locator('.net-number')).toContainText('23.21');
      await nav(offline,'Capture');
      await offline.getByText('local-synthetic.csv',{exact:true}).click();
      const restored=offline.waitForEvent('download');
      await offline.getByRole('button',{name:'Download original'}).click();
      expect(await (await restored).path()).toBeTruthy();
    } finally {await fresh.close();}
  } finally {await context.close().catch(()=>{});await rm(root,{recursive:true,force:true});}
});

function assertNoRequests(requests:string[]) {expect(requests).toEqual([]);}

test('the statement checker exports only local, reviewable evidence and changes no ledger balance',async({page})=>{
  await page.goto('/?ledger=local');
  await page.getByLabel('Ledger password',{exact:true}).fill(password);
  await page.getByLabel('Repeat ledger password').fill(password);
  await page.getByRole('button',{name:'Create private ledger'}).click();
  await nav(page,'Capture');
  await page.getByText('Verify bank PDFs on this device',{exact:true}).click();
  const files=page.getByLabel('Choose statements for local verification');
  const csv=(id:string)=>bankHeader+'\nPOSB,sample,'+id+',2026-01-01,2026-01-02,,SGD,-10.00,expense,Synthetic same description,,';
  const requests:string[]=[];
  page.on('request',request=>{if(new URL(request.url()).pathname.startsWith('/api/')) requests.push(request.url());});
  await files.setInputFiles([
    {name:'first.csv',mimeType:'text/csv',buffer:Buffer.from(csv('ABC'))},
    {name:'second.csv',mimeType:'text/csv',buffer:Buffer.from(csv('DEF'))},
    {name:'same-original.csv',mimeType:'text/csv',buffer:Buffer.from(csv('ABC'))}
  ]);
  await expect(page.getByText('The same original appears more than once.')).toBeVisible();
  await expect(page.getByText('1 transactions with duplicate candidates')).toBeVisible();
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Download redacted diagnostics'}).click();
  const archive=await download;
  expect(archive.suggestedFilename()).toBe('Aurum-redacted-diagnostics.json');
  const {readFile}=await import('node:fs/promises');
  const text=await readFile((await archive.path())!,'utf8');
  const report=JSON.parse(text);
  expect(report.files[1]).toMatchObject({file:2,entries:{bank:1},duplicateCandidates:1,checks:[{grade:'format'}]});
  expect(report.files[2].duplicateOriginal).toBe(true);
  for(const value of ['first.csv','same-original.csv','2026-01-02','10.00','Synthetic same description','ABC','POSB']) {
    expect(text).not.toContain(value);
  }
  await nav(page,'Overview');
  await expect(page.getByRole('button',{name:'Add your first account'})).toBeVisible();
  assertNoRequests(requests);
});

test('the 2026 statement imports dated history locally and renders a savings rate',async({page})=>{
  await page.goto('/?ledger=local');
  await page.getByLabel('Ledger password',{exact:true}).fill(password);
  await page.getByLabel('Repeat ledger password').fill(password);
  await page.getByRole('button',{name:'Create private ledger'}).click();
  const requests:string[]=[];
  page.on('request',request=>{if(new URL(request.url()).pathname.startsWith('/api/')) requests.push(request.url());});
  await page.getByRole('button',{name:'Add your first account'}).click();
  const sheet=page.getByRole('dialog');
  await sheet.getByLabel('Account name').fill('Synthetic annual account');
  await sheet.getByRole('button',{name:'Save account'}).click();
  await nav(page,'Capture');
  await page.getByRole('button',{name:'Manual entry'}).click();
  await sheet.getByRole('button',{name:'Income',exact:true}).click();
  await sheet.getByLabel('Account',{exact:true}).selectOption({label:'Synthetic annual account · SGD'});
  await sheet.getByLabel('Amount',{exact:true}).fill('3');
  await sheet.getByRole('button',{name:'Review entry',exact:true}).click();
  await sheet.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect(page.getByText('Entry posted.',{exact:true})).toBeVisible();
  await nav(page,'Overview');
  await page.getByRole('button',{name:'Personal statement',exact:true}).click();
  await sheet.getByText('Historical prices and exchange rates',{exact:true}).click();
  const csv='kind,date,item,currency,value,source\nfx,2026-01-01,USD,SGD,1.1330,Synthetic source';
  await sheet.getByLabel('Choose historical values CSV').setInputFiles({name:'dated.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
  await expect(sheet.getByText('1 dated observations')).toBeVisible();
  await sheet.getByRole('button',{name:'Confirm historical data'}).click();
  await expect(sheet.getByText(/Historical prices and rates saved/)).toBeVisible();
  await sheet.getByRole('combobox',{name:'Period',exact:true}).selectOption('2026');
  await sheet.getByRole('button',{name:'Generate statement'}).click();
  await expect(sheet.getByRole('heading',{name:'2026 Annual statement'})).toBeVisible();
  await expect(sheet.getByRole('heading',{name:'Monthly savings rate'})).toBeVisible();
  expect(requests).toEqual([]);
});

test('markets are searchable and saving and removing a listing survives reload',async({page})=>{
  await page.goto('/?ledger=local');
  await page.getByLabel('Ledger password',{exact:true}).fill(password);
  await page.getByLabel('Repeat ledger password').fill(password);
  await page.getByRole('button',{name:'Create private ledger'}).click();
  await nav(page,'Markets');
  await page.getByLabel('Search securities').fill('microsft');
  await page.getByRole('list',{name:'Matching securities'}).getByRole('button',{name:/US\.MSFT.*MICROSOFT/i}).click();
  await expect(page.getByRole('button',{name:'Remove US.MSFT'})).toBeVisible();
  await page.reload();
  await page.getByLabel('Ledger password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Unlock ledger'}).click();
  await page.getByRole('button',{name:'Remove US.MSFT'}).click();
  await expect(page.getByRole('button',{name:'Remove US.MSFT'})).toHaveCount(0);
  await page.reload();
  await page.getByLabel('Ledger password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Unlock ledger'}).click();
  await expect(page.getByText('Save a symbol for quick access to quotes.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Remove US.MSFT'})).toHaveCount(0);
});

test('an unsupported export enters manual mapping locally and remains format-only',async({page})=>{
  await page.goto('/?ledger=local');
  await page.getByLabel('Ledger password',{exact:true}).fill(password);
  await page.getByLabel('Repeat ledger password').fill(password);
  await page.getByRole('button',{name:'Create private ledger'}).click();
  await page.getByRole('button',{name:'Add your first account'}).click();
  const sheet=page.getByRole('dialog');
  await sheet.getByLabel('Account name').fill('Mapped cash');
  await sheet.getByRole('button',{name:'Save account'}).click();
  await nav(page,'Capture');
  const network:string[]=[];
  page.on('request',request=>{if(new URL(request.url()).pathname.startsWith('/api/'))network.push(request.url());});
  await page.getByLabel('Choose files').setInputFiles({name:'unrecognized-export.csv',mimeType:'text/csv',
    buffer:Buffer.from('Date,Amount,Text,Reference\n2026-01-02,12.34,Synthetic cash,TX123')});
  await expect(page.getByText('Files read: 1 · Parsed: 0 · Needs mapping: 1')).toBeVisible();
  await page.getByText('Map fields from this original',{exact:true}).click();
  await page.getByRole('combobox',{name:'Destination account'}).selectOption({label:'Mapped cash'});
  await page.getByLabel('First transaction row').fill('2');
  await page.getByLabel('Description column').fill('3');
  await page.getByLabel('Bank reference column').fill('4');
  await page.getByRole('button',{name:'Preview mapped rows'}).click();
  await expect(page.getByText(/Rows ready for review.*Format only/)).toBeVisible();
  await page.getByRole('button',{name:'Confirm import'}).click();
  await expect(page.getByText('Confirmed statements: 1',{exact:true})).toBeVisible();
  await page.getByText('unrecognized-export.csv',{exact:true}).click();
  await expect(page.getByText('Format only · no balance check',{exact:true})).toBeVisible();
  await expect(page.getByText('Balance reconciled',{exact:true})).toHaveCount(0);
  assertNoRequests(network);
});

test('a reconciled PDF links an existing manual entry before committing',async({page})=>{
  await page.clock.setFixedTime(new Date('2026-11-28T08:00:00Z'));
  await page.goto('/?ledger=local');
  await page.getByLabel('Ledger password',{exact:true}).fill(password);
  await page.getByLabel('Repeat ledger password').fill(password);
  await page.getByRole('button',{name:'Create private ledger'}).click();
  await page.getByRole('button',{name:'Add your first account'}).click();
  const sheet=page.getByRole('dialog');
  await sheet.getByLabel('Account name').fill('Synthetic bank');
  await sheet.getByLabel('Opening balance').fill('10');
  await sheet.getByLabel('Balance date').fill('2026-08-31');
  await sheet.getByRole('button',{name:'Save account'}).click();
  await nav(page,'Capture');
  await page.getByRole('button',{name:'Manual entry'}).click();
  await sheet.getByRole('button',{name:'Expense',exact:true}).click();
  await sheet.getByLabel('Account',{exact:true}).selectOption({label:'Synthetic bank · SGD'});
  await sheet.getByLabel('Amount',{exact:true}).fill('2.50');
  await sheet.getByLabel('Date',{exact:true}).fill('2026-09-19');
  await sheet.getByLabel('Note',{exact:true}).fill('Synthetic manual purchase');
  await sheet.getByRole('button',{name:'Review entry'}).click();
  await sheet.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect(page.getByText('Entry posted.',{exact:true})).toBeVisible();
  await page.getByLabel('Choose files').setInputFiles('tests/fixtures/bank-layout/ocbc-2026-09.pdf');
  await page.getByLabel('Statement account').selectOption({label:'Synthetic bank · SGD'});
  const confirm=page.getByRole('button',{name:'Confirm import',exact:true});
  await confirm.click();
  await expect(page.getByRole('alert')).toContainText('Nothing was posted.');
  await page.getByLabel(/^NETS Purchase · 2026-09-19/).selectOption({label:'Link to existing entry · Synthetic manual purchase'});
  await confirm.click();
  await expect(page.getByText('Confirmed statements: 1',{exact:true})).toBeVisible();
  await page.getByText('ocbc-2026-09.pdf',{exact:true}).click();
  await expect(page.getByText('Balance reconciled',{exact:true})).toBeVisible();
});

test('unlock and import a statement with its payslip, check the opening, then replay without extra income',async({page},info)=>{
  test.setTimeout(65000);
  await page.clock.setFixedTime(new Date('2026-11-28T08:00:00Z'));
  await page.goto('/?ledger=local');
  await page.getByLabel('Ledger password',{exact:true}).fill(password);
  await page.getByLabel('Repeat ledger password').fill(password);
  await page.getByRole('button',{name:'Create private ledger'}).click();
  await page.getByRole('button',{name:'Add your first account'}).click();
  const sheet=page.getByRole('dialog');
  await sheet.getByLabel('Account name').fill('Example Payroll');
  await sheet.getByRole('button',{name:'Save account'}).click();
  await nav(page,'Capture');
  const sent:string[]=[];
  page.on('request',req=>{
    if(req.method()!=='GET'||new URL(req.url()).pathname.startsWith('/api/')) sent.push(req.url());
  });
  const locked='tests/fixtures/autofill/locked-bank.pdf';
  const picker=page.getByLabel('Choose files',{exact:true});
  await picker.setInputFiles(['tests/fixtures/autofill/payroll.pdf',locked]);
  await sheet.getByLabel('PDF password').fill('wrong');
  await sheet.getByRole('button',{name:'Unlock and read'}).click();
  await expect(sheet.getByRole('alert')).toContainText('Incorrect password');
  await sheet.getByLabel('PDF password').fill('test-only-123');
  await sheet.getByRole('button',{name:'Unlock and read'}).click();
  const preview=page.locator('.statement-preview');
  await expect(preview).toContainText('4 transactions');
  await expect(preview).toContainText('451.54');
  await expect(preview).toContainText('374.21');
  const confirm=page.getByRole('button',{name:'Confirm import',exact:true});
  await expect(confirm).toBeDisabled();
  await page.getByLabel('Statement account').selectOption({label:'Example Payroll · SGD'});
  await expect(page.getByLabel('Receiving account').locator('option:checked')).toContainText('Example Payroll');
  const opening=page.getByLabel(/Use the printed opening/);
  await expect(opening).not.toBeChecked();
  await opening.check();
  await preview.getByText('Show more transactions').click();
  await preview.getByText(/Pay items/).click();
  await expect(preview).toContainText('3.25 h');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
  await page.screenshot({path:info.outputPath('autofill-preview.png'),fullPage:true});
  await confirm.click();
  await expect(page.locator('.statement-status')).toContainText('Confirmed statements: 1 · Originals saved: 1');
  await page.getByText('payroll.pdf',{exact:true}).click();
  await expect(page.getByText('Linked to bank payment',{exact:true})).toBeVisible();
  await page.getByText('locked-bank.pdf',{exact:true}).click();
  await expect(page.getByText('Balance reconciled',{exact:true})).toBeVisible();
  await nav(page,'Overview');
  await expect(page.locator('.net-number')).toContainText('451.54');
  await nav(page,'Capture');
  await picker.setInputFiles([locked,'tests/fixtures/autofill/bank.pdf']);
  await sheet.getByRole('button',{name:'Skip this file'}).click();
  await expect(page.getByRole('alert')).toContainText('Skipped this locked PDF');
  await expect(page.getByLabel('Statement account').locator('option:checked')).toContainText('Example Payroll');
  await confirm.click();
  await expect(page.locator('.statement-status')).toContainText('No new ledger entries');
  await picker.setInputFiles('tests/fixtures/autofill/bank.pdf');
  await expect(preview).toContainText('already in the ledger');
  await confirm.click();
  await expect(page.locator('.statement-status')).toContainText('Duplicates or withdrawn: 1');
  await nav(page,'Overview');
  await page.reload();
  await page.getByLabel('Ledger password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Unlock ledger'}).click();
  await expect(page.locator('.net-number')).toContainText('451.54');
  assertNoRequests(sent);
});

test('native CSV with an unstated currency posts only after account selection, leaving other drafts for review',async({page})=>{
  await page.clock.setFixedTime(new Date('2026-11-27T10:00:00Z'));
  await page.goto('/?ledger=local');
  await page.getByLabel('Ledger password',{exact:true}).fill(password);
  await page.getByLabel('Repeat ledger password').fill(password);
  await page.getByRole('button',{name:'Create private ledger'}).click();
  await page.getByRole('button',{name:'Add your first account'}).click();
  const form=page.getByRole('dialog');
  await form.getByLabel('Account name').fill('Daily POSB');
  await form.getByRole('button',{name:'Save account'}).click();
  await nav(page,'Capture');
  const picker=page.getByLabel('Choose files',{exact:true});
  await picker.setInputFiles(['tests/fixtures/monthly/posb.csv','tests/fixtures/monthly/ocbc.csv']);
  const posb=page.locator('.draft-file').filter({hasText:'posb.csv'});
  const ocbc=page.locator('.draft-file').filter({hasText:'ocbc.csv'});
  await expect(posb).toContainText('No currency in the export');
  await expect(page.getByRole('button',{name:'Confirm import',exact:true})).toBeDisabled();
  await posb.getByLabel('Statement account').selectOption({label:'Daily POSB · SGD'});
  await expect(posb).toContainText('3 transactions');
  await page.getByRole('button',{name:'Confirm ready files'}).click();
  await expect(page.locator('.statement-status')).toContainText('Confirmed statements: 1');
  await expect(ocbc).toBeVisible();
  await expect(posb).toHaveCount(0);
  await ocbc.getByRole('button',{name:'Remove',exact:true}).click();
  await picker.setInputFiles('tests/fixtures/monthly/posb.csv');
  await expect(posb.getByLabel('Statement account').locator('option:checked')).toContainText('Daily POSB');
  await page.getByRole('button',{name:'Confirm import',exact:true}).click();
  await expect(page.locator('.statement-status')).toContainText('Duplicates or withdrawn: 1');
  await nav(page,'Overview');
  await expect(page.locator('.net-number')).toContainText('349.35');
});

test('a saved DBS deposit PDF can be re-read, checked and posted once without another file selection',async({page},info)=>{
  test.setTimeout(60000);
  await page.clock.setFixedTime(new Date('2026-12-01T08:00:00Z'));
  await page.goto('/?ledger=local');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.getByLabel('Ledger password',{exact:true}).fill(password);
  await page.getByLabel('Repeat ledger password').fill(password);
  await button('Create private ledger').click();
  await button('Add your first account').click();
  const sheet=page.getByRole('dialog');
  await sheet.getByLabel('Account name').fill('Test deposit');
  await button('Save account').click();
  await nav(page,'Capture');
  const network:string[]=[];
  page.on('request',req=>{if(new URL(req.url()).pathname.startsWith('/api/'))network.push(req.url());});
  const picker=page.getByLabel('Choose files',{exact:true});
  const source='tests/fixtures/dbs-recovery/logo-only.pdf';
  await picker.setInputFiles(source);
  await expect(button('Use DBS / POSB table')).toBeVisible();
  await expect(button('Confirm import')).toHaveCount(0);
  await button('Save originals').click();
  const history=page.locator('summary').filter({hasText:'logo-only.pdf'});
  await expect(history).toContainText('Original saved · not posted');
  await history.click();
  await button('Read saved PDF again').click();
  await expect(button('Use DBS / POSB table')).toBeVisible();
  await expect(button('Save originals')).toBeDisabled();
  await button('Use DBS / POSB table').click();
  await page.getByLabel('Statement account').selectOption({label:'Test deposit · SGD'});
  await page.getByLabel(/Use the printed opening/).check();
  const draft=page.locator('.draft-file');
  await expect(draft).toContainText('223.00');
  await expect(draft).toContainText('3 transactions');
  await expect(draft.getByText('NETS PURCHASE TEST',{exact:true})).toHaveCount(2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
  await draft.screenshot({path:info.outputPath('recovered-dbs.png')});
  await button('Confirm import').click();
  await expect(history).toContainText('Entries posted');
  await nav(page,'Overview');
  await expect(page.locator('.net-number')).toContainText('223.00');
  await nav(page,'Capture');
  await picker.setInputFiles(source);
  await button('Use DBS / POSB table').click();
  await expect(page.getByLabel('Statement account').locator('option:checked')).toContainText('Test deposit');
  await button('Confirm import').click();
  await expect(page.locator('.statement-status')).toContainText('No new ledger entries');
  await expect(history).toHaveCount(1);
  await nav(page,'Overview');
  await expect(page.locator('.net-number')).toContainText('223.00');
  assertNoRequests(network);
});

test('date exception preserves the preview and merchant rules require confirmation',async({page})=>{
  test.setTimeout(60000);
  await page.goto('/?ledger=local');
  await page.getByLabel('Ledger password',{exact:true}).fill(password);
  await page.getByLabel('Repeat ledger password').fill(password);
  await page.getByRole('button',{name:'Create private ledger'}).click();
  await page.getByRole('button',{name:'Add your first account'}).click();
  const form=page.getByRole('dialog');
  await form.getByLabel('Account name').fill('Fictitious savings');
  await form.getByRole('button',{name:'Save account'}).click();
  await nav(page,'Capture');
  const picker=page.getByLabel('Choose files',{exact:true});
  const preview=page.locator('.draft-file');
  await picker.setInputFiles('tests/fixtures/dbs-recovery/bad-date.pdf');
  await expect(preview).toContainText('2 readable rows');
  await expect(preview).toContainText('invalidDocumentDate');
  await preview.locator('input[type=date][name=date]').fill('2024-01-03');
  await preview.getByRole('button',{name:'Check dates and balances'}).click();
  await expect(preview).toContainText('3 transactions');
  await expect(preview).toContainText('Date corrected');
  await picker.setInputFiles('tests/fixtures/dbs-recovery/cutoff.pdf');
  await preview.getByLabel('Statement account').selectOption({label:'Fictitious savings · SGD'});
  const confirm=page.getByRole('button',{name:'Confirm import',exact:true});
  await expect(confirm).toBeDisabled();
  await preview.getByLabel(/Keep the printed date/).check();
  await preview.getByLabel(/Use the printed opening balance/).check();
  await preview.getByText(/Purchase categories/).click();
  await preview.getByRole('combobox',{name:'EXAMPLE STORE · 1',exact:true}).selectOption('dining');
  await expect(confirm).toBeEnabled();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
  await confirm.click();
  await expect(page.locator('.statement-status')).toContainText('Confirmed statements: 1');
  await picker.setInputFiles('tests/fixtures/dbs-recovery/bad-date.pdf');
  await preview.locator('input[type=date][name=date]').fill('2024-01-03');
  await preview.getByRole('button',{name:'Check dates and balances'}).click();
  await preview.getByText(/Purchase categories/).click();
  await expect(preview.getByRole('combobox',{name:'EXAMPLE STORE · 1',exact:true})).toHaveValue('dining');
  await expect(preview).toContainText('Overlapping statement dates');
});

test('batch purchase review edits repeated merchants once and can undo without posting',async({page})=>{
  await page.goto('/?ledger=local');
  await page.getByLabel('Ledger password',{exact:true}).fill(password);
  await page.getByLabel('Repeat ledger password').fill(password);
  await page.getByRole('button',{name:'Create private ledger'}).click();
  await nav(page,'Capture');
  const statement=(day:string)=>({name:'demo-'+day.replaceAll('/','-')+'.csv',mimeType:'text/csv',buffer:Buffer.from(
    'Account details for:,360 Account 000-111111-333\n'+
    'Transaction date,Value date,Description,Withdrawals (SGD),Deposits (SGD)\n'+
    day+','+day+',NETS PURCHASE Example Outlet,1.38,\n'+day+','+day+',NETS PURCHASE Example Canteen,4.30,\n')});
  await page.getByLabel('Choose files',{exact:true}).setInputFiles([statement('01/11/2025'),statement('01/12/2025')]);
  const panel=page.locator('.purchase-review');
  await expect(panel).toHaveCount(1);
  await expect(panel).toContainText('Uncategorised 1 merchant · 2 purchases');
  await panel.getByText(/Purchase categories/).click();
  await panel.getByLabel('Find merchant').fill('outlet');
  await expect(panel.locator('.purchase-group')).toHaveCount(1);
  await panel.getByText(/See entries/).click();
  await expect(panel.locator('li')).toHaveCount(2);
  await expect(panel.locator('li').first()).toContainText('1.38');
  const choice=panel.getByRole('combobox',{name:'EXAMPLE OUTLET · 2'});
  await choice.selectOption('education');
  await panel.getByLabel('Show purchases').selectOption('changed');
  await expect(choice).toHaveValue('education');
  await expect(panel).toContainText('Uncategorised 0 merchants');
  await panel.getByText('Undo edit').click();
  await expect(panel).toContainText('No merchants in this view');
  await panel.getByLabel('Show purchases').selectOption('missing');
  await expect(choice).toHaveValue('');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
});

test('cross-bank candidates show both sides before posting and need explicit pairing',async({page})=>{
  test.setTimeout(90000);
  await page.goto('/?ledger=local');
  await page.getByLabel('Ledger password',{exact:true}).fill(password);
  await page.getByLabel('Repeat ledger password').fill(password);
  await page.getByRole('button',{name:'Create private ledger'}).click();
  const dialog=page.getByRole('dialog');
  for(const account of ['Test sender','Test receiver']) {
    if(account==='Test receiver') await nav(page,'Assets');
    await page.getByRole('button',{name:account==='Test sender'?'Add your first account':'Add account',exact:true}).first().click();
    await dialog.getByLabel('Account name').fill(account);
    await dialog.getByRole('button',{name:'Save account'}).click();
    await expect(dialog).toHaveCount(0);
  }
  await nav(page,'Capture');
  const makeFile=(name:string,rows:string[])=>({name,mimeType:'text/csv',buffer:Buffer.from([bankHeader,...rows].join('\n'))});
  const extra=Array.from({length:16},(_,i)=>'POSB,wallet-a,MISC-'+i+',2025-12-30,2025-12-30,,SGD,-0.01,unknown,TEST EXTRA '+i+',,');
  await page.getByLabel('Choose files',{exact:true}).setInputFiles([
    makeFile('from.csv',[...extra,'POSB,wallet-a,OUT,2025-12-31,2025-12-31,,SGD,-10.00,transfer,FAST TRANSFER OUT,,']),
    makeFile('to.csv',['OCBC,wallet-b,IN,2026-01-02,2026-01-02,,SGD,10.00,transfer,INCOMING TRANSFER,,'])
  ]);
  for(const [file,account] of [['from.csv','Test sender'],['to.csv','Test receiver']]) {
    await page.locator('.draft-file').filter({hasText:file}).getByLabel('Statement account').selectOption({label:account+' · SGD'});
  }
  const hint=page.locator('.transfer-candidates');
  await hint.getByText(/Possible transfers before import/).click();
  await expect(hint).toContainText('Days until receipt · 2');
  await expect(hint).toContainText('Test receiver');
  await expect(hint.getByRole('button')).toHaveCount(0);
  await page.getByRole('button',{name:'Confirm import',exact:true}).click();
  await expect(page.locator('.statement-status')).toContainText('Confirmed statements: 2');
  await page.getByLabel('Review type').selectOption('unknown');
  await expect(page.getByText('Matching entries · 16')).toBeVisible();
  await page.getByLabel('Search date, account or description').fill('EXTRA 13');
  await expect(page.getByText('Matching entries · 1',{exact:true})).toBeVisible();
  await hint.getByText(/Review transfer candidates/).click();
  await hint.getByRole('button',{name:'Confirm this pair'}).click();
  await expect(page.locator('.statement-status')).toContainText('Ledger updated.');
  await expect(hint).toHaveCount(0);
  await page.getByText('Transfer matches',{exact:true}).click();
  await expect(page.getByRole('button',{name:'Undo this match'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
});
