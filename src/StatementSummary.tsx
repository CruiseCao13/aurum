import type {Currency} from './core.ts';
import type {EvidenceDocument} from './finance/evidence.ts';
import {cleanStatement} from './finance/history.ts';
import type {Payroll} from './finance/payroll.ts';
import type {Translate} from './WorkspaceForms.tsx';

type Props={tr:Translate;format:(n:bigint,currency:Currency)=>string};

export function StatementSummary({doc,format,tr}:{doc:EvidenceDocument}&Props) {
  const {report,rows,statementCheck}=doc;
  if(!report||!rows||!statementCheck||doc.brokerage) return null;
  let credits=0n,debits=0n;
  for(const row of rows) {
    const n=BigInt(row.amount);
    if(n>0n) credits+=n;
    else debits-=n;
  }
  const money=(n:bigint)=>format(n,report.currency);
  return <div className="statement-summary">
    <small>{report.from} – {report.to} · {report.currency}</small>
    <dl>
      <div><dt>{tr('Opening balance','期初余额')}</dt><dd>{money(BigInt(report.opening))}</dd></div>
      <div><dt>{tr('Closing balance','期末余额')}</dt><dd>{money(BigInt(report.closing))}</dd></div>
      <div><dt>{tr('Money in','流入合计')}</dt><dd>{money(credits)}</dd></div>
      <div><dt>{tr('Money out','流出合计')}</dt><dd>{money(debits)}</dd></div>
    </dl>
    {cleanStatement(doc)?<small className="verified-note">{tr('Statement amounts balance','原件收支与余额相符')}</small>:
      <p role="alert" className="message error">{tr('Statement discrepancy','原件对账差额')} · {money(BigInt(statementCheck.discrepancy))}
        {!!statementCheck.mismatch.length&&' · '+tr('Check','请核对')+' '+statementCheck.mismatch.slice(0,6).join(', ')}</p>}
  </div>;
}

export function PayrollDetails({slip,format,tr,linked}:{slip:Payroll;linked?:boolean}&Props) {
  const labels:Record<Payroll['lines'][number]['type'],string>={
    base:tr('Basic pay','基本工资'),fixedAllowance:tr('Fixed allowance','固定津贴'),overtime:tr('Overtime','加班费'),
    offDayOvertime:tr('Off-day overtime','非工作日加班费'),restDay:tr('Rest day','休息日工资'),shift:tr('Shift','轮班津贴'),
    splitShift:tr('Split shift','分班津贴'),allowance:tr('Allowance','津贴'),bonus:tr('Bonus','奖金'),
    thirteenth:tr('13th month','第十三个月工资'),arrears:tr('Arrears','补发工资'),deduction:tr('Deduction','扣款')
  };
  const money=(n:bigint)=>format(n,slip.currency);
  return <div className="statement-summary">
    <small>{tr('Pay date','发薪日期')} · {slip.paidOn.date} · {slip.currency}</small>
    <dl>
      <div><dt>{tr('Net pay','实发工资')}</dt><dd>{money(BigInt(slip.net))}</dd></div>
      <div><dt>{tr('Gross pay','应发工资')}</dt><dd>{money(BigInt(slip.gross))}</dd></div>
    </dl>
    <details className="unified-evidence-row">
      <summary>{tr('Pay items','工资明细')} · {slip.lines.length}</summary>
      <ul className="statement-lines">{slip.lines.map((line,i)=><li key={i}>
        <span>{line.workMonth} · {labels[line.type]}{line.hours&&' · '+line.hours+tr(' h',' 小时')}{line.multiplier&&' × '+line.multiplier}</span>
        <strong>{money(BigInt(line.paid)*(line.type==='deduction'?-1n:1n))}</strong>
      </li>)}</ul>
    </details>
    <small>{linked===undefined?tr('Links to the bank payment without adding income twice.','仅关联银行工资流水，不重复计入收入。'):
      linked?tr('Linked to bank payment','已关联银行工资流水'):tr('Waiting for a matching salary payment','待匹配银行工资流水')}</small>
  </div>;
}
