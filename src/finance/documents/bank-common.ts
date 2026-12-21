import type {BankRow} from '../evidence.ts';

export function statementDescription(value:string) {
  return value.normalize('NFKC').replace(/[\p{Cc}\p{Cf}]/gu,' ').trim().replace(/\s+/g,' ')
    .replace(/\b(?:\d[ -]?){12,19}\b/g,'[redacted]').replace(/\d{12,}/g,'[redacted]').slice(0,180);
}

export function classify(description:string,signed:bigint):BankRow['type'] {
  if(signed>0n&&/^(?:(?:GIRO|IBG|GIRO CREDIT|INWARD GIRO)[ :/-]+)?(?:SALARY|PAYROLL|WAGES|SALA)\b/i.test(description)) return 'salary';
  if(signed<0n&&/^(?:POSB |DBS |OCBC |UOB )?(?:VISA (?:DEBIT|PURCHASE)|MASTERCARD PURCHASE|PAY OTHER BK VS\/MC|(?:DEBIT )?CARD TRANSACTION|NETS QR)\b/i.test(description)) return 'expense';
  if(signed>0n&&/^(?:BONUS )?INTEREST(?: EARNED| CREDIT)?\b/i.test(description)) return 'interest';
  if(signed>0n&&/^(?:DEBIT )?CARD REFUND\b/i.test(description)) return 'refund';
  if(signed<0n&&/^(?:POINT[ -]OF[ -]SALE|POS PURCHASE|(?:DEBIT )?CARD PURCHASE|NETS PURCHASE)\b/i.test(description)) return 'expense';
  if(signed<0n&&/^(?:MONTHLY )?(?:ACCOUNT FEE|SERVICE CHARGE|BANK CHARGE)\b/i.test(description)) return 'fee';
  if(/^(?:FAST|GIRO|PAYNOW|IBG|TRANSFER|FUNDS TRANSFER)\b.*\b(?:TIGER BROKERS?|MOOMOO|FUTU SG)\b/i.test(description)) return 'transfer';
  if(/^(?:PAYMENT\s*\/\s*TRANSFER|REMITTANCE TRANSFER|INTERNAL TRANSFER|TRANSFER(?: TO| FROM)?|FAST TRANSFER|FUNDS TRANSFER|INTERBANK TRANSFER|FAST PAYMENT TO|FAST PAYMENT FROM|FAST PAYMENT\s*\/\s*RECEIPT|(?:INWARD|OUTWARD) TELEGRAPHIC TRANSFER|TRANSFER VIA FAST|PAYNOW TRANSFER|FAST (?:TO|FROM))\b/i.test(description)) return 'transfer';
  return 'unknown';
}

export async function accountAlias(institution:string,account:string) {
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(institution.replace(/^(?:POSB|DBS\/POSB)$/,'DBS')+':'+account.toUpperCase())));
  const alias='pdf-'+Array.from(hash.slice(0,12),part=>part.toString(16).padStart(2,'0')).join('');
  return alias;
}

// Keep branch identifiers. Remove only the card network envelope and a
// terminal country/date marker, never arbitrary digits in a merchant name.
export function merchantName(description:string) {
  // The redaction belongs to the network reference only in this exact
  // envelope. A redaction inside a merchant must still prevent learning.
  return description.normalize('NFKC').toUpperCase().replace(/\s+/g,' ').trim()
    .replace(/^(?:POINT[ -]OF[ -]SALE TRANSACTION )?NETS QR PAYMENT \[REDACTED\](?: |$)/,'')
    .replace(/^(?:(?:DEBIT )?CARD (?:PURCHASE|TRANSACTION)|POINT[ -]OF[ -]SALE TRANSACTION|NETS(?: PURCHASE| QR)|POS PURCHASE|VISA(?: PURCHASE| DEBIT)|MASTERCARD PURCHASE)\s*[-:]*\s*/,'')
    .replace(/\s+SGP?\s+\d{1,2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)$/,'').trim();
}

export function merchantCategory(row:BankRow) {
  if(row.category||row.type!=='expense') return row.category;
  const merchant=merchantName(row.description);
  if(/^(?:NTUC FAIRPRICE|FAIRPRICE|SHENG SIONG|COLD STORAGE)\b/i.test(merchant)) return 'groceries';
  if(/^(?:SIMPLYGO|BUS\/MRT|TRANSITLINK|EZ-LINK)\b/i.test(merchant)) return 'transport';
  if(/^(?:SINGTEL|STARHUB|SIMBA TELECOM)\b/i.test(merchant)) return 'telecom';
  if(/\b(?:SUPERMARKET|GROCERY|GROCERIES|HYPERMARKET|MINI ?MART|MINI MARKET|SUPERMART|CONVENIENCE STORE|GROCERS)\b/.test(merchant)) return 'groceries';
  if(/\b(?:RESTAURANT|FOOD COURT|FOODCOURT|CAFE|COFFEE SHOP|BAKERY|EATERY|HAWKER|NOODLES?|FAST FOOD|PIZZERIA|BURGER|COFFEE|BUBBLE TEA|DRINKS STALL|CHICKEN RICE|FOOD CENTRE)\b/.test(merchant)) return 'dining';
  if(/\b(?:FOOD (?:STALL|CENTRE|HALL|HOUSE|VILLAGE)|COOKED FOOD|FASTFOOD|COFFEESHOP|KOPI ?TIAM|EATING HOUSE|CANTEEN|CAFETERIA|BISTRO|DINING|PIZZA|SUSHI|DIM SUM|HOT POT|DUMPLINGS?|STEAMBOAT|PRATA|JUICE BAR|DRINKS?|TEAHOUSE|ICE CREAM|CONFECTIONERY)\b/.test(merchant)) return 'dining';
  // A vending machine describes the channel, not its contents.
  if(/\bVENDING\b/.test(merchant)) return 'vending';
  if(/^(?:BUS\/MRT|TRANSITLINK|MRT |TAXI |PUBLIC TRANSPORT|TRAIN TICKET)/.test(merchant)) return 'transport';
  if(/\b(?:GYM|FITNESS CENTRE|FITNESS CLUB)\b/.test(merchant)) return 'fitness';
  if(/\b(?:CINEMA|MOVIE TICKETS|THEATRE)\b/.test(merchant)) return 'entertainment';
  if(/\b(?:TUITION FEES|SCHOOL FEES|UNIVERSITY FEES)\b/.test(merchant)) return 'education';
  if(/\b(?:CLINIC|HOSPITAL|DENTAL|PHARMACY)\b/.test(merchant)) return 'medical';
  if(/\bINSURANCE PREMIUM\b/.test(merchant)) return 'insurance';
  if(/\b(?:DEPARTMENT STORE|ONLINE SHOPPING)\b/.test(merchant)) return 'shopping';
}

// An identifier may be repeated on a continuation line. Conflicting values
// must never let the first occurrence authorize an automatic transfer.
export function transferReference(description:string) {
  const refs=new Set(Array.from(description.matchAll(/\b(?:transfer\s+)?ref(?:erence)?\s*[:#]\s*([A-Z0-9_.:-]{3,50})(?=\s|$)/gi),m=>m[1]));
  return refs.size===1?[...refs][0]:undefined;
}
