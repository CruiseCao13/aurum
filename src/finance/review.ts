import {bankSource,ruleDescription,validateEvidence,type BankRow,type Evidence,type VerifiedRule} from './evidence.ts';
import {decide} from './reconciliation.ts';
import type {Book} from './journal.ts';

const undone = (evidence:Evidence,id:string) => evidence.decisions.some(item => item.reverses === id);
function sameScope(rule:VerifiedRule,row:BankRow) {
  return rule.institution === row.institution && rule.account === row.account &&
    rule.currency === row.currency && rule.description === ruleDescription(row.description) &&
    (rule.action === 'expense') === (BigInt(row.amount) < 0n);
}
export function suggestRule(evidence:Evidence,row:BankRow) {
  if (row.type !== 'unknown') return undefined;
  const match=evidence.rules?.filter(rule => !rule.disabledAt && !undone(evidence,rule.decision) && sameScope(rule,row));
  return match?.length === 1 ? match[0] : undefined;
}

export function rememberRule(book:Book,evidence:Evidence,decisionId:string,id:string,at:string) {
  const decision=evidence.decisions.find(item => item.id === decisionId);
  if (!decision || !decision.event || undone(evidence,decision.id) ||
    (decision.action !== 'income' && decision.action !== 'expense')) throw new Error('invalidRule');
  const row=evidence.documents.flatMap(item => item.rows ?? []).find(row =>
    bankSource(row) === decision.item && row.type === 'unknown');
  if (!row || !ruleDescription(row.description) || suggestRule(evidence,row)) throw new Error('invalidRule');
  const rule:VerifiedRule={id,decision:decisionId,at,institution:row.institution,account:row.account,
    currency:row.currency,description:ruleDescription(row.description),action:decision.action};
  return {book,evidence:validateEvidence({...evidence,rules:[...(evidence.rules ?? []),rule]},book)};
}

export function disableRule(book:Book,evidence:Evidence,id:string,at:string) {
  if (!evidence.rules?.some(rule => rule.id === id && !rule.disabledAt)) throw new Error('invalidRule');
  return {book,evidence:validateEvidence({...evidence,rules:evidence.rules.map(rule =>
    rule.id === id ? {...rule,disabledAt:at} : rule)},book)};
}

export function decideMany(book:Book,evidence:Evidence,items:{id:string;action:'income'|'expense'|'defer'}[],batch:string,at:string) {
  if (!items.length || new Set(items.map(item => item.id)).size !== items.length) throw new Error('invalidEvidence');
  return items.reduce((result,item,index) => decide(result.book,result.evidence,item.id,item.action,batch+'/'+index,at),{book,evidence});
}
