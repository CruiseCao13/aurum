import {accountKey,exactDecimal,roundRatio,type Book} from './journal.ts';
import type {BankRow} from './evidence.ts';

export interface TransferPlan<T> {
  sent:T[];
  received:T[];
  from:BankRow['currency'];
  to:BankRow['currency'];
  sentAmount:bigint;
  receivedAmount:bigint;
  lastSend:string;
  fx?:NonNullable<BankRow['fx']>;
}

export function planTransfers<T extends {row:BankRow}>(rows:T[],book:Book):TransferPlan<T>[] {
  const chart=new Map(book.accounts.map(account => [account.id,account]));
  const groups=new Map<string,T[]>();
  for (const item of rows) {
    if (item.row.type !== 'transfer' || !item.row.transferRef) continue;
    const members=groups.get(item.row.transferRef) ?? [];
    members.push(item);
    groups.set(item.row.transferRef,members);
  }
  const plans:TransferPlan<T>[]=[];
  for (const members of groups.values()) {
    const sent=members.filter(item => BigInt(item.row.amount) < 0n);
    const received=members.filter(item => BigInt(item.row.amount) > 0n);
    if (!sent.length || !received.length || (sent.length > 1 && received.length > 1)) continue;
    const out=sent[0].row;
    const incoming=received[0].row;
    if (out.account === incoming.account) continue;
    const legOk = (leg:BankRow,base:BankRow,other:BankRow) =>
      leg.account === base.account && leg.currency === base.currency &&
      (leg.counterparty === other.account||!leg.counterparty&&sent.length===1&&received.length===1&&!!leg.transferRef&&leg.transferRef.length>=6&&/\d/.test(leg.transferRef));
    if (!sent.every(item => legOk(item.row,out,incoming)) || !received.every(item => legOk(item.row,incoming,out))) continue;
    if (!members.every(({row}) => {
      const account=chart.get(accountKey(row.account));
      return account?.role === 'asset' && account.currency === row.currency && account.ownership?.scope === 'included' &&
        account.ownership.ppm === 1000000 && (account.ownership.beneficial === 'personal' ||
          account.ownership.beneficial==='unknown'&&members.every(item=>item.row.counterparty)) &&
        !row.review&&!account.componentOf&&!account.security&&!account.profile?.archived&&!account.profile?.deletedAt;
    })) continue;
    const sends=sent.map(item => item.row.posted).sort();
    const receipts=received.map(item => item.row.posted).sort();
    const lastSend=sends.at(-1)!;
    if (lastSend > receipts[0] || Date.parse(receipts.at(-1)!)-Date.parse(sends[0]) > 10*86400000) continue;
    const sentAmount=sent.reduce((total,item) => total-BigInt(item.row.amount),0n);
    const receivedAmount=received.reduce((total,item) => total+BigInt(item.row.amount),0n);
    const fx=out.fx;
    if (out.currency === incoming.currency) {
      if (sentAmount !== receivedAmount || members.some(item => item.row.fx)) continue;
    } else {
      if (!fx || sent.length !== 1 || received.some(item => item.row.fx)) continue;
      const ratio=exactDecimal(fx.rate);
      if (roundRatio(sentAmount*ratio.coefficient,ratio.scale) !== receivedAmount) continue;
    }
    plans.push({sent,received,from:out.currency,to:incoming.currency,sentAmount,receivedAmount,lastSend,fx});
  }
  return plans;
}

// Candidate sets are for human review. Keep the original two-way uniqueness
// test on the full window, even when conflicting references hide an option.
export function transferCandidates<T extends {row:BankRow}>(items:T[],book:Pick<Book,'accounts'>) {
  const chart=new Map(book.accounts.map(account=>[account.id,account]));
  const groups=new Map<string,T[]>();
  const key=(row:BankRow,day:number,amount:bigint)=>[row.currency,day,amount].join('/');
  const day=(row:BankRow)=>Date.parse(row.posted)/86400000;
  for(const item of items) {
    const row=item.row,account=chart.get(accountKey(row.account));
    if(row.type!=='transfer'||row.review||row.fx||account?.role!=='asset'||account.currency!==row.currency||
      account.ownership?.scope!=='included'||account.ownership.ppm!==1000000||account.ownership.beneficial!=='personal'||
      account.profile?.archived||account.profile?.deletedAt||account.security||account.componentOf) continue;
    const id=key(row,day(row),BigInt(row.amount));
    const entries=groups.get(id)??[];
    entries.push(item);
    groups.set(id,entries);
  }
  function windowFor(item:T) {
    const value=BigInt(item.row.amount);
    const buckets:T[][]=[];
    for(let lag=0;lag<=3;lag++) {
      const matches=groups.get(key(item.row,day(item.row)+(value<0n?lag:-lag),-value));
      if(matches?.length) buckets.push(matches);
    }
    return buckets;
  }
  const options:{sent:T;receipts:T[];unique:boolean;truncated:boolean}[]=[];
  for(const group of groups.values()) {
    if(BigInt(group[0].row.amount)>=0n) continue;
    const window=windowFor(group[0]);
    if(!window.length) continue;
    const outgoingUnique=window.length===1&&window[0].length===1;
    for(const sent of group) {
      const a=sent.row,receipts:T[]=[];
      // Bound work in a dense equal-amount bucket. Manual review still lists
      // every movement. A truncated set can never authorise a pair.
      let scanned=0,truncated=false;
      outer:for(const bucket of window) for(const received of bucket) {
        if(++scanned>48||receipts.length>=12) {truncated=true;break outer;}
        const b=received.row;
        if(a.account===b.account||a.transferRef&&b.transferRef&&a.transferRef!==b.transferRef) continue;
        receipts.push(received);
      }
      if(!receipts.length) continue;
      const reverse=outgoingUnique?windowFor(receipts[0]):[];
      const unique=!truncated&&reverse.length===1&&reverse[0].length===1&&reverse[0][0]===sent;
      options.push({sent,receipts,unique,truncated});
    }
  }
  return options;
}

export function transferPairs<T extends {row:BankRow}>(items:T[],book:Book) {
  const chart=new Map(book.accounts.map(account=>[account.id,account]));
  const pairs:{sent:T;received:T;namedBroker:boolean}[]=[];
  for(const {sent,receipts,unique} of transferCandidates(items,book)) {
    if(!unique) continue;
    const received=receipts[0],a=sent.row,b=received.row;
    const named=(bank:BankRow,broker:BankRow)=>{
      if(!/^(?:DBS|POSB|DBS\/POSB|OCBC|UOB)$/i.test(bank.institution)) return false;
      const target=chart.get(accountKey(broker.account))!;
      if((target.profile?.kind??target.ownership?.purpose)!=='investment') return false;
      const tiger=/\bTIGER BROKERS?\b/i.test(bank.description),moomoo=/\b(?:MOOMOO|FUTU SG)\b/i.test(bank.description);
      return tiger!==moomoo&&broker.institution.toLowerCase()===(tiger?'tiger':'moomoo')&&
        (!target.profile?.institution||target.profile.institution.toLowerCase()===broker.institution.toLowerCase());
    };
    pairs.push({sent,received,namedBroker:named(a,b)||named(b,a)});
  }
  return pairs;
}
