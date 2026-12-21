import type {JournalAccount} from '../journal.ts';
import {isDate} from '../../core.ts';
import {accountAlias,statementDescription} from './bank-common.ts';
import {amount} from './layout.ts';
import type {BankExport} from './bank-csv.ts';

export type HeldPayment={row:number;reason:'external'|'status'|'direction'|'details'};
export const isWallet=(name:string)=>name==='Alipay'||name==='WeChat Pay';

export function walletMatches(provider:string,account:JournalAccount) {
  const name=account.profile?.institution??'';
  if(!isWallet(provider)) return !isWallet(name);
  return name===provider&&account.currency==='CNY'&&account.role==='asset'&&account.profile?.kind==='cash'&&
    account.ownership?.scope==='included'&&account.ownership.beneficial==='personal'&&account.ownership.ppm===1000000&&
    !account.security&&!account.componentOf&&!account.profile.archived&&!account.profile.deletedAt;
}

// Only the wallet's own balance is a ledger account. A card charge may be
// present on a bank statement, so it cannot also be a wallet cash movement.
export async function walletExport(lines:string[][]):Promise<BankExport|undefined> {
  const start=lines.findIndex(line=>line.includes('交易时间')&&line.includes('收/支'));
  if(start<1||start>50) return;
  const meta=lines.slice(0,start).flat();
  const wechat=meta.some(text=>/^微信支付账单/.test(text));
  const alipay=meta.some(text=>/^支付宝(?:交易|账单)/.test(text));
  if(wechat===alipay) return;
  // Never reinterpret an explicitly foreign export as CNY.
  if(meta.some(text=>/^(?:账单)?币种\s*[:：]/.test(text)&&
    !/^(?:账单)?币种\s*[:：]\s*(?:人民币|CNY|RMB)$/i.test(text))) throw new Error('invalidWalletCurrency');
  const institution=wechat?'WeChat Pay':'Alipay';
  const columns=lines[start].map(field=>field.normalize('NFKC').trim());
  const field=(...options:string[])=>{
    const matches=columns.flatMap((c,i)=>options.includes(c)?[i]:[]);
    if(matches.length!==1) throw new Error('invalidWalletColumn');
    return matches[0];
  };
  const time=field('交易时间'),direction=field('收/支'),status=field('交易状态','当前状态');
  const method=field('收/付款方式','支付方式'),price=field('金额(元)','金额'),party=field('交易对方');
  const detail=field('商品说明','商品'),kind=field('交易分类','交易类型'),reference=field('交易订单号','交易单号');
  const identifiers=meta.flatMap(text=>{
    const match=/^(?:支付宝账号|微信号|账号)\s*[:：]\s*\[?([^\]\s]+)\]?$/.exec(text);
    return match?[match[1]]:[];
  });
  if(new Set(identifiers).size>1) throw new Error('multipleWalletAccounts');
  // A display name provides no stable account identity. Require selection
  // again if a reliable account identifier was not provided.
  const owner=identifiers[0];
  const account=owner&&owner.length>=5&&!/[*•]/.test(owner)?await accountAlias(institution,owner):'unbound-wallet';
  const entries:BankExport['entries']=[];
  const held:HeldPayment[]=[];
  const ids=new Set<string>();
  if(lines.length-start-1>1000) throw new Error('walletLimit');
  for(let i=start+1;i<lines.length;i++) {
    const line=lines[i];
    const hold=(reason:HeldPayment['reason'])=>held.push({row:i+1,reason});
    if(line.slice(columns.length).some(Boolean)||line.length<=Math.max(time,direction,status,method,price,party,detail,kind,reference)) {
      hold('details');continue;
    }
    if(!/^(?:支付成功|交易成功|已收款|已转账|对方已收钱|已存入零钱)$/.test(line[status])) {hold('status');continue;}
    if(line[method]!== (wechat?'零钱':'余额')) {hold('external');continue;}
    if(!['收入','支出'].includes(line[direction])) {hold('direction');continue;}
    const parts=/^(\d{4}-\d{2}-\d{2}) ([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.exec(line[time]);
    const id=line[reference];
    let units:bigint;
    try {units=amount(line[price].replace(/^[¥￥]\s*/,''));} catch {hold('details');continue;}
    if(!parts||!isDate(parts[1])||units<=0n||!/^[a-zA-Z0-9_-]{8,80}$/.test(id)||!line[kind]) {hold('details');continue;}
    if(ids.has(id)) throw new Error('duplicateWalletId');
    ids.add(id);
    const out=line[direction]==='支出';
    const description=statementDescription([line[kind],line[party],line[detail]].filter(Boolean).join(' '));
    const type=/转账|提现|充值/.test(line[kind])?'transfer':
      out&&/^(?:商户消费|餐饮美食|日用百货|交通出行|购物消费)$/.test(line[kind])?'expense':'unknown';
    // Hash the exact identifier. Case must be preserved for distinct orders.
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(institution+'/'+id));
    entries.push({institution,account,description,reference:'order/'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join(''),
      posted:parts[1],activity:{date:parts[1]},amount:String(out?-units:units),type});
  }
  if(!entries.length&&!held.length) return;
  entries.sort((a,b)=>a.posted.localeCompare(b.posted));
  return {institution,account,currency:'CNY',entries,held};
}
