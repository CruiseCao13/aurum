import type {PayBreakdown} from './finance/payroll-report.ts';
import type {Currency} from './core.ts';
import type {Translate} from './WorkspaceForms.tsx';

export function PayrollReport({data,format,tr,masked}:{data:PayBreakdown;format:(value:bigint,c:Currency)=>string;tr:Translate;masked:boolean}) {
  const rows=(value:PayBreakdown['totals'])=>{
    const keys=[
      ['base',tr('Basic salary','基本工资')],['overtime',tr('Overtime and rest days','加班与休息日工资')],
      ['split',tr('Split shift','分班津贴')],['allowances',tr('Other allowances','其他津贴')],
      ['aws',tr('Annual wage supplement','第十三个月工资（AWS）')],['bonus',tr('Bonuses incl. VB','奖金（含 VB）')],
      ['arrears',tr('Arrears','补发工资')],['gross',tr('Gross pay','应发工资')],
      ['deductions',tr('Deductions','扣款')],['net',tr('Net pay','实发工资')]
    ] as const;
    return <>
      {keys.map(([key,label])=>value[key]==='0'?null:<div key={key} className="row">
        <span>{label}</span><strong className="row-value">{masked?'••••':format(BigInt(value[key])*(key==='deductions'?-1n:1n),data.currency)}</strong>
      </div>)}
      {value.overtime!=='0'&&<div className="row"><span>{tr('Overtime hours','加班工时')}</span>
        <strong className="row-value">{masked?'••••':value.hours??tr('Incomplete','资料不全')}</strong></div>}
    </>;
  };
  return <details className="unified-evidence-row">
    <summary>{tr('Salary breakdown','工资构成')} · {data.currency} · {data.payments} {tr(data.payments===1?'linked payment':'linked payments','笔已匹配')}</summary>
    <p className="muted">{tr('Includes only linked payslips for salary credited in this period.','仅展示本期银行到账且已匹配工资单的明细。')}</p>
    {(data.unmatched>0||data.conflicts>0)&&<p className="message">{tr('Waiting for payment match','待匹配')} {data.unmatched} · {tr('Conflicts excluded','冲突已排除')} {data.conflicts}</p>}
    {data.payments>0&&<>
      {rows(data.totals)}
      {data.months.map(month=><details className="unified-evidence-row" key={month.month}>
        <summary>{tr('Work month','工作月份')} · {month.month}</summary>{rows(month)}
      </details>)}
    </>}
  </details>;
}
