import {useState} from 'react';
import {purchaseCategories,purchaseGroups,type PurchaseCategory} from './finance/purchase-rules.ts';
import type {EvidenceDocument} from './finance/evidence.ts';
import type {Currency} from './core.ts';
import type {Translate} from './WorkspaceForms.tsx';
import {purchaseLabel} from './purchase-labels.ts';

const pageSize=10;
export function PurchaseReview({docs,tr,rules,changes,change,busy,format}:{docs:EvidenceDocument[];tr:Translate;
  rules:Map<string,PurchaseCategory>;changes:Map<string,PurchaseCategory>;format:(value:bigint,c:Currency)=>string;
  change:(key:string,category?:PurchaseCategory)=>void;busy:boolean}) {
  const [open,setOpen]=useState(false);
  const [filter,setFilter]=useState('all');
  const [search,setSearch]=useState('');
  const [limit,setLimit]=useState(pageSize);
  const {groups,ungrouped}=purchaseGroups(docs,rules);
  if(!groups.length) return null;
  const missing=groups.filter(g=>!g.category&&!changes.has(g.key));
  const changed=groups.filter(g=>changes.has(g.key));
  const rows=(list:typeof groups)=>list.reduce((n,g)=>n+g.entries.length,0);
  const query=search.normalize('NFKC').trim().toUpperCase();
  const visible=groups.filter(g=>(filter==='all'||filter==='changed'&&changes.has(g.key)||
    filter==='missing'&&!g.category&&!changes.has(g.key)||filter==='repeat'&&g.entries.length>1)&&g.name.includes(query));
  function counts(list:typeof groups) {
    const total=rows(list);
    return tr(list.length+' merchant'+(list.length===1?'':'s')+' · '+total+' purchase'+(total===1?'':'s'),
      list.length+' 个商户 · '+total+' 笔消费');
  }
  return <details className="unified-evidence-row purchase-review" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>{tr('Purchase categories','消费分类')} · {counts(groups)}
      <small>{docs.length>1&&tr('Across the selected files · ','合并核对本批文件 · ')}
        {tr('Uncategorised','未细分')} {counts(missing)}</small>
      {!!changed.length&&<small>{tr('Edits pending confirmation','更改待确认')} · {counts(changed)}</small>}
      {!!ungrouped&&<small>{ungrouped} {tr('purchases without a reliable merchant excluded from groups','笔消费缺少可靠商户名，未分组')}</small>}
    </summary>
    {open&&<div className="form">
      <small>{tr('Each choice applies to this merchant, source account and currency. Confirming an import saves the rule. Totals include preview rows before duplicate checks.',
        '同一商户、来源账户和币种只选一次。确认入账后保存规则。合计按预览流水计算，尚未扣除可能的重复交易。')}</small>
      <label>{tr('Find merchant','查找商户')}<input type="search" autoComplete="off" value={search} onChange={e=>{setSearch(e.target.value);setLimit(pageSize);}}/></label>
      <label>{tr('Show purchases','筛选消费')}<select value={filter} onChange={e=>{setFilter(e.target.value);setLimit(pageSize);}}>
        <option value="all">{tr('All merchants','全部商户')}</option>
        <option value="missing">{tr('Uncategorised','未细分')}</option>
        <option value="repeat">{tr('Repeated merchants','重复出现的商户')}</option>
        <option value="changed">{tr('Edits pending confirmation','更改待确认')}</option>
      </select></label>
      {!visible.length&&<small>{tr('No merchants in this view.','没有符合条件的商户。')}</small>}
      {visible.slice(0,limit).map(({key,name,category,total,entries})=>{
        const first=entries[0].row;
        return <div className="purchase-group" key={key}>
          <label><span dir="auto">{name} · {entries.length}</span>
            <select disabled={busy} value={changes.get(key)??category??''}
              onChange={e=>change(key,(e.target.value||undefined) as PurchaseCategory|undefined)}>
              <option value="">{tr('Default','默认分类')}</option>
              {purchaseCategories.map(c=><option key={c} value={c}>{purchaseLabel(c,tr)}</option>)}
            </select>
          </label>
          <small>{changes.has(key)?tr('Edited','已更改'):rules.has(key)?tr('Saved rule','已保存规则'):
            category?tr('Suggested','自动建议'):tr('Uncategorised','未细分')}</small>
          {changes.has(key)&&<button type="button" className="text-action" disabled={busy}
            onClick={()=>change(key)}>{tr('Undo edit','撤销更改')}</button>}
          <details>
            <summary>{first.institution} · {format(total,first.currency)} · {tr('See entries','查看明细')}</summary>
            <ul>{entries.map(({doc,row,index})=><li key={doc.id+'/'+index}>
              <strong>{row.posted} · {format(BigInt(row.amount),row.currency)}</strong>
              <small dir="auto">{doc.name} · {row.location?'P'+row.location.page+' R'+row.location.row:'#'+(index+1)}</small>
              <small dir="auto">{row.description}</small>
            </li>)}</ul>
          </details>
        </div>;
      })}
      {visible.length>limit&&<button className="secondary compact" type="button" onClick={()=>setLimit(limit+pageSize)}>
        {tr('Show more merchants','查看更多商户')} · {limit} / {visible.length}
      </button>}
    </div>}
  </details>;
}
