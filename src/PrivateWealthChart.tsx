import {useEffect,useState} from 'react';
import type {Currency} from './core.ts';
import {requestV2} from './incremental-client.ts';

type Point={date:string;net:string|null};

export function PrivateWealthChart({currency,revision,zh,format}:{currency:Currency;revision:number;zh:boolean;format:(n:bigint,c:Currency)=>string}) {
  const [data,setData]=useState<{key:string;points:Point[]}|null>(null);
  const key=currency+'/'+revision;
  useEffect(()=>{
    let active=true;
    void requestV2<Point[]>('wealth-history?currency='+currency).then(points=>{
      if(active) setData({key,points});
    },()=>{if(active) setData({key,points:[]});});
    return ()=>{active=false;};
  },[currency,key]);
  const rows=data?.key===key?data.points:null;
  if(!rows) return null;
  const points=rows.flatMap((point,index)=>point.net===null?[]:[{date:point.date,index,value:BigInt(point.net)}]);
  if(points.length<2) return <p className="wealth-caption muted">{zh?'暂无足够的同币种历史余额。':'More recorded balances in this currency are needed.'}</p>;
  const low=points.reduce((n,p)=>p.value<n?p.value:n,points[0].value);
  const high=points.reduce((n,p)=>p.value>n?p.value:n,points[0].value);
  const xy=points.map(point=>({...point,x:9+point.index*60,y:high===low?39:72-Number((point.value-low)*66n/(high-low))}));
  return <figure className="private-wealth-chart">
    <figcaption>{zh?'账本净资产 · 最近 6 个月':'Net worth in the ledger · Last 6 months'}</figcaption>
    <svg viewBox="0 0 318 78" aria-hidden="true">
      {[6,39,72].map(y=><line className="wealth-grid" key={y} x1="9" x2="309" y1={y} y2={y}/>)}
      {xy.map((point,index)=>{
        const prior=xy[index-1];
        return prior&&prior.index+1===point.index?<line key={point.date} x1={prior.x} y1={prior.y} x2={point.x} y2={point.y}/>:null;
      })}
      {xy.map(point=><circle key={point.date} cx={point.x} cy={point.y} r="3"/>)}
    </svg>
    <div className="wealth-axis muted" aria-hidden="true"><span>{rows[0].date.slice(0,7)}</span><span>{rows.at(-1)?.date.slice(0,7)}</span></div>
    <details className="unified-evidence-row">
      <summary>{zh?'查看历史余额':'View historical balances'}</summary>
      {rows.map(point=><div className="row" key={point.date}><time dateTime={point.date}>{point.date}</time>
        <strong className="row-value">{point.net===null?'—':format(BigInt(point.net),currency)}</strong></div>)}
    </details>
  </figure>;
}
