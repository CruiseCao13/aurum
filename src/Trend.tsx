import {useId, useState} from 'react';
import {ArrowUpRight, Expand} from 'lucide-react';
import {convert, valuation, type Currency} from './core.ts';
import {snapshots} from './fixtures.ts';
import type {Translate} from './labels.ts';

export type Range = 'month' | 'year' | 'all';
type Props = {t: Translate; total: bigint; endDate: string; currency: Currency; locale: string; hidden: boolean;
  format: (value: bigint) => string; range: Range; setRange: (range: Range) => void; expand?: () => void};

export function Trend({t,total,endDate,currency,locale,hidden,format,range,setRange,expand}: Props) {
  const gradient = useId();
  const [selected, select] = useState<number | null>(null);
  const [first, last] = [snapshots[0], snapshots.at(-1)!];
  const cutoffDate = new Date(endDate);
  const day = cutoffDate.getUTCDate();
  cutoffDate.setUTCDate(1);
  cutoffDate.setUTCMonth(cutoffDate.getUTCMonth() - (range === 'month' ? 1 : 12));
  const lastDay = new Date(Date.UTC(cutoffDate.getUTCFullYear(),cutoffDate.getUTCMonth()+1,0)).getUTCDate();
  cutoffDate.setUTCDate(Math.min(day,lastDay));
  const cutoff = range === 'all' ? first.date : cutoffDate.toISOString().slice(0,10);
  const start = snapshots.findLast(snapshot => snapshot.date <= cutoff) ?? first;
  const points = snapshots.filter(snapshot => snapshot.date >= start.date).map(snapshot => ({
    date:snapshot.date, value:valuation(snapshot.balances,currency,snapshot.fx).total
  }));
  points.push({date:endDate, value:total});
  const active = Math.min(selected ?? points.length - 1, points.length - 1);
  const change = total - points[0].value;
  const high = Math.max(...points.map(point => Number(point.value)));
  const low = Math.min(...points.map(point => Number(point.value)));
  const time = (date: string) => Date.parse(date);
  const positions = points.map(point => ({
    x:12 + 676 * (time(point.date) - time(points[0].date)) / (time(endDate) - time(points[0].date)),
    y:20 + (high - Number(point.value)) / Math.max(high - low, 1) * 138
  }));
  const line = positions.map(({x,y}) => x+','+y).join(' ');
  const label = (date: string, full = false) => new Intl.DateTimeFormat(locale,{timeZone:'UTC',month:'short',...(full ? {day:'numeric',year:'numeric'} : {})}).format(new Date(date));
  const delta = (value: bigint) => hidden ? format(value) : (value >= 0n ? '+' : '−') + format(value >= 0n ? value : -value);
  const selectedPoint = points[active];
  const contribution = convert(BigInt(last.contributions) - BigInt(start.contributions), 'SGD', currency) ?? 0n;
  const movement = convert(BigInt(last.market) - BigInt(start.market), 'SGD', currency) ?? 0n;
  return <section className="trend panel" aria-label={t('trend')}>
    <div className="trend-head">
      <div className="trend-caption"><h2>{t('trend')}</h2><p>{t('change')} <strong className={hidden ? undefined : change >= 0n ? 'positive' : 'negative'}>{delta(change)}</strong></p></div>
      <div className="trend-actions"><div className="segments" aria-label={t('trend')}>
        {(['month','year','all'] as const).map(period => <button key={period} aria-pressed={period === range} onClick={() => {select(null);setRange(period);}}>{t(period)}</button>)}
      </div>{expand && <button className="icon-btn" aria-label={t('detail')} onClick={expand}><Expand size={17}/></button>}</div>
    </div>
    <div className="chart-meta"><span>{label(selectedPoint.date,true)}</span><strong>{format(selectedPoint.value)}</strong></div>
    {!hidden && <div className="chart">
      <svg viewBox="0 0 700 180" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id={gradient} x2="0" y2="1"><stop stopColor="var(--accent)" stopOpacity=".21"/><stop offset="1" stopColor="var(--accent)" stopOpacity="0"/></linearGradient></defs>
        {[25,75,125,174].map(y => <line key={y} x1="0" y1={y} x2="700" y2={y} stroke="var(--line)" strokeDasharray="3 5"/>)}
        <polygon points={'12,180 '+line+' 688,180'} fill={`url(#${gradient})`}/>
        <polyline points={line} fill="none" stroke="var(--accent)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round"/>
        <line x1={positions[active].x} x2={positions[active].x} y1={positions[active].y} y2="178" stroke="var(--accent)" strokeDasharray="3 4"/>
      </svg>
      <div className="chart-point" style={{left:positions[active].x/7+'%',top:positions[active].y/1.8+'%'}}/>
      <input type="range" min="0" max={points.length-1} value={active} onChange={event => select(Number(event.target.value))} aria-label={t('snapshot')}
        aria-valuetext={label(selectedPoint.date,true)+' '+format(selectedPoint.value)}
        onPointerMove={event => {
          if (!event.buttons) return;
          const rect = event.currentTarget.getBoundingClientRect();
          const x = (event.clientX - rect.left) / rect.width * 700;
          select(positions.reduce((closest, site, index) => Math.abs(site.x-x) < Math.abs(positions[closest].x-x) ? index : closest, 0));
        }}
        onPointerDown={event => {
          const rect = event.currentTarget.getBoundingClientRect();
          const x = (event.clientX - rect.left) / rect.width * 700;
          select(positions.reduce((closest, site, index) => Math.abs(site.x-x) < Math.abs(positions[closest].x-x) ? index : closest, 0));
          event.preventDefault();
          event.currentTarget.focus();
        }}/>
    </div>}
    <div className="chart-axis"><span>{label(points[0].date,true)}</span><span>{label(endDate,true)}</span></div>
    {!expand && <div className="chart-detail"><p><ArrowUpRight size={15}/> {t('contributions')} <strong>{delta(contribution)}</strong></p><p>{t('marketReturn')} <strong>{delta(movement)}</strong></p><p className="muted">{t('marketHistory')}</p></div>}
  </section>;
}
