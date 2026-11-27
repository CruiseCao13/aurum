import {bankSource,rowLocator,type BankRow,type Evidence,type EvidenceDocument,validateEvidence} from './evidence.ts';
import {accountKey,append,balancesOn,reversal,systemAccount,type Book,type JournalAccount,type JournalEvent,type Moment} from './journal.ts';
import {exchange,movement,pair,type Batch,type Header} from './operations.ts';
import {planTransfers} from './transfer-plan.ts';
import {bankOverlap} from './bank-overlap.ts';
import {cleanStatement,dayBefore} from './history.ts';
import {singaporeDate} from '../core.ts';

type Located = {row:BankRow;document:string;locator:string};
export type Exception = {id:string;reason:'unknown'|'transfer'|'account'|'duplicate'|'payroll'|'unposted';document:string;locator:string;row?:BankRow;event?:string};
type Decision = Evidence['decisions'][number];
type Choice = Exclude<Decision['action'],'undo'>;
const activeEvents = (book:Book) => {
  const reversed = new Set(book.events.flatMap(event => event.reverses ? [event.reverses] : []));
  return book.events.filter(event => !event.reverses && !reversed.has(event.id));
};
const locatedRows = (docs: EvidenceDocument[]): Located[] =>
  docs.flatMap(doc => (!doc.statementCheck || cleanStatement(doc))
    ? doc.rows?.map((row,i) => ({row,document:doc.id,locator:rowLocator(row,i)})) ?? [] : []);
const confirmedDocs = (evidence:Evidence,id?:string) => {
  const accepted = new Set(evidence.batches.filter(item => item.status === 'confirmed' || item.id === id).flatMap(item => item.documents));
  return evidence.documents.filter(doc => accepted.has(doc.id));
};
const locatorId = (item:Located) => item.document+'/'+item.locator;
const accountFor = (book:Book,row:BankRow) => book.accounts.find(account =>
  account.id === accountKey(row.account) && account.role === 'asset' && account.currency === row.currency);
function sameMoment(first?:Moment,second?:Moment) {
  return !first||!second||(first.date===second.date&&
    (!('instant' in first)||!('instant' in second)||Date.parse(first.instant)===Date.parse(second.instant)));
}
function richerMoment(first?:Moment,second?:Moment) {
  return first&&('instant' in first||!second)?first:second;
}
function sameBankTransaction(first:BankRow,second:BankRow) {
  return first.account === second.account && first.amount === second.amount && first.currency === second.currency &&
    first.posted === second.posted && sameMoment(first.activity,second.activity) &&
    sameMoment(first.booking,second.booking)&&sameMoment(first.settled,second.settled)&&
    (!first.value || !second.value || first.value === second.value) &&
    (!first.balance || !second.balance || first.balance === second.balance) &&
    (!first.counterparty || !second.counterparty || first.counterparty === second.counterparty) &&
    (!first.transferRef || !second.transferRef || first.transferRef === second.transferRef) &&
    (!first.fx || !second.fx || (first.fx.rate === second.fx.rate && first.fx.source === second.fx.source)) &&
    (first.type === second.type || first.type === 'unknown' || second.type === 'unknown');
}
const uniqueBankRows = (items:Located[]) => {
  const unique = new Map<string,Located>();
  const conflicts = new Set<string>();
  for (const item of items) {
    const key = bankSource(item.row);
    const first = unique.get(key);
    if (!first) unique.set(key,item);
    else if (!sameBankTransaction(first.row,item.row)) conflicts.add(key);
    else unique.set(key,{...first,row:{...first.row,type:first.row.type === 'unknown' ? item.row.type : first.row.type,
      activity:richerMoment(first.row.activity,item.row.activity),booking:richerMoment(first.row.booking,item.row.booking),
      settled:richerMoment(first.row.settled,item.row.settled),
      value:first.row.value ?? item.row.value,counterparty:first.row.counterparty ?? item.row.counterparty,
      transferRef:first.row.transferRef ?? item.row.transferRef,fx:first.row.fx ?? item.row.fx}});
  }
  return {unique,conflicts};
};
function difference(a:string,b:string) {return (Date.parse(b)-Date.parse(a))/86400000;}

