import {useState} from 'react';
import {merchantCategory,merchantName} from './finance/documents/bank-common.ts';
import {merchantKey,purchaseCategories,type PurchaseCategory} from './finance/purchase-rules.ts';
import type {EvidenceDocument} from './finance/evidence.ts';
import type {Translate} from './WorkspaceForms.tsx';

export function PurchaseReview({doc,tr,rules,change,busy}:{doc:EvidenceDocument;tr:Translate;
  rules:Map<string,PurchaseCategory>;change:(key:string,category?:PurchaseCategory)=>void;busy:boolean}) {
  const [open,setOpen]=useState(false);
  if(!doc.rows||!['sg-bank-columns-v2','dbs-posb-text-v1','sg-bank-csv-v1'].includes(doc.parser)) return null;
  const groups=new Map<string,{name:string;count:number;category?:string}>();
  for(const row of doc.rows) {
    const key=merchantKey(row);
    if(!key) continue;
    const group=groups.get(key);
    if(group) group.count++;
    else groups.set(key,{name:merchantName(row.description),count:1,category:rules.get(key)??merchantCategory(row)});
  }
  if(!groups.size) return null;
  const labels:Record<PurchaseCategory,string>={
    groceries:tr('Groceries','超市日用'),dining:tr('Dining','餐饮'),transport:tr('Transport','交通'),
    housing:tr('Housing','住房'),telecom:tr('Telecom','通讯'),fitness:tr('Fitness','健身'),shopping:tr('Shopping','购物'),
    entertainment:tr('Entertainment','娱乐'),education:tr('Education','教育'),medical:tr('Medical','医疗'),
    insurance:tr('Insurance','保险'),fees:tr('Fees','手续费'),remittance:tr('Remittance','汇款'),other:tr('Other','其他')
  };
  return <details className="unified-evidence-row" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>{tr('Purchase categories','消费分类')} · {groups.size} {tr('merchants','个商户')}</summary>
    {open&&<div className="form">
      <small>{tr('Changes apply to this merchant on this source account and currency. Confirming saves them for future imports.',
        '修改会应用于同来源账户、同币种的相同商户。确认入账后保存，以后自动沿用。')}</small>
      {[...groups].sort(([,a],[,b])=>b.count-a.count).map(([key,group])=><label key={key}>
        <span dir="auto">{group.name} · {group.count}</span>
        <select disabled={busy} value={group.category??''} onChange={e=>change(key,(e.target.value||undefined) as PurchaseCategory|undefined)}>
          <option value="">{tr('Default','默认分类')}</option>
          {purchaseCategories.map(c=><option key={c} value={c}>{labels[c]}</option>)}
        </select>
      </label>)}
    </div>}
  </details>;
}
