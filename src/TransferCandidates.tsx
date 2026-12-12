import {useState} from 'react';
import type {Currency} from './core.ts';
import {bankSource,type BankRow,type EvidenceDocument} from './finance/evidence.ts';
import {cleanStatement} from './finance/history.ts';
import {accountKey,type JournalAccount} from './finance/journal.ts';
import {transferCandidates} from './finance/transfer-plan.ts';
import type {reviewableTransfers} from './finance/transfer-review.ts';
import type {Translate} from './WorkspaceForms.tsx';

type Transfers=ReturnType<typeof reviewableTransfers>;
type Entry=Transfers['pending'][number]&{source?:string};
type Option={sent:Entry;receipts:Entry[];unique:boolean;truncated:boolean};
type Draft={doc:EvidenceDocument;account:string};
type Common={chart:JournalAccount[];tr:Translate;format:(value:bigint,c:Currency)=>string};
type Pending={transfers:Transfers;busy:boolean;confirm:(keys:string[])=>void};
type Preview={drafts:Draft[];prior:BankRow[];pending:Transfers['pending']};

// A preview can compare new rows with earlier unresolved transfers. It does
// not generate journal actions. The ledger recomputes matches after posting.
function fromDrafts({drafts,prior,pending}:Preview,accounts:JournalAccount[]):Option[] {
  const unresolved=new Set(pending.map(item=>item.key));
  const seen=new Set<string>();
  const items:{row:BankRow;key:string;source?:string}[]=[];
  for(const row of prior) {
    if(row.type!=='transfer'||row.review) continue;
    const key=bankSource(row);
    if(!seen.has(key)&&unresolved.has(key)) items.push({row,key});
    seen.add(key);
  }
  for(const {doc,account} of drafts) {
    if(!account.startsWith('account/')||!doc.rows||doc.brokerage||doc.statementCheck&&!cleanStatement(doc)) continue;
    for(const row of doc.rows) {
      if(row.type!=='transfer'||row.review) continue;
      const key=bankSource(row);
      if(!seen.has(key)) items.push({row:{...row,account:account.slice(8)},key,source:doc.name});
      seen.add(key);
    }
  }
  const entry=({row,key,source}:typeof items[number]):Entry=>({...row,key,source});
  return transferCandidates(items,{accounts}).filter(group=>group.sent.source||group.receipts.some(item=>item.source))
    .map(group=>({...group,sent:entry(group.sent),receipts:group.receipts.map(entry)}));
}

function fromLedger(transfers:Transfers):Option[] {
  const pending=new Map(transfers.pending.map(item=>[item.key,item]));
  const unique=transfers.suggestions.map(([sent,received])=>({sent,receipts:[received],unique:true,truncated:false}));
  const ambiguous=(transfers.alternatives??[]).flatMap(group=>{
    const sent=pending.get(group.sent);
    const receipts=group.receipts.flatMap(key=>pending.get(key)??[]);
    return sent&&receipts.length?[{sent,receipts,unique:false,truncated:group.truncated}]:[];
  });
  return [...unique,...ambiguous];
}

export function TransferCandidates(props:Common&(Preview|Pending)) {
  const {chart,tr,format}=props;
  const [open,setOpen]=useState(false);
  const [limit,setLimit]=useState(8);
  const preview='drafts' in props;
  const groups=preview?fromDrafts(props,chart):fromLedger(props.transfers);
  if(!groups.length) return null;
  const entry=(item:Entry)=><div>
    <strong>{item.posted} · {format(BigInt(item.amount),item.currency)}</strong>
    <p dir="auto">{chart.find(account=>account.id===accountKey(item.account))?.label??item.account} · {item.description}</p>
    {preview&&<small dir="auto">{item.source??tr('Earlier unpaired transfer','账本中尚未配对的转账')}</small>}
  </div>;
  return <details className="unified-evidence-row transfer-candidates" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>{preview?tr('Possible transfers before import','导入前核对转账'):tr('Review transfer candidates','核对转账候选')} · {groups.length}
      <small>{tr('Outgoing entries with possible receipts within 3 days','有同币种、同金额且三天内到账候选的转出流水')}</small>
    </summary>
    {open&&<div className="form">
      <small>{preview?tr('Preview only. Check ownership and references. Import recalculates candidates after duplicate checks.',
        '此处仅预览。请核对收付款账户归属和参考号，导入去重后会重新匹配。'):
        tr('Confirm only transfers between your own accounts. Each entry can be paired once.',
          '只确认本人账户间的转账。一笔流水只能配对一次。')}</small>
      {groups.slice(0,limit).map(({sent,receipts,unique,truncated})=><div className="form purchase-group" key={sent.key}>
        <strong>{unique?tr('Possible internal transfer','可能是账户间转账'):
          tr('Multiple possible matches. Check both sides.','存在多个候选，请核对双方流水。')}</strong>
        {entry(sent)}
        {receipts.map(receipt=>{
          const days=(Date.parse(receipt.posted)-Date.parse(sent.posted))/86400000;
          return <div key={receipt.key}>
            <small>{days===0?tr('Same day','当日到账'):tr('Days until receipt','到账间隔（天）')+' · '+days}</small>
            {entry(receipt)}
            {!preview&&<button className="secondary compact" type="button" disabled={props.busy}
              onClick={()=>props.confirm([sent.key,receipt.key])}>{tr('Confirm this pair','确认这两笔属于同一转账')}</button>}
          </div>;
        })}
        {truncated&&<small>{tr('Only some options shown. Check all entries under Transfer matches.',
          '候选较多，仅显示部分。可在转账匹配中核对全部流水。')}</small>}
      </div>)}
      {groups.length>limit&&<button type="button" className="secondary compact" onClick={()=>setLimit(limit+8)}>
        {tr('Show more candidates','查看更多候选')}</button>}
    </div>}
  </details>;
}