function bankEvent(header:Header,account:JournalAccount,row:BankRow):Batch {
  const amount = BigInt(row.amount);
  const unknown = ['unknown','transfer','refund'].includes(row.type);
  const role = unknown ? 'suspense' : amount > 0n ? 'income' : 'expense';
  const kind = unknown ? 'unknown' : role as 'income'|'expense';
  const offset = systemAccount(role,row.currency,unknown ? 'pending/'+header.id : role+'/'+(row.category??row.type));
  return {accounts:[offset],events:[pair(header,kind,amount > 0n ? account : offset,amount > 0n ? offset : account,amount > 0n ? amount : -amount)]};
}

export function confirmBatch(book:Book,evidence:Evidence,id:string,at:string, checkTransit=true) {
  const batch = evidence.batches.find(item => item.id === id);
  if (!batch || batch.status === 'reversed') throw new Error('invalidEvidence');
  if (batch.status === 'confirmed') return {book,evidence};
  const compare=bankOverlap(confirmedDocs(evidence));
  const pendingIds=new Set(batch.documents);
  evidence={...evidence,documents:evidence.documents.map(doc=>{
    if(!pendingIds.has(doc.id)||!doc.rows?.length) return doc;
    const reviewed=structuredClone(doc);
    // Rows in the same pending batch are equally authoritative. The conflict
    // pass below holds both when their provider identifiers disagree on facts.
    compare(reviewed,false);
    return reviewed;
  })};
  const docs = confirmedDocs(evidence,id);
  const located = locatedRows(docs).filter(item=>!item.row.review);
  const {unique,conflicts} = uniqueBankRows(located);
  const sources = new Map(book.events.flatMap(event => event.sourceKeys.map(key => [key,event] as const)));
  const priorSources = new Set(sources.keys());
  const approved = new Set(activeEvents(book).map(event => event.id));
  const pendingDocs = new Set(batch.documents);
  const today = singaporeDate(new Date(at));
  const ready = (item:Located) => !item.row.review && !conflicts.has(bankSource(item.row)) &&
    item.row.posted <= today && Boolean(accountFor(book,item.row)) &&
    !accountFor(book,item.row)?.profile?.archived;
  const candidates = [...unique.values()].filter(ready);
  const accounts:JournalAccount[] = [];
  const events:JournalEvent[] = [];
  const matchLinks:Evidence['links'] = [];
  const link = (document:string,locator:string,event:string) => ({document,locator,event});
  const links = [...evidence.links];
  const linkOnce = (relation:Evidence['links'][number]) => {
    if (!links.some(item => item.document === relation.document && item.locator === relation.locator && item.event === relation.event)) links.push(relation);
  };
  const add = (item:Located,entry:Batch) => {
    const key = bankSource(item.row);
    accounts.push(...entry.accounts);
    events.push(...entry.events);
    sources.set(key,entry.events[0]);
    approved.add(entry.events[0].id);
  };
  const header = (item:Located):Header => ({
    id:'evidence/'+bankSource(item.row),posted:item.row.posted,recordedAt:at,sourceKeys:[bankSource(item.row)],
    dates:{activity:item.row.activity,booking:item.row.booking,settled:item.row.settled,value:item.row.value ? {date:item.row.value} : undefined},
    memo:item.row.description
  });

  for (const plan of planTransfers(candidates,book)) {
    const sides=[...plan.sent,...plan.received];
    if (!sides.some(item => pendingDocs.has(item.document))) continue;
    const prior = sides.map(item => sources.get(bankSource(item.row)));
    if (prior.every(Boolean) || prior.some((event,index) => event && (
      event.kind !== 'unknown' || !approved.has(event.id) || latestDecision(evidence,bankSource(sides[index].row))?.event
    ))) continue;
    const flow=bankSource(plan.sent[0].row);
    for (const [index,item] of sides.entries()) {
      const date = header(item);
      const original = prior[index];
      const amount = BigInt(item.row.amount);
      const outgoing=amount < 0n;
      if (!original) {
        add(item,movement(outgoing ? date : {...date,dates:{...date.dates,settled:item.row.settled}},
          outgoing ? 'send' : 'receive',accountFor(book,item.row)!,flow,outgoing ? -amount : amount));
      } else {
        const suspense = book.accounts.find(account => account.role === 'suspense' &&
          original.postings.some(line => line.account === account.id))!;
        const transit = systemAccount('transit',item.row.currency,'transit/'+flow);
        const event = {...pair({...date,id:'match/'+original.id+'/'+id,sourceKeys:[]},'classify',
          outgoing ? transit : suspense,outgoing ? suspense : transit,outgoing ? -amount : amount),flow};
        accounts.push(transit);
        events.push(event);
        for (const locatedItem of located.filter(candidate => bankSource(candidate.row) === bankSource(item.row))) {
          matchLinks.push(link(locatedItem.document,locatedItem.locator,event.id));
        }
      }
    }
    if (plan.fx) {
      const batch=exchange({id:'exchange/'+flow,posted:plan.lastSend,recordedAt:at,sourceKeys:[]},
        flow,plan.from,plan.to,plan.sentAmount,plan.receivedAmount,plan.fx.rate,plan.fx.source);
      accounts.push(...batch.accounts);
      events.push(...batch.events);
    }
  }
  const newRows=candidates.filter(item=>pendingDocs.has(item.document)&&!sources.has(bankSource(item.row)));
  for (const item of newRows.filter(item=>item.row.type!=='refund')) {
    add(item,bankEvent(header(item),accountFor(book,item.row)!,item.row));
  }
  const bookedRefunds=new Map<string,bigint>();
  const chart=new Map([...book.accounts,...accounts].map(row=>[row.id,row]));
  for(const event of activeEvents(book)) {
    if(event.kind!=='refund'||!event.flow) continue;
    const offset=event.postings.find(line=>chart.get(line.account)?.role==='expense');
    if(offset) bookedRefunds.set(event.flow,(bookedRefunds.get(event.flow)??0n)-BigInt(offset.units));
  }
  for (const item of newRows.filter(item=>item.row.type==='refund')) {
    const row=item.row,account=accountFor(book,row)!,amount=BigInt(row.amount);
    const reference=/^CARD REFUND REF ([A-Za-z0-9_.:-]{1,80})$/i.exec(row.description)?.[1];
    const key=reference?bankSource({...row,reference}):null;
    const original=key&&!conflicts.has(key)?sources.get(key):undefined;
    const offset=original?.kind==='expense'&&approved.has(original.id)&&original.posted&&original.posted<=row.posted&&
      original.postings.length===2?original.postings.find(line=>chart.get(line.account)?.role==='expense'):undefined;
    const expense=offset?chart.get(offset.account):undefined;
    const debit=original?.postings.find(line=>line.account===account.id);
    const flow=original?'refund/'+original.id:'';
    const already=bookedRefunds.get(flow)??0n;
    if(expense&&expense.currency===row.currency&&debit&&already+amount<=-BigInt(debit.units)) {
      add(item,{accounts:[],events:[{...pair(header(item),'refund',account,expense,amount),flow}]});
      bookedRefunds.set(flow,already+amount);
    } else add(item,bankEvent(header(item),account,row));
  }
  for (const item of located) {
    const event = sources.get(bankSource(item.row));
    if (event && approved.has(event.id) && !conflicts.has(bankSource(item.row))) linkOnce(link(item.document,item.locator,event.id));
  }
  for (const relation of matchLinks) linkOnce(relation);
  for (const doc of docs) {
    const detail = doc.payroll;
    if (!detail) continue;
    const matches = candidates.filter(({row}) => (row.account === detail.account||row.sourceAccount === detail.account) && row.currency === detail.slip.currency &&
      (row.reference === detail.slip.bankReference || row.referenceKind==='observed' || doc.exchange?.payrollDetail && detail.slip.bankReference.startsWith('unmatched/')) && row.type === 'salary' && BigInt(row.amount) === BigInt(detail.slip.net) &&
      Math.abs(difference(detail.slip.paidOn.date,row.posted)) <= 7);
    const event = matches.length === 1 ? sources.get(bankSource(matches[0].row)) : undefined;
    if (event && approved.has(event.id) && (pendingDocs.has(doc.id) || !priorSources.has(bankSource(matches[0].row)))) {
      linkOnce(link(doc.id,'P1',event.id));
    }
  }
  const images=new Map(docs.filter(doc => doc.format === 'image').map(doc => [doc.id,doc]));
  const observations=docs.flatMap(doc => doc.imageExtract ? [doc.imageExtract] : []);
  for (const observation of observations) {
    if (!images.has(observation.imageHash) || observations.filter(item => item.imageHash === observation.imageHash).length !== 1) continue;
    for (const item of observation.observations) {
      const source=bankSource(item);
      const event=sources.get(source);
      const candidate=unique.get(source)?.row;
      if (event && approved.has(event.id) && !conflicts.has(source) && candidate?.posted === item.posted &&
        candidate.currency === item.currency && candidate.amount === item.amount &&
        event.postings.some(line => line.account === accountKey(candidate.account) && line.units === item.amount)) {
        linkOnce(link(observation.imageHash,item.locator,event.id));
      }
    }
  }
  const posted = append(book,accounts,events,checkTransit);
  const next:Evidence = {...evidence,links,batches:evidence.batches.map(item => item.id === id
    ? {...item,status:'confirmed',events:events.map(event => event.id)} : item)};
  return {book:posted,evidence:validateEvidence(next,posted)};
}

