import {ArrowUpRight,ChartNoAxesCombined,ChevronRight,Plus,Star,Trash2} from 'lucide-react';
import {useEffect,useState,type FormEvent} from 'react';
import type {Currency} from './core.ts';
import type {BrokerPerformance} from './finance/broker.ts';
import {requestV2,describeLedgerError} from './incremental-client.ts';
import {QuotePanel} from './QuotePanel.tsx';
import {WorkspaceSheet,type Translate} from './WorkspaceForms.tsx';

export function WorkspaceMarkets({tr,masked,format,watchlist,setWatchlist,importFiles,newAccount,ledgerBalance}:{tr:Translate;masked:boolean;format:(amount:bigint,currency:Currency)=>string;
  watchlist:string[];setWatchlist:(list:string[])=>void;importFiles:()=>void;newAccount:()=>void;ledgerBalance:string}) {
  const [holdings,setHoldings]=useState<BrokerPerformance[]|null>(null);
  const [error,setError]=useState('');
  const [broker,setBroker]=useState<'Tiger'|'Moomoo'|null>(null);
  const [symbol,setSymbol]=useState('');
  const zh=tr('en','zh')==='zh';
  useEffect(()=>{
    let active=true;
    void requestV2<{holdings:BrokerPerformance[]}>('portfolio').then(data=>{if(active)setHoldings(data.holdings);},
      error=>{if(active)setError(describeLedgerError(error,zh));});
    return ()=>{active=false;};
  },[zh]);
  const rows=holdings??[];
  const summaries=new Map<string,{date:string;currency:Currency;value:bigint}>();
  for(const row of rows) {
    if(row.marketValue===null) continue;
    const key=row.asOf+'/'+row.currency;
    const prior=summaries.get(key)?.value??0n;
    summaries.set(key,{date:row.asOf,currency:row.currency,value:prior+BigInt(row.marketValue)});
  }
  function addSymbol(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value=String(new FormData(event.currentTarget).get('symbol')??'').trim().toUpperCase();
    if(!/^[A-Z]{2}\.[A-Z0-9][A-Z0-9.\-]{0,18}$/.test(value)||watchlist.includes(value)||watchlist.length>=20) return;
    setWatchlist([...watchlist,value]);event.currentTarget.reset();
  }
  const optional=(units:string|null,code:Currency)=>units===null?'—':format(BigInt(units),code);
  return <>
    <section className="panel investment-hero">
      <span className="visual-icon"><ChartNoAxesCombined size={19}/></span>
      <div><p className="eyebrow">{tr('Statement valuations','账单持仓市值')}</p>
        <strong>{summaries.size===1?(()=>{const value=[...summaries.values()][0];return format(value.value,value.currency);})():'—'}</strong>
        <p className="muted">{summaries.size>1?tr('Different dates and currencies are shown separately below.','不同估值日期和币种在下方分列。'):
          summaries.size===1?tr('Valued on ','估值日期 ')+[...summaries.values()][0].date:tr('Import a brokerage statement to see holdings and returns.','导入券商结单后查看持仓与收益。')}</p></div>
    </section>
    {ledgerBalance!=='—'&&<p className="finance-note">{tr('Brokerage account balances in your ledger','账本中的证券账户余额')} · {ledgerBalance}</p>}
    {error&&<p role="alert" className="message error">{error}</p>}
    {rows.length>0&&<section className="finance-section"><h2>{tr('Holdings','证券持仓')}</h2>
      <div className="panel">{rows.map(row=><details className="unified-evidence-row holding-row" key={row.broker+row.account+row.symbol+row.currency}>
        <summary><span><strong>{row.symbol}</strong><small>{row.broker} · {row.asOf}{row.quantity?tr(' · ',' · ')+(masked?'••••':row.quantity)+tr(' units',' 股'):''}</small></span><b>{optional(row.marketValue,row.currency)}</b></summary>
        <dl className="compact-metrics"><div><dt>{tr('Cost basis','持仓成本')}</dt><dd>{optional(row.cost,row.currency)}</dd></div>
          <div><dt>{tr('Realized return','已实现收益')}</dt><dd>{optional(row.realized,row.currency)}</dd></div>
          <div><dt>{tr('Unrealized return','未实现收益')}</dt><dd>{optional(row.unrealized,row.currency)}</dd></div></dl>
        <a className="text-action" href={'/api/v2/evidence/originals/'+row.source} download>{tr('Open source statement','打开原始结单')}<ArrowUpRight size={15}/></a>
      </details>)}</div>
    </section>}
    <section className="finance-section"><h2>{tr('Brokerages','券商账户')}</h2>
      <div className="panel broker-list">{(['Tiger','Moomoo'] as const).map(name=><button className="row" key={name} onClick={()=>setBroker(name)}>
        <span className={'broker-mark '+name.toLowerCase()}>{name==='Tiger'?'T':'M'}</span>
        <span className="row-label"><strong>{name}</strong><small>{rows.some(row=>row.broker===name)?tr('Statement history available','已有结单记录'):tr('Statements and connection options','结单与连接方式')}</small></span><ChevronRight size={18}/>
      </button>)}</div>
    </section>
    <section className="finance-section"><h2>{tr('Watchlist','自选证券')}</h2>
      <div className="panel">
        {watchlist.length===0&&<p className="section-title muted">{tr('Save a symbol for quick access to quotes.','保存证券代码，方便查看行情。')}</p>}
        {watchlist.map(item=><div className="row" key={item}><Star size={16}/><button className="row-label text-action" onClick={()=>{setSymbol(item);setBroker('Moomoo');}}>{item}</button>
          <button className="icon-btn" aria-label={tr('Remove ','移除 ')+item} onClick={()=>setWatchlist(watchlist.filter(value=>value!==item))}><Trash2 size={16}/></button></div>)}
        <form className="watch-input" onSubmit={addSymbol}><input name="symbol" aria-label={tr('Watch symbol','自选代码')} placeholder="US.AAPL" maxLength={23} pattern="[A-Za-z]{2}\.[A-Za-z0-9][A-Za-z0-9.\-]{0,18}" required/>
          <button type="submit" className="secondary compact"><Plus size={16}/>{tr('Add','添加')}</button></form>
      </div>
    </section>
    {broker&&<WorkspaceSheet title={broker} close={()=>{setBroker(null);setSymbol('');}} tr={tr}>
      <div className="form"><button className="primary" onClick={importFiles}>{tr('Import a statement','导入券商结单')}</button>
        <button className="secondary" onClick={newAccount}>{tr('Manage ledger accounts','管理账本账户')}</button>
        {broker==='Tiger'?<p className="muted">{tr('Statements are available. Account authorization and quotes are awaiting verified read-only access.','目前可用券商结单。账户授权和行情仍待核实只读权限。')}</p>:
          <p className="muted">{tr('Quote authorization is separate from account holdings. Imported holdings come from statements.','行情授权与账户持仓分开。已展示的持仓来自券商结单。')}</p>}
        <a className="text-action" href={broker==='Tiger'?'https://quant.itigerup.com/openapi/en/csharp/overview/openWay.html':'https://open.moomoo.com/api/overview/getting-started'} target="_blank" rel="noreferrer">{tr('Official authorization requirements','官方授权条件')}<ArrowUpRight size={15}/></a>
      </div>
      {broker==='Moomoo'&&<QuotePanel zh={zh} masked={masked} initialSymbol={symbol}/>}
    </WorkspaceSheet>}
  </>;
}
