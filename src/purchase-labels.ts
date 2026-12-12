import type {PurchaseCategory} from './finance/purchase-rules.ts';
import type {Translate} from './WorkspaceForms.tsx';

const labels:Record<PurchaseCategory,[string,string]>={
  groceries:['Groceries','超市日用'],dining:['Dining','餐饮'],transport:['Transport','交通'],
  housing:['Housing','住房'],telecom:['Telecom','通讯'],fitness:['Fitness','健身'],shopping:['Shopping','购物'],
  entertainment:['Entertainment','娱乐'],education:['Education','教育'],medical:['Medical','医疗'],
  insurance:['Insurance','保险'],fees:['Fees','手续费'],remittance:['Remittance','汇款'],other:['Other','其他'],
  vending:['Vending machines','自动售货机']
};
export function purchaseLabel(category:PurchaseCategory,tr:Translate) {
  return tr(...labels[category]);
}