function latestDecision(evidence:Evidence,id:string) {
  const undone = new Set(evidence.decisions.flatMap(item => item.reverses ? [item.reverses] : []));
  return evidence.decisions.findLast(item => item.item === id && item.action !== 'undo' && !undone.has(item.id));
}

export function exceptions(book:Book,evidence:Evidence):Exception[] {
  const docs = confirmedDocs(evidence);
  const items = locatedRows(docs);
  const {unique,conflicts} = uniqueBankRows(items.filter(item=>!item.row.review));
  const active = new Map(activeEvents(book).map(event => [event.id,event]));
  const links = new Map(evidence.links.filter(item => active.has(item.event)).map(item => [item.document+'/'+item.locator,item.event]));
  const result:Exception[] = items.filter(item=>item.row.review).map(item=>({
    id:locatorId(item),reason:'duplicate',document:item.document,locator:item.locator,row:item.row
  }));
  for (const [key,item] of unique) {
    const event = active.get(links.get(locatorId(item)) ?? '');
    const reason = item.row.review||conflicts.has(key) ? 'duplicate' : !accountFor(book,item.row) ? 'account' :
      event?.kind === 'unknown' ? (item.row.type === 'transfer' ? 'transfer' : 'unknown') : !event ? 'unposted' : undefined;
    if (reason && (reason === 'duplicate' || !latestDecision(evidence,key)?.event)) {
      result.push({id:key,reason,document:item.document,locator:item.locator,row:item.row,event:event?.id});
    }
  }
  for (const doc of docs) {
    if (doc.payroll && !links.has(doc.id+'/P1')) result.push({id:'payroll/'+doc.id,reason:'payroll',document:doc.id,locator:'P1'});
  }
  return result;
}

