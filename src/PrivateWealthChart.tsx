import {useEffect,useId,useMemo,useState,type PointerEvent} from 'react';
import {asDecimal,type Currency} from './core.ts';
import {balanceWindow,defaultPeriod,preferredBalance,trendWindow,type ChartHistory} from './finance/balance-history.ts';
import type {JournalAccount} from './finance/journal.ts';
import {dateAt,dayIndex,wealthAxis,wealthChange,wealthPointOn,wealthRanges,type WealthHistory,type WealthRange} from './finance/wealth-history.ts';
import {describeLedgerError,requestV2} from './incremental-client.ts';

const left=9,right=309,top=8,bottom=100;

function plot(data:WealthHistory,entries?:string[]) {
  const start=dayIndex(data.from),length=entries?entries.length-1:dayIndex(data.to)-start;
  const samples=entries?entries.map((net,index)=>({index,net})):
    data.points.map(p=>({index:dayIndex(p.date)-start,net:p.net}));
  const amounts=samples.flatMap(s=>s.net===null?[]:[BigInt(s.net)]);
  const ticks=wealthAxis(amounts);
  const min=ticks[0]??0n,max=ticks.at(-1)??0n;
  const x=(index:number)=>length?left+index/length*(right-left):(left+right)/2;
  const y=(value:bigint)=>min===max?(top+bottom)/2:bottom-Number((value-min)*BigInt(bottom-top)*100n/(max-min))/100;
  let line='',area='',segment='',first=0,last=0;
  const isolated:number[]=[];
  function finish() {
    if(!segment) return;
    if(first===last) isolated.push(first);
    else {
      line+=segment;
      area+=segment+'V'+bottom+'H'+x(first)+'Z';
    }
    segment='';
  }
  // Join successive daily closes, hold a known balance on idle days, and
  // start a new subpath after each gap. Never interpolate missing coverage.
  for(const {index,net} of samples) {
    if(net===null) {finish();continue;}
    if(!segment) first=index;
    else if(index-last>1) segment+='H'+x(index-1);
    segment+=(segment?'L':'M')+x(index)+' '+y(BigInt(net));
    last=index;
  }
  if(segment&&amounts.length>1&&last<length) {segment+='H'+x(length);last=length;}
  finish();
  return {start,length,x,y,line,area,ticks,last,isolated,count:amounts.length};
}

type Props={currency:Currency;revision:number;zh:boolean;format:(n:bigint,c:Currency)=>string;wallets:JournalAccount[]};

