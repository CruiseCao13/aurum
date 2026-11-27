import {balancesOn,type Book,type JournalEvent} from '../src/finance/journal.ts';
import {journalMonthlyFlows} from '../src/finance/migration.ts';
import {valueOn} from '../src/finance/operations.ts';
import type {Account} from '../src/core.ts';

const accounts:Account[]=[{id:'synthetic',name:'Synthetic account',kind:'bank',currency:'SGD',opening:'0'}];
function times(run:()=>void) {
  run();
  const values=Array.from({length:9},() => {const start=performance.now();run();return +(performance.now()-start).toFixed(3);}).sort((a,b)=>a-b);
  return {medianMs:values[4],worstMs:values[8]};
}
for(const count of [1000,10000,100000]) {
  const book:Book={version:2,accounts:[
    {id:'account/synthetic',currency:'SGD',role:'asset',ownership:{registration:[],beneficial:'personal',ppm:1000000,scope:'included',purpose:'fixture'}},
    {id:'income',currency:'SGD',role:'income'}
  ],events:Array.from({length:count},(_,i):JournalEvent=>({
    id:'synthetic-'+i,kind:'income',posted:i%2?'2026-11-01':'2026-10-15',recordedAt:'2026-11-27T00:00:00Z',sourceKeys:[],
    postings:[{account:'account/synthetic',units:'1299'},{account:'income',units:'-1299'}]
  }))};
  const run=()=>{
    const current=balancesOn(book,'2026-11-27');
    valueOn(book,'2026-11-27','SGD',{quote:()=>undefined},current);
    journalMonthlyFlows(book,accounts,'2026-11','SGD');
  };
  const current=balancesOn(book,'2026-11-27');
  const total=valueOn(book,'2026-11-27','SGD',{quote:()=>undefined},current);
  const flows=journalMonthlyFlows(book,accounts,'2026-11','SGD');
  const readDerived=times(()=>{
    if(current.get('account/synthetic')!==total.total || flows.income<=0n) throw new Error('Invalid projection');
  });
  console.log(JSON.stringify({count,analytics:times(run),cachedProjection:readDerived,history:times(()=>{balancesOn(book,'2026-10-31');}),
    journalBytes:Buffer.byteLength(JSON.stringify(book)),rssMB:+(process.memoryUsage().rss/1024/1024).toFixed(1)}));
}