export function decide(book:Book,evidence:Evidence,itemId:string,action:Choice,id:string,at:string,counterAccount?:string, checkTransit=true) {
  const item = exceptions(book,evidence).find(candidate => candidate.id === itemId);
  if (!item || (action !== 'defer' && item.reason !== 'unknown' && item.reason !== 'transfer') || evidence.decisions.some(decision => decision.id === id)) throw new Error('invalidEvidence');
  const original = book.events.find(event => event.id === item.event);
  let next = book;
  let event:JournalEvent | undefined;
  if (action !== 'defer' && action !== 'transfer') {
    if (!original || !item.row) throw new Error('invalidEvidence');
    const chart = new Map(book.accounts.map(account => [account.id,account]));
    const suspense = chart.get(original.postings.find(line => chart.get(line.account)?.role === 'suspense')?.account ?? '');
    if (!suspense) throw new Error('invalidEvidence');
    const debit = BigInt(item.row.amount) < 0n;
    const other = action === 'loan' ? chart.get(counterAccount ?? '') :
      systemAccount(action,item.row.currency,action+'/confirmed');
    if (!other || other.currency !== suspense.currency ||
      (action === 'loan' ? other.role !== (debit ? 'asset' : 'liability') :
        action !== (debit ? 'expense' : 'income'))) throw new Error('invalidEvidence');
    event = pair({id,posted:original.posted!,recordedAt:at,sourceKeys:[],memo:original.memo},
      'classify',debit ? other : suspense,debit ? suspense : other,debit ? -BigInt(item.row.amount) : BigInt(item.row.amount));
    next = append(book,[other],[event],checkTransit);
  }
  const decision:Decision = {id,item:itemId,at,action,event:event?.id};
  const links = event ? [...evidence.links,{document:item.document,locator:item.locator,event:event.id}] : evidence.links;
  return {book:next,evidence:validateEvidence({...evidence,links,decisions:[...evidence.decisions,decision]},next)};
}

