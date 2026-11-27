import {useEffect,useState} from 'react';
import type {Currency} from './core.ts';
import {requestV2} from './incremental-client.ts';

type Point={date:string;net:string|null};

export function PrivateWealthChart({currency,revision,zh,format}:{currency:Currency;revision:number;zh:boolean;format:(n:bigint,c:Currency)=>string}) {
  const [data,setData]=useState<{key:string;points:Point[]}|null>(null);
  const [selected,setSelected]=useState<string|null>(null);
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
  if(points.length<2) return <p className="wealth-caption muted">{zh?'记录更多月份的余额后，即可查看净资产走势。':'Record balances over more months to see your net worth trend.'}</p>;
  const low=points.reduce((n,p)=>p.value<n?p.value:n,points[0].value);
  const high=points.reduce((n,p)=>p.value>n?p.value:n,points[0].value);
  const xy=points.map(point=>({...point,x:9+point.index*60,y:high===low?39:72-Number((point.value-low)*66n/(high-low))}));
  const active=xy.find(point=>point.date===selected)??xy[xy.length-1];
  const dayLabel=(day:string)=>new Intl.DateTimeFormat(zh?'zh-SG':'en-SG',{timeZone:'UTC',month:'short',day:'numeric'})
    .format(new Date(day+'T00:00:00Z'));
  return <figure className="private-wealth-chart">
    <figcaption>{zh?'净资产走势':'Net worth trend'}</figcaption>
    <div className="wealth-chart-label"><strong>{format(active.value,currency)}</strong><time dateTime={active.date}>{dayLabel(active.date)}</time></div>
    <div className="wealth-chart-canvas">
      <svg viewBox="0 0 318 78" preserveAspectRatio="none" aria-hidden="true">
        {[6,39,72].map(y=><line className="wealth-grid" key={y} x1="9" x2="309" y1={y} y2={y}/>)}
        {xy.map((point,index)=>{
          const prior=xy[index-1];
          return prior&&prior.index+1===point.index?<line key={point.date} x1={prior.x} y1={prior.y} x2={point.x} y2={point.y}/>:null;
        })}
        <line className="wealth-guide" x1={active.x} x2={active.x} y1={active.y} y2="72"/>
        {xy.map(point=><circle key={point.date} cx={point.x} cy={point.y} r={active===point?'4':'2.5'}/>)}
      </svg>
      <input type="range" min="0" max={xy.length-1} value={xy.indexOf(active)} aria-label={zh?'查看历史时点':'Explore historical balances'}
        aria-valuetext={dayLabel(active.date)+' '+format(active.value,currency)} onChange={event=>setSelected(xy[Number(event.target.value)].date)}
        onPointerDown={event=>{
          event.currentTarget.focus({preventScroll:true});event.currentTarget.setPointerCapture(event.pointerId);
          const bounds=event.currentTarget.getBoundingClientRect(),x=(event.clientX-bounds.left)/bounds.width*318;
          setSelected(xy.reduce((nearest,point)=>Math.abs(point.x-x)<Math.abs(nearest.x-x)?point:nearest).date);
          event.preventDefault();
        }} onPointerMove={event=>{
          if(!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const bounds=event.currentTarget.getBoundingClientRect(),x=(event.clientX-bounds.left)/bounds.width*318;
          setSelected(xy.reduce((nearest,point)=>Math.abs(point.x-x)<Math.abs(nearest.x-x)?point:nearest).date);
        }}/>
    </div>
    <div className="wealth-axis muted" aria-hidden="true"><span>{rows[0].date.slice(0,7)}</span><span>{rows.at(-1)?.date.slice(0,7)}</span></div>
    <details className="unified-evidence-row">
      <summary>{zh?'查看历史余额':'View historical balances'}</summary>
      {rows.map(point=><div className="row" key={point.date}><time dateTime={point.date}>{point.date}</time>
        <strong className="row-value">{point.net===null?'—':format(BigInt(point.net),currency)}</strong></div>)}
    </details>
  </figure>;
}