export function PrivateWealthChart({currency,revision,zh,format,wallets}:Props) {
  const [period,setPeriod]=useState<WealthRange>();
  const [source,setSource]=useState<string>();
  const [result,setResult]=useState<{key:string;data?:ChartHistory;error?:string}>();
  const [selection,setSelection]=useState<{key:string;index:number}>();
  const [retry,setRetry]=useState(0);
  const gradient=useId();
  const key=[currency,revision,retry].join('/');
  useEffect(()=>{
    const request=new AbortController();
    const timer=setTimeout(()=>request.abort('history_timeout'),24000);
    void requestV2<ChartHistory>('wealth-history?'+new URLSearchParams({currency,range:'ALL',include:'balances'}),{signal:request.signal}).then(data=>{
      if(!request.signal.aborted) setResult({key,data});
    },error=>{
      if(!request.signal.aborted||request.signal.reason==='history_timeout') setResult({key,error:describeLedgerError(error,zh)});
    }).finally(()=>clearTimeout(timer));
    return ()=>{clearTimeout(timer);request.abort();};
  },[currency,key,zh]);

  const history=result?.key===key?result.data:undefined;
  const view=useMemo(()=>{
    if(!history) return;
    const balance=source==='net'?undefined:history.balances?.find(item=>item.account===source)??preferredBalance(history,currency);
    const full=balance?balanceWindow(balance):history;
    const range=period??defaultPeriod(full);
    const data=trendWindow(full,range);
    return {balance,range,data,geometry:plot(data,balance?.entries)};
  },[history,source,currency,period]);
  const {balance,data,geometry}=view??{};
  const range=view?.range??period??'1M';
  const entries=balance?.entries;
  const unit=balance?.currency??currency;
  const cursorKey=[key,range,balance?.account].join('/');
  const index=selection?.key===cursorKey?selection.index:geometry?.last??0;
  const day=data&&geometry?(entries?data.to:dateAt(geometry.start+index)):undefined;
  const amountAt=(i:number)=>geometry&&data?(entries?entries[i]:wealthPointOn(data.points,dateAt(geometry.start+i))?.net):null;
  const amount=amountAt(index);
  const value=amount==null?null:BigInt(amount);
  const change=data&&day&&!entries?wealthChange(
    data.points.slice(1+data.points.findLastIndex(p=>p.net===null&&p.date<=day)),day
  ):null;
  const difference=entries&&value!==null&&index>0?value-BigInt(entries[0]):change?.difference;
  const locale=zh?'zh-SG':'en-SG';
  const compact=new Intl.NumberFormat(locale,{notation:'compact',maximumFractionDigits:2});
  const full=new Intl.NumberFormat(locale);
  const labels=geometry?.ticks.map(units=>{
    const whole=units/100n;
    return whole>=1000n||whole<=-1000n?compact.format(whole):asDecimal(units).replace(/\.00$/,'');
  });
  const exactLabels=labels&&new Set(labels).size<labels.length;
  const dates=new Intl.DateTimeFormat(locale,{timeZone:'UTC',month:'short',day:'numeric',
    ...(range==='ALL'||range==='1Y'||data?.to.slice(0,4)!==String(new Date().getFullYear())?{year:'numeric'}:{})});
  const dayLabel=(date:string)=>dates.format(new Date(date+'T00:00:00Z'));
  const entryLabel=(i:number)=>zh?'第 '+(i+1)+' 笔':'Entry '+(i+1);
  const setIndex=(i:number)=>setSelection({key:cursorKey,index:i});
  const scrub=(event:PointerEvent<HTMLInputElement>)=>{
    if(!geometry) return;
    const bounds=event.currentTarget.getBoundingClientRect();
    const x=(event.clientX-bounds.left)/bounds.width*318;
    setIndex(Math.round(Math.max(0,Math.min(1,(x-left)/(right-left)))*geometry.length));
  };
  const netLabel=zh?'净资产走势':'Net worth trend';
  const balanceLabel=zh?'账户余额走势':'Account balance trend';
  const description=zh?'查看历史时点':'Explore historical balances';
  const empty=zh?'没有已入账的余额记录。请先确认入账或录入期初余额。':'No posted balance yet. Confirm an import or record an opening balance.';
  const incomplete=zh?'净资产资料不完整。请检查未配对转账、账期、账户归属或汇率。':'Net worth is incomplete. Check pending transfers, statement coverage, ownership and exchange rates.';
  return <figure className="private-wealth-chart" data-series={balance?'balance':'net'}>
    <figcaption>{balance?balanceLabel:netLabel}</figcaption>
    {!!history?.balances?.length&&<select className="wealth-source" aria-label={zh?'走势来源':'Trend source'}
      value={balance?.account??'net'} onChange={event=>{setSource(event.target.value);setPeriod(undefined);setSelection(undefined);}}>
      <option value="net">{netLabel} · {currency}</option>
      {history.balances.map(line=>{
        const wallet=wallets.find(item=>item.id===line.account);
        return <option key={line.account} value={line.account}>{wallet?.label??wallet?.profile?.institution??balanceLabel} · {line.currency}</option>;
      })}
    </select>}
    {!entries&&<div className="wealth-ranges" role="group" aria-label={zh?'历史周期':'History period'}>
      {wealthRanges.map(item=><button key={item} type="button" aria-pressed={range===item}
        onClick={()=>{setPeriod(item);setSelection(undefined);}}>{item}</button>)}
    </div>}
    {geometry&&data&&day&&geometry.count>0&&<>
      <div className="wealth-chart-label">
        <div><strong>{value===null?'—':format(value,unit)}</strong>
          {difference!==undefined&&<small className="wealth-change">
            {entries?(zh?'较首笔余额':'Since first entry'):(zh?'自 ':'Since ')+dayLabel(change!.since)}
            {' · '}{difference>0n?'+':''}{format(difference,unit)}
            {change?.basisPoints!=null?' · '+(change.basisPoints>0n?'+':'')+asDecimal(change.basisPoints)+'%':''}
          </small>}
        </div>
        <time dateTime={day}>{dayLabel(day)}{entries&&<small>{entryLabel(index)}</small>}</time>
      </div>
      <div className="wealth-chart-canvas">
        <div className="wealth-chart-plot"><svg viewBox="0 0 318 108" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity=".2"/><stop offset="1" stopColor="currentColor" stopOpacity=".015"/>
          </linearGradient></defs>
          {geometry.ticks.map(tick=><line className="wealth-grid" key={String(tick)} x1={left} x2={right} y1={geometry.y(tick)} y2={geometry.y(tick)}/>)}
          {geometry.line&&<>
            <path className="wealth-fill" d={geometry.area} fill={'url(#'+gradient+')'}/>
            <path className="wealth-line" d={geometry.line} fill="none" vectorEffect="non-scaling-stroke"/>
          </>}
          {geometry.isolated.filter(i=>i!==index).map(i=><circle key={i} cx={geometry.x(i)} cy={geometry.y(BigInt(amountAt(i)!))} r="3"/>)}
          <line className="wealth-guide" x1={geometry.x(index)} x2={geometry.x(index)} y1={top} y2={bottom}/>
          {value!==null&&<circle cx={geometry.x(index)} cy={geometry.y(value)} r="3.5"/>}
        </svg>
        <input type="range" min={0} max={geometry.length} value={index} aria-label={description}
          aria-valuetext={dayLabel(day)+(entries?' · '+entryLabel(index):'')+' · '+(value===null?(zh?'资料不足':'Incomplete'):format(value,unit))}
          onChange={event=>setIndex(Number(event.currentTarget.value))}
          onPointerDown={event=>{
            if(event.button!==0) return;
            event.currentTarget.focus({preventScroll:true});
            event.currentTarget.setPointerCapture(event.pointerId);
            scrub(event);
            event.preventDefault();
          }} onPointerMove={event=>{if(event.currentTarget.hasPointerCapture(event.pointerId)) scrub(event);}}/>
        </div>
        <div className="wealth-y-axis muted" aria-label={zh?'金额刻度 '+unit:'Amount scale '+unit}>
          {geometry.ticks.map((units,i)=><span key={String(units)} title={format(units,unit)} style={{top:geometry.y(units)/108*100+'%'}}>
            {exactLabels?(units<0n?'−':'')+full.format((units<0n?-units:units)/100n)+(units%100n?'.'+String((units<0n?-units:units)%100n).padStart(2,'0'):''):labels?.[i]}
          </span>)}
        </div>
      </div>
      <div className="wealth-axis muted">{entries?<><span>{entryLabel(0)}</span><span>{entryLabel(geometry.length)}</span></>:
        <><time dateTime={data.from}>{dayLabel(data.from)}</time>{data.to!==data.from&&<time dateTime={data.to}>{dayLabel(data.to)}</time>}</>}
      </div>
    </>}
    {result?.key===key&&result.error?<div className="wealth-caption" role="alert">{result.error} <button className="text-action" onClick={()=>setRetry(i=>i+1)}>{zh?'重试':'Retry'}</button></div>:
      !data?<p className="wealth-caption muted" role="status">{zh?'正在读取资产走势…':'Loading wealth history…'}</p>:
      !geometry?.count?<p className="wealth-caption muted">{!history?.points.length?empty:balance?
        (zh?'所选期间没有已核对的余额。':'No verified balance in this period.'):incomplete}</p>:
      <div className="wealth-caption muted">
        {entries?<p>{zh?'按当天入账顺序显示每笔后的账户余额。':'Account balances after each entry, in posting order.'}</p>:
          balance&&<p>{balance.lastStatementEnd?
            (zh?dayLabel(balance.lastStatementEnd)+' 后仅显示有入账记录当天的账面余额，尚未对账。':
              'After '+dayLabel(balance.lastStatementEnd)+', only posted days are shown. Those balances are unreconciled.'):
            balance.statement?(zh?'按已核对账期显示账户余额，缺失账期留空。':'Account balance for reconciled periods. Missing periods stay blank.'):
            (zh?'按账户原币显示已入账的余额。':'Posted balance in the account currency.')}</p>}
        {geometry.count===1&&<p>{zh?'所选期间只有一个余额点。可切换到 ALL 查看全部记录，或等下一笔入账。':'One recorded balance in this period. Choose ALL for full history or add another entry.'}</p>}
        {value===null&&<p>{zh?'这一天缺少可核对的记录。':'No verified record on this date.'}</p>}
        {!balance&&data.points.some(p=>p.net===null)&&<p>{incomplete}</p>}
      </div>}
  </figure>;
}