export function undoDecision(book:Book,evidence:Evidence,itemId:string,id:string,at:string, checkTransit=true) {
  const previous = latestDecision(evidence,itemId);
  if (!previous) throw new Error('invalidEvidence');
  const original = book.events.find(event => event.id === previous.event);
  const event = original ? reversal(original,id,original.posted!,at) : undefined;
  const next = event ? append(book,[],[event],checkTransit) : book;
  const decision:Decision = {id,item:itemId,at,action:'undo',event:event?.id,reverses:previous.id};
  return {book:next,evidence:validateEvidence({...evidence,decisions:[...evidence.decisions,decision]},next)};
}

export function undoBatch(book:Book,evidence:Evidence,id:string,at:string, checkTransit=true) {
  const batch = evidence.batches.find(item => item.id === id);
  if (!batch || batch.status !== 'confirmed') throw new Error('invalidEvidence');
  const batchRows = locatedRows(evidence.documents.filter(doc => batch.documents.includes(doc.id)));
  if (batchRows.some(item => latestDecision(evidence,bankSource(item.row))?.event)) throw new Error('undoClassificationFirst');
  const events = book.events.filter(event => batch.events.includes(event.id));
  const next = append(book,[],events.map((event,index) => reversal(event,'revoke/'+id+'/'+index,event.posted!,at)),checkTransit);
  return {book:next,evidence:validateEvidence({...evidence,batches:evidence.batches.map(item => item.id === id
    ? {...item,status:'reversed',reversedAt:at} : item)},next)};
}

export type BalanceReport = NonNullable<EvidenceDocument['report']>;
export function reconcileBalance(book:Book,report:BalanceReport) {
  const account = book.accounts.find(item => item.id === accountKey(report.account) && item.currency === report.currency);
  if (!account) return null;
  const previousDay = dayBefore(report.from);
  const ledgerOpening = balancesOn(book,previousDay).get(account.id)!;
  const ledgerClosing = balancesOn(book,report.to).get(account.id)!;
  const movement = ledgerClosing-ledgerOpening;
  const calculated = BigInt(report.opening)+movement;
  const difference = BigInt(report.closing)-calculated;
  const openingDifference = BigInt(report.opening)-ledgerOpening;
  return {reported:BigInt(report.closing),ledgerOpening,ledgerClosing,movement,calculated,difference,openingDifference,
    status:difference === 0n && openingDifference === 0n ? 'verified' as const : 'unresolved' as const};
}

export function uncoveredMonths(reports:BalanceReport[],from:string,to:string) {
  const result:string[] = [];
  const date = new Date(from+'-01');
  while (date.toISOString().slice(0,7) <= to) {
    const start = date.toISOString().slice(0,10);
    date.setUTCMonth(date.getUTCMonth()+1);
    const end = new Date(date.getTime()-86400000).toISOString().slice(0,10);
    if (!reports.some(report => report.from <= start && report.to >= end)) result.push(start.slice(0,7));
  }
  return result;
}
