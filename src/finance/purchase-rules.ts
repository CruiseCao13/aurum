import {z} from 'zod';
import type {BankRow,EvidenceDocument} from './evidence.ts';
import {merchantName} from './documents/bank-common.ts';

export const purchaseCategories=['groceries','dining','transport','housing','telecom','fitness','shopping',
  'entertainment','education','medical','insurance','fees','remittance','other'] as const;
export type PurchaseCategory=typeof purchaseCategories[number];
export const purchaseChoices=z.array(z.strictObject({
  index:z.number().int().min(0).max(999),category:z.enum(purchaseCategories)
})).min(1).max(1000);

export function merchantKey(row:BankRow) {
  if(row.type!=='expense'||BigInt(row.amount)>=0n||row.review) return;
  const name=merchantName(row.description);
  if(name.length<3||name.includes('[REDACTED]')||!/[\p{L}]{2}/u.test(name)) return;
  return JSON.stringify([row.institution,row.sourceAccount??row.account,row.currency,name]);
}

// Only an explicit selection in a confirmed batch creates a rule. A reversal
// removes its effect without rewriting any older event or external profile.
export function purchaseRules(rows:BankRow[]) {
  const rules=new Map<string,PurchaseCategory>();
  for(const row of rows) {
    const key=merchantKey(row);
    if(key&&row.savedCategory) rules.set(key,row.savedCategory);
  }
  return rules;
}

export function classifyPurchases(doc:EvidenceDocument,prior:BankRow[],choices:z.infer<typeof purchaseChoices>=[]) {
  if(!doc.rows||!['sg-bank-columns-v2','dbs-posb-text-v1','sg-bank-csv-v1'].includes(doc.parser)) {
    if(choices.length) throw new Error('invalid_rule_preview');
    return doc;
  }
  const rules=purchaseRules(prior),selected=new Map<string,number>();
  for(const {index,category} of choices) {
    const row=doc.rows[index],key=row&&merchantKey(row);
    if(!key||selected.has(key)) throw new Error('invalid_rule_preview');
    selected.set(key,index);
    rules.set(key,category);
  }
  const rows=doc.rows.map((row,index)=>{
    const key=merchantKey(row),category=key&&rules.get(key);
    if(!key||!category) return row;
    return {...row,category,savedCategory:selected.get(key)===index?category:undefined};
  });
  return {...doc,rows};
}
