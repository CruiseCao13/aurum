import {LedgerOriginal} from './LedgerOriginal.tsx';
import {ArrowUpRight,ChartNoAxesCombined,ChevronRight,Plus,Star,Trash2} from 'lucide-react';
import {useEffect,useState,type FormEvent} from 'react';
import type {Currency} from './core.ts';
import type {ExchangeSnapshot} from './finance/exchange-portfolio.ts';
import {minor} from './finance/exchange.ts';
import {indicatedHoldingValue,type BrokerPerformance} from './finance/broker.ts';
import {requestV2,describeLedgerError} from './incremental-client.ts';
import type {Quote} from './server/moomoo.ts';
import {BrokerageAccountPanel} from './BrokerageAccountPanel.tsx';
import {QuotePanel,quoteFreshness} from './QuotePanel.tsx';
import {WorkspaceSheet,type Translate} from './WorkspaceForms.tsx';

export function WorkspaceMarkets({tr,masked,format,watchlist,setWatchlist,importFiles,newAccount,ledgerBalance,revision}:{tr:Translate;masked:boolean;format:(amount:bigint,currency:Currency)=>string;
  watchlist:string[];setWatchlist:(list:string[])=>void;importFiles:()=>void;newAccount:()=>void;ledgerBalance:string;revision:number}) {
  const [holdings,setHoldings]=useState<BrokerPerformance[]|null>(null);
  const [snapshots,setSnapshots]=useState<ExchangeSnapshot[]>([]);
  const [error,setError]=useState('');
  const [broker,setBroker]=useState<'Tiger'|'Moomoo'|null>(null);
  const [live,setLive]=useState<Array<Quote&{broker:'tiger'|'moomoo'}>>([]);
  const [connection,setConnection]=useState<boolean>();
  const [quoteNotice,setQuoteNotice]=useState(false);
  const [lastUpdated,setLastUpdated]=useState(false);
  const [refreshing,setRefreshing]=useState(false);
  const [watchError,setWatchError]=useState('');
  const [symbol,setSymbol]=useState('');
  const [request,setRequest]=useState(0);
  const zh=tr('en','zh')==='zh';
  useEffect(()=>{
    let active=true;
    void requestV2<{holdings:BrokerPerformance[];snapshots?:ExchangeSnapshot[]}>('portfolio').then(data=>{if(active){setHoldings(data.holdings);setSnapshots(data.snapshots??[]);}},
      error=>{if(active)setError(describeLedgerError(error,zh));});
    return ()=>{active=false;};
  },[zh,revision]);
  const rows=holdings??[];
  const symbols=[...new Set([...watchlist,...rows.map(row=>row.symbol)])].filter(code=>/^(US|HK)\.[A-Z0-9.-]{1,20}$/.test(code));
  const key=symbols.slice(0,12).join(',');
  const stamp=new Intl.DateTimeFormat(zh?'zh-SG':'en-SG',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Singapore'});
  useEffect(()=>{
    if(!key) return;
    let active=true,inFlight=false;
    async function read() {
      if(document.hidden||inFlight) return;
      inFlight=true;
      setRefreshing(true);
      const params=new URLSearchParams(key.split(',').map(symbol=>['symbol',symbol]));
      try {
        const response=await requestV2<{quotes:Array<Quote&{broker:'tiger'|'moomoo'}>;connected:boolean}>('markets/quotes?'+params);
        if(!active) return;
        setConnection(response.connected);setQuoteNotice(response.connected&&!response.quotes.length);
        setLastUpdated(true);
        setLive(previous=>response.connected?
          [...response.quotes,...previous.filter(row=>key.split(',').includes(row.symbol)&&!response.quotes.some(quote=>quote.symbol===row.symbol))]:[]);
      } catch {if(active) {setQuoteNotice(true);setLastUpdated(true);}}
      finally {inFlight=false;if(active) setRefreshing(false);}
    }
    void read();
    const timer=window.setInterval(()=>void read(),60_000);
    const visible=()=>{if(!document.hidden) void read();};
    document.addEventListener('visibilitychange',visible);
    return ()=>{active=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
  },[key,request]);
  const quoteRow=(symbol:string)=>{
    const item=live.find(quote=>quote.symbol===symbol);
    if(!item) return null;
    return <small className="muted">{masked?'••••':item.currency+' '+item.price} · {item.broker==='tiger'?'Tiger':'Moomoo'} · {quoteFreshness(item,tr)} · {stamp.format(new Date(item.time))}</small>;
  };
  const summaries=new Map<string,{date:string;currency:Currency;value:bigint}>();
  for(const row of rows) {
    if(row.marketValue===null) continue;
    const key=row.asOf+'/'+row.currency;
    const prior=summaries.get(key)?.value??0n;
    summaries.set(key,{date:row.asOf,currency:row.currency,value:prior+BigInt(row.marketValue)});
  }
  function toggleWatch(value:string) {
    setWatchError('');
    if(watchlist.includes(value)) {setWatchlist(watchlist.filter(item=>item!==value));return;}
    if(!/^(US|HK)\.[A-Z0-9][A-Z0-9.\-]{0,18}$/.test(value)) {
      setWatchError(tr('Unsupported security code.','暂不支持该证券代码。'));return;
    }
    if(watchlist.length>=20) {setWatchError(tr('Watchlist is full (20 securities).','自选列表已满（20只）。'));return;}
    setWatchlist([...watchlist,value]);
  }
  function addSymbol(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value=String(new FormData(event.currentTarget).get('symbol')??'').trim().toUpperCase();
    setWatchError('');
    if(watchlist.includes(value)) {setWatchError(tr('Already in your watchlist.','该证券已在自选列表中。'));return;}
    if(!/^(US|HK)\.[A-Z0-9][A-Z0-9.\-]{0,18}$/.test(value)) {setWatchError(tr('Enter a US or HK security code.','请输入美股或港股证券代码。'));return;}
    if(watchlist.length>=20) {setWatchError(tr('Watchlist is full (20 securities).','自选列表已满（20只）。'));return;}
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
      <div className="panel">{rows.map(row=>{
        const quote=live.find(item=>item.symbol===row.symbol);
        const mark=quote?indicatedHoldingValue(row,quote):null;
        return <details className="unified-evidence-row holding-row" key={row.broker+row.account+row.symbol+row.currency}>
        <summary><span><strong>{row.symbol}</strong><small>{row.broker} · {row.asOf}{row.quantity?tr(' · ',' · ')+(masked?'••••':row.quantity)+tr(' units',' 股'):''}</small></span><b>{optional(row.marketValue,row.currency)}</b></summary>
        <dl className="compact-metrics"><div><dt>{tr('Cost basis','持仓成本')}</dt><dd>{optional(row.cost,row.currency)}</dd></div>
          <div><dt>{tr('Realized return','已实现收益')}</dt><dd>{optional(row.realized,row.currency)}</dd></div>
          <div><dt>{tr('Unrealized return','未实现收益')}</dt><dd>{optional(row.unrealized,row.currency)}</dd></div></dl>
        {mark!==null&&<dl className="compact-metrics quote-estimate"><div>
          <dt>{tr('Estimated value at latest quote','按最新报价估算')}</dt>
          <dd><span>{format(mark,row.currency)}</span><small>{tr('Using the quantity from ','持仓数量来自 ')+row.asOf}</small></dd>
        </div></dl>}
        {quoteRow(row.symbol)}
        <LedgerOriginal className="text-action" id={row.source}>{row.sourceKind==='exchange'?tr('Download source package','下载来源数据包'):tr('Open source statement','打开原始结单')}<ArrowUpRight size={15}/></LedgerOriginal>
      </details>;})}</div>
    </section>}
    {!!snapshots.length&&<section className="finance-section"><h2>{tr('Tiger statements','Tiger 结单摘要')}</h2>
      <div className="panel">{snapshots.map(snap=><details className="unified-evidence-row" key={snap.account}>
        <summary><span>{tr('Statement equity','结单估值')} · {snap.asOf}</span><strong>{snap.observedEquity===null?'—':format(minor(snap.observedEquity),snap.currency)}</strong></summary>
        <div className="form">
          {snap.difference!==null&&minor(snap.difference)!==0n&&<p className="muted">{tr('Difference from reported NAV','与报告 NAV 的差额')} · {format(minor(snap.difference),snap.currency)}</p>}
          {snap.cashByCurrency.map(row=><div className="row" key={row.currency}><span>{tr('Closing cash','期末现金')} · {row.currency}</span>
            <strong>{row.closing===null?'—':format(minor(row.closing),row.currency)}</strong></div>)}
        </div>
      </details>)}</div>
    </section>}
    <section className="finance-section"><h2>{tr('Brokerages','券商账户')}</h2>
      <div className="panel broker-list">{(['Tiger','Moomoo'] as const).map(name=><button className="row" key={name} onClick={()=>{setSymbol('');setBroker(name);}}>
        <span className={'broker-mark '+name.toLowerCase()}>{name==='Tiger'?'T':'M'}</span>
        <span className="row-label"><strong>{name}</strong><small>{rows.some(row=>row.broker===name)?tr('Statement history available','已有结单记录'):tr('Statements and connection options','结单与连接方式')}</small></span><ChevronRight size={18}/>
      </button>)}</div>
    </section>
    <section className="finance-section"><div className="section-heading"><h2>{tr('Watchlist','自选证券')}</h2>
      <button className="text-action" disabled={!key||refreshing} onClick={()=>setRequest(value=>value+1)}>{refreshing?tr('Refreshing…','正在刷新…'):tr('Refresh quotes','刷新行情')}</button></div>
      <div className="panel">
        {symbols.length>12&&<p className="section-title muted">{tr('The first 12 eligible symbols are refreshed together.','前 12 个符合条件的证券代码会一起刷新。')}</p>}
        {key&&lastUpdated&&(quoteNotice||connection===false)&&<p className="section-title muted">{connection===false?
          tr('Authorize Tiger or Moomoo to see quotes.','授权 Tiger 或 Moomoo 后可查看报价。'):
          tr('Quotes are temporarily unavailable. Last available quotes remain visible.','行情暂不可用，已取得的报价仍会显示。')}</p>}
        {watchlist.length===0&&<p className="section-title muted">{tr('Save a symbol for quick access to quotes.','保存证券代码，方便查看行情。')}</p>}
        {watchError&&<p role="alert" className="message error">{watchError}</p>}
        {watchlist.map(item=><div className="row" key={item}><button type="button" className="icon-btn" aria-pressed={true} aria-label={tr('Unfavorite ','取消收藏 ')+item} onClick={()=>toggleWatch(item)}><Star size={16} fill="currentColor"/></button><button className="row-label text-action" onClick={()=>{setSymbol(item);setBroker(live.find(quote=>quote.symbol===item)?.broker==='moomoo'?'Moomoo':'Tiger');}}>{item}{quoteRow(item)}</button>
          <button className="icon-btn" aria-label={tr('Remove ','移除 ')+item} onClick={()=>setWatchlist(watchlist.filter(value=>value!==item))}><Trash2 size={16}/></button></div>)}
        <form className="watch-input" onSubmit={addSymbol}><input name="symbol" aria-label={tr('Watch symbol','自选代码')} placeholder="US.AAPL" maxLength={23} pattern="[A-Za-z]{2}\.[A-Za-z0-9][A-Za-z0-9.\-]{0,18}" required/>
          <button type="submit" className="secondary compact"><Plus size={16}/>{tr('Add','添加')}</button></form>
      </div>
    </section>
    {broker&&<WorkspaceSheet title={broker} close={()=>{setBroker(null);setSymbol('');}} tr={tr}>
      <div className="form"><button className="primary" onClick={importFiles}>{tr('Import a statement','导入券商结单')}</button>
        <button className="secondary" onClick={newAccount}>{tr('Manage ledger accounts','管理账本账户')}</button>
        <p className="muted">{tr('Quote authorization is separate from account holdings. Imported holdings come from statements.','行情授权与账户持仓分开。已展示的持仓来自券商结单。')}</p>
        <a className="text-action" href={broker==='Tiger'?'https://quant.itigerup.com/openapi/en/csharp/overview/openWay.html':'https://open.moomoo.com/api/overview/getting-started'} target="_blank" rel="noreferrer">{tr('Official authorization requirements','官方授权条件')}<ArrowUpRight size={15}/></a>
      </div>
      {symbol&&<div className="form"><button type="button" className="secondary compact" aria-pressed={watchlist.includes(symbol)}
        onClick={()=>toggleWatch(symbol)}><Star size={16} fill={watchlist.includes(symbol)?'currentColor':'none'}/>
        {watchlist.includes(symbol)?tr('Remove from watchlist','取消收藏'):tr('Add to watchlist','添加自选')}</button>
        {watchError&&<p role="alert" className="message error">{watchError}</p>}</div>}
      <QuotePanel zh={zh} masked={masked} initialSymbol={symbol} broker={broker==='Tiger'?'tiger':'moomoo'}
        updated={()=>setRequest(value=>value+1)}/>
      <BrokerageAccountPanel key={broker} broker={broker} tr={tr} masked={masked}/>
    </WorkspaceSheet>}
  </>;
}
