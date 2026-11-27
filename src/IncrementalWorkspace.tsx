import {PrivateWealthChart} from './PrivateWealthChart.tsx';
import {PrivateBackupPanel} from './PrivateBackupPanel.tsx';
import {useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {ArrowRight,ChartNoAxesCombined,CirclePlus,Layers3,Settings2,Wallet} from 'lucide-react';
import {ReportPanel,TransactionPanel} from './FinancialReadPanels.tsx';
import {UnifiedImportPanel} from './UnifiedImportPanel.tsx';
import {QuotePanel} from './QuotePanel.tsx';
import {BrandIcon} from './Brand.tsx';
import {asDecimal,currencies,parseAmount,singaporeDate,type Currency} from './core.ts';
import {type JournalAccount,type JournalEvent,reversal,systemAccount} from './finance/journal.ts';
import {valueOn} from './finance/operations.ts';
import type {LedgerCommand,LedgerPage,LedgerView} from './finance/incremental.ts';
import {ledgerHttp,LedgerHttpError} from './incremental-client.ts';
import {copy,type Key} from './labels.ts';
import type {Language,Theme} from './store.ts';

const ledger=ledgerHttp();
const tabs={overview:Layers3,assets:Wallet,capture:CirclePlus,markets:ChartNoAxesCombined,settings:Settings2};
type Tab=keyof typeof tabs;
const currentTab=():Tab=>Object.hasOwn(tabs,location.hash.slice(1))?location.hash.slice(1) as Tab:'overview';
function currentMonth() {return singaporeDate().slice(0,7);}
function money(units:bigint,currency:Currency,numbers:Intl.NumberFormat) {
  const [whole,fraction]=asDecimal(units).replace(/^-/,'').split('.');
  return (units<0n?'−':'')+currency+' '+numbers.format(BigInt(whole))+'.'+fraction;
}
function note(data:FormData,key:string){return String(data.get(key)??'').trim();}
function owned(id:string,label:string,currency:Currency):JournalAccount {
  return {id,label,currency,role:'asset',ownership:{registration:[],beneficial:'personal',ppm:1_000_000,scope:'included',purpose:'cash'}};
}

export function IncrementalWorkspace() {
  const [tab,setTab]=useState(currentTab);
  const [showReports,setShowReports]=useState(false);
  const [showTransactions,setShowTransactions]=useState(false);
  const [showImport,setShowImport]=useState(false);
  const [view,setView]=useState<LedgerView|null>(null);
  const [language,setLanguage]=useState<Language>('system');
  const [theme,setTheme]=useState<Theme>('system');
  const [currency,setCurrency]=useState<Currency>('SGD');
  const [masked,setMasked]=useState(false);
  const [statement,setStatement]=useState<LedgerPage|null>(null);
  const [account,setAccount]=useState('');
  const [captureReset,setCaptureReset]=useState(0);
  const [captureType,setCaptureType]=useState<'income'|'expense'|'transfer'>('income');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState<Key|null>(null);
  const [pending,setPending]=useState(false);
  const [proposal,setProposal]=useState<{command:LedgerCommand;id:string;label:string}|null>(null);
  const [needsSync,setNeedsSync]=useState(false);
  const busy=useRef(false);
  const activityTicket=useRef(0);
  const dialog=useRef<HTMLDialogElement>(null);
  const zh=language==='zh'||language==='system'&&navigator.language.startsWith('zh');
  const t=(key:Key)=>copy[key][zh?1:0];
  const tr=(en:string,han:string)=>zh?han:en;
  const date=singaporeDate();
  const locale=zh?'zh-SG':'en-SG';
  const numbers=useMemo(()=>new Intl.NumberFormat(locale),[locale]);
  const dates=useMemo(()=>new Intl.DateTimeFormat(locale,{timeZone:'UTC',dateStyle:'medium'}),[locale]);
  const month=useMemo(()=>new Intl.DateTimeFormat(locale,{timeZone:'UTC',month:'long'}),[locale]);
  const format=(amount:bigint,code:Currency)=>masked?'••••':money(amount,code,numbers);
  const chart=view?.chart??[];
  const wallets=chart.filter(item=>item.role==='asset'||item.role==='liability');
  const cash=chart.filter(item=>item.role==='asset'&&item.ownership?.purpose==='cash');
  const balances=new Map(chart.map(item=>[item.id,0n]));
  for(const row of view?.balances??[]) balances.set(row.account,BigInt(row.units));
  const total=view?valueOn({version:2,accounts:chart,events:[]},date,currency,{quote:()=>undefined},balances).total:null;
  const display=(item:JournalAccount)=>format((balances.get(item.id)??0n)*(item.role==='liability'?-1n:1n),item.currency);
  useEffect(()=>{
    const changed=()=>{setTab(currentTab());setError('');setNotice(null);};
    window.addEventListener('hashchange',changed);
    return ()=>window.removeEventListener('hashchange',changed);
  },[]);
  useEffect(()=>{
    document.documentElement.lang=zh?'zh-Hans':'en';
    document.documentElement.dataset.theme=theme;
  },[zh,theme]);
  useEffect(()=>{
    const node=dialog.current;
    if(proposal&&node&&!node.open) node.showModal();
  },[proposal]);
  useEffect(()=>{
    const onReturn=(event:PageTransitionEvent)=>{if(event.persisted) location.reload();};
    window.addEventListener('pageshow',onReturn);
    return ()=>window.removeEventListener('pageshow',onReturn);
  },[]);
  function fail(reason:unknown) {
    if(reason instanceof LedgerHttpError&&(reason.status===401||reason.status===403)) {
      setView(null);setStatement(null);setAccount('');setProposal(null);setError(t('cloudSession'));return;
    }
    if(reason instanceof LedgerHttpError&&reason.status===409) {
      setNeedsSync(true);setError(t('cloudConflict'));return;
    }
    setError(t('dataError'));
  }
  async function load() {
    if(busy.current) return;
    busy.current=true;setPending(true);setError('');
    try {
      const latest=await ledger.overview(currentMonth());
      activityTicket.current++;
      setView(latest);setNeedsSync(false);setProposal(null);setStatement(null);setAccount('');
    } catch(reason) {fail(reason);}
    finally {busy.current=false;setPending(false);}
  }
  async function history(id:string,next?:LedgerPage) {
    const ticket=++activityTicket.current;
    setAccount(id);setError('');
    if(!next) setStatement(null);
    try {
      const page=await ledger.activity({account:id,limit:50,through:next?.through,before:next?.next??undefined});
      if(ticket===activityTicket.current) setStatement(next?{...page,events:[...next.events,...page.events]}:page);
    } catch(reason) {if(ticket===activityTicket.current) fail(reason);}
  }
  async function confirm() {
    if(!proposal||!view||busy.current||needsSync) return;
    busy.current=true;setPending(true);setError('');setNotice(null);
    let committed=false;
    try {
      await ledger.append(proposal.command,view.revision,proposal.id);
      committed=true;
      setProposal(null);
      setNotice('posted');
      setCaptureReset(value=>value+1);
      setView(await ledger.overview(currentMonth()));
      activityTicket.current++;
      setStatement(null);setAccount('');
    } catch(reason) {
      if(committed) {
        setNeedsSync(true);
        setError(tr('Entry posted. Reload balances before the next change.','交易已入账。请刷新余额后再继续操作。'));
      } else {
        if(!(reason instanceof LedgerHttpError)||reason.status>=500) setNeedsSync(true);
        fail(reason);
      }
    } finally {busy.current=false;setPending(false);}
  }
  function create(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    const name=note(data,'name'),code=note(data,'currency') as Currency;
    if(!name||!currencies.includes(code)) return;
    const alias=note(data,'alias');
    if(alias&&!/^[a-zA-Z0-9_.:-]{1,80}$/.test(alias)) {setError(t('invalidAccount'));return;}
    const item=owned('account/'+(alias||crypto.randomUUID()),name,code);
    setProposal({id:crypto.randomUUID(),command:{accounts:[item],events:[]},label:name});
  }
  function capture(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setError('');
    try {
      const data=new FormData(event.currentTarget);
      const wallet=cash.find(item=>item.id===note(data,'account'));
      const amount=parseAmount(note(data,'amount'));
      if(!wallet||amount<=0n) throw new Error();
      const to=cash.find(item=>item.id===note(data,'to'));
      if(captureType==='transfer'&&(!to||wallet.id===to.id||wallet.currency!==to.currency)) throw new Error();
      const category=note(data,'expenseCategory');
      const eligible=['education','health','self-development'];
      const other=captureType==='transfer'?to!:systemAccount(captureType,wallet.currency,
        captureType==='expense'&&eligible.includes(category)?'expense/'+category:captureType);
      const id=crypto.randomUUID(),units=captureType==='income'?amount:-amount;
      const entry:JournalEvent={id,kind:captureType,posted:date,recordedAt:new Date().toISOString(),sourceKeys:['manual/'+id],
        memo:note(data,'memo'),postings:[{account:wallet.id,units:String(units)},{account:other.id,units:String(-units)}]};
      setProposal({id,command:{accounts:captureType==='transfer'?[]:[other],events:[entry]},
        label:t(captureType)+' · '+format(amount,wallet.currency)});
    } catch {setError(t('invalidAmount'));}
  }
  function proposeReversal(event:JournalEvent) {
    const id=crypto.randomUUID();
    setProposal({id,command:{accounts:[],events:[reversal(event,id,date,new Date().toISOString())]},label:t('reversal')+' · '+(event.memo||event.posted)});
  }
  function showError() {
    return error&&<p className="message error" role="alert">{error}</p>;
  }
  function reload() {setProposal(null);void load();}
  const opts=cash.map(item=><option value={item.id} key={item.id}>{item.label??item.id}</option>);
  if(!view) return <main className="login"><div className="login-card"><BrandIcon large/><div className="wordmark">Aurum</div>
    <h1>{t('cloudWorkspace')}</h1><p>{t('cloudLogin')}</p>{showError()}
    <button className="primary" disabled={pending} onClick={()=>void load()}>{t(pending?'cloudSyncing':'cloudEnter')}<ArrowRight size={17}/></button></div></main>;
  return <div className="shell incremental">
    <aside className="sidebar"><a className="brand" href="#overview"><BrandIcon/><span className="wordmark">Aurum</span></a>
      <nav aria-label={t('cloudWorkspace')}>{Object.entries(tabs).map(([id,Icon])=><a href={'#'+id} key={id} aria-current={tab===id?'page':undefined}><Icon size={20}/><span>{t(id as Tab)}</span></a>)}</nav>
      <div className="sidebar-foot"><small>V{__APP_VERSION__}</small></div>
    </aside>
    <main className="workspace">
      <header className="top"><a className="top-brand" href="#overview"><BrandIcon/><span className="wordmark">Aurum</span></a>
        <button className="secondary compact" aria-pressed={masked} onClick={()=>setMasked(!masked)}>{t('privacy')}</button></header>
      <div className="content"><div className="page-header"><h1>{t(tab)}</h1><time dateTime={date}>{dates.format(new Date(date))}</time></div>
        {!proposal&&showError()}{notice&&<p className="message" role="status">{t(notice)}</p>}
        {!proposal&&needsSync&&<button className="secondary" disabled={pending} onClick={reload}>{t('cloudRefresh')}</button>}
        {tab==='overview'&&<>
          <section className="hero"><div className="hero-amount"><p className="eyebrow">{t('net')}</p>
            <p className="net-number">{!wallets.length?'—':total===null?t('uncertainty'):format(total,currency)}</p></div>
            {!masked&&wallets.length>0&&<PrivateWealthChart currency={currency} revision={view.revision} zh={zh} format={format}/>}
          </section>
          <section className="panel incremental-section"><h2 className="section-title">{month.format(new Date(date))+(zh?'':' ')+t('monthly')}</h2>
            {view.monthly.length?view.monthly.map(row=><div className="row" key={row.currency+row.kind}>
              <span className="row-label">{row.kind==='investment'?tr('Investment cash flow','投资现金流'):t(row.kind)}</span>
              <strong className="row-value">{format(BigInt(row.units),row.currency)}</strong></div>)
              :<p className="section-title muted">{tr('No activity this month','本月暂无交易')}</p>}
          </section>
          <div className="form"><button className="secondary" aria-expanded={showReports} onClick={()=>setShowReports(value=>!value)}>
            {tr('Personal statement','个人财报')}</button></div>
          {showReports&&<ReportPanel zh={zh} format={format} masked={masked} currency={currency}/>}
        </>}
        {tab==='assets'&&<>
          <section className="panel"><h2 className="section-title">{t('assets')}</h2>
            {wallets.map(item=><button className="row" key={item.id} aria-expanded={account===item.id} onClick={()=>void history(item.id)}>
              <span className="row-label">{item.label??item.id}</span><strong className="row-value">{display(item)}</strong></button>)}
            {!wallets.length&&<p className="section-title muted">{tr('Add an account to get started','请先添加账户')}</p>}
          </section>
          {account&&<section className="panel incremental-section" aria-busy={statement===null}><h2 className="section-title">{t('activity')}</h2>
            {statement?.events.map(({seq,event})=>{
              const wallet=wallets.find(item=>item.id===account)!;
              const amount=event.postings.find(line=>line.account===account)?.units??'0';
              const canReverse=event.posted&&!event.reverses&&['income','expense','transfer'].includes(event.kind);
              const kind=event.kind==='expense'?tr('Expense','支出'):['income','transfer','reversal'].includes(event.kind)
                ? t(event.kind as 'income'|'transfer'|'reversal') : tr('Ledger entry','账本记录');
              return <div className="row" key={seq}><span className="row-label">{event.memo||kind}<small>{event.posted?dates.format(new Date(event.posted)):tr('Opening','期初')}</small></span>
                <strong className="row-value">{format(BigInt(amount),wallet.currency)}</strong>
                {canReverse&&<button className="secondary compact" disabled={pending||needsSync} onClick={()=>proposeReversal(event)}>{t('undo')}</button>}
              </div>;
            })}
            {statement?.next&&<div className="form"><button className="secondary" onClick={()=>void history(account,statement)}>{tr('Load more','加载更多')}</button></div>}
          </section>}
          <section className="panel incremental-section"><h2 className="section-title">{tr('Add a cash account','添加现金账户')}</h2>
            <form className="form" onSubmit={create}>
              <label>{t('name')}<input name="name" required maxLength={80}/></label>
              <label>{tr('Statement account alias (optional)','账单账户别名（可选）')}<input name="alias" maxLength={80}/></label>
              <label>{t('currency')}<select name="currency" defaultValue={currency}>{currencies.map(code=><option key={code}>{code}</option>)}</select></label>
              <button className="primary" disabled={pending||needsSync}>{t('review')}</button>
            </form>
          </section>
          <div className="form"><button className="secondary" aria-expanded={showTransactions} onClick={()=>setShowTransactions(value=>!value)}>
            {tr('All transactions','全部交易')}</button></div>
          {showTransactions&&<TransactionPanel chart={chart} zh={zh} format={format}/>}
        </>}
        {tab==='capture'&&<><section className="panel"><h2 className="section-title">{t('capture')}</h2>
          <form className="form" onSubmit={capture} key={captureReset}>
            <div className="segments" role="group" aria-label={t('capture')}>{(['income','expense','transfer'] as const).map(item=>
              <button key={item} type="button" aria-pressed={captureType===item} onClick={()=>setCaptureType(item)}>{t(item)}</button>)}</div>
            <label>{t('account')}<select name="account" aria-label={t('account')} required>{opts}</select></label>
            {captureType==='expense'&&<label>{tr('Category','支出分类')}<select name="expenseCategory">
              <option value="">{tr('Other','其他')}</option><option value="education">{tr('Education','教育')}</option>
              <option value="health">{tr('Health','健康')}</option><option value="self-development">{tr('Personal development','自我提升')}</option>
            </select></label>}
            {captureType==='transfer'&&<label>{tr('Destination account','转入账户')}<select name="to" aria-label={t('destination')} required>{opts}</select></label>}
            <label>{t('amount')}<input name="amount" inputMode="decimal" required maxLength={13}/></label>
            <label>{t('note')}<input name="memo" maxLength={120}/></label>
            <button className="primary" disabled={!cash.length||pending||needsSync}>{t('review')}</button>
          </form></section>
          <div className="form"><button className="secondary" aria-expanded={showImport} onClick={()=>setShowImport(value=>!value)}>
            {tr('Import statements','导入账单')}</button></div>
          {showImport&&<UnifiedImportPanel zh={zh} masked={masked} chart={chart} revision={view.revision} refresh={async()=>setView(await ledger.overview(currentMonth()))}/>}
        </>}
        {tab==='markets'&&<QuotePanel zh={zh} masked={masked}/>}
        {tab==='settings'&&<section className="panel"><h2 className="section-title">{t('settings')}</h2>
          <label className="setting-row">{t('theme')}<select value={theme} onChange={event=>setTheme(event.target.value as Theme)}>
            {(['system','light','dark','aurum'] as const).map(item=><option key={item} value={item}>{t(item)}</option>)}</select></label>
          <label className="setting-row">{t('language')}<select value={language} onChange={event=>setLanguage(event.target.value as Language)}>
            <option value="system">{t('system')}</option><option value="zh">简体中文</option><option value="en">English</option></select></label>
          <label className="setting-row">{tr('Valuation currency','估值币种')}<select value={currency} onChange={event=>setCurrency(event.target.value as Currency)}>
            {currencies.map(item=><option key={item}>{item}</option>)}</select></label>
          <details className="unified-evidence-row">
            <summary>{tr('Backup and recovery','备份与恢复')}</summary>
            <PrivateBackupPanel zh={zh}/>
          </details>
          <div className="form"><button className="secondary" disabled={pending} onClick={reload}>{t('cloudRefresh')}</button>
            <button className="secondary" onClick={()=>{setView(null);setStatement(null);setProposal(null);location.replace('/cdn-cgi/access/logout');}}>{t('signOut')}</button></div>
        </section>}
      </div>
    </main>
    {proposal&&<dialog ref={dialog} aria-labelledby="incremental-confirm-title" onCancel={event=>{event.preventDefault();if(!pending)setProposal(null);}}>
      <header className="dialog-head"><h2 id="incremental-confirm-title">{t('review')}</h2></header>
      <div className="form"><p>{proposal.label}</p>{showError()}{pending&&<p className="message" role="status">{t('cloudSyncing')}</p>}</div>
      <div className="modal-actions">
        {needsSync?<button className="secondary" disabled={pending} onClick={reload}>{t('cloudRefresh')}</button>
          :<button className="primary" disabled={pending} onClick={()=>void confirm()}>{t('confirm')}</button>}
        <button className="secondary" disabled={pending} onClick={()=>setProposal(null)}>{t('cancel')}</button>
      </div>
    </dialog>}
  </div>;
}
