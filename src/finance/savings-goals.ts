import {z} from 'zod';
import {currencies,isDate,type Currency} from '../core.ts';
import {roundRatio} from './journal.ts';

export const goalChange=z.strictObject({
  month:z.string().refine(value=>isDate(value+'-01')&&value>='1900-01'),
  currency:z.enum(currencies),target:z.string().regex(/^[1-9]\d{0,11}$/).nullable()
});
export type GoalChange=z.infer<typeof goalChange>;
const key=(goal:GoalChange)=>goal.currency+'/'+goal.month;
export const savingsGoals=z.array(goalChange).max(600).refine(rows=>new Set(rows.map(key)).size===rows.length);

export function setGoal(schedule:GoalChange[],change:GoalChange) {
  return savingsGoals.parse([...schedule.filter(row=>key(row)!==key(change)),change]
    .sort((a,b)=>key(a).localeCompare(key(b))));
}

// A new amount applies from the selected month until the next change in
// this currency. A null change stops tracking without erasing prior targets.
export function goalProgress(schedule:GoalChange[],row:{currency:Currency;month:string;savings:string},complete:boolean) {
  let latest:GoalChange|undefined;
  for(const item of schedule) {
    if(item.currency===row.currency&&item.month<=row.month&&(!latest||item.month>latest.month)) latest=item;
  }
  const target=latest?.target??null;
  return {target,progress:target&&complete?String(roundRatio(BigInt(row.savings)*10000n,BigInt(target))):null};
}
