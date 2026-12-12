import type {BankRow} from '../evidence.ts';

export function statementDescription(value:string) {
  return value.normalize('NFKC').replace(/[\p{Cc}\p{Cf}]/gu,' ').trim().replace(/\s+/g,' ')
    .replace(/\b(?:\d[ -]?){12,19}\b/g,'[redacted]').replace(/\d{12,}/g,'[redacted]').slice(0,180);
}

export function classify(description:string,signed:bigint):BankRow['type'] {
  if(signed>0n&&/^(?:(?:GIRO|IBG|GIRO CREDIT|INWARD GIRO)[ :/-]+)?(?:SALARY|PAYROLL|WAGES|SALA)\b/i.test(description)) return 'salary';
  if(signed<0n&&/^(?:POSB |DBS |OCBC )?(?:VISA (?:DEBIT|PURCHASE)|MASTERCARD PURCHASE|PAY OTHER BK VS\/MC|(?:DEBIT )?CARD TRANSACTION|NETS QR)\b/i.test(description)) return 'expense';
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

export function merchantCategory(row:BankRow) {
  if(row.category||row.type!=='expense') return row.category;
  const merchant=row.description.replace(/^(?:(?:DEBIT )?CARD (?:PURCHASE|TRANSACTION)|POINT[ -]OF[ -]SALE TRANSACTION|NETS(?: PURCHASE| QR)|POS PURCHASE|VISA(?: PURCHASE| DEBIT)|MASTERCARD PURCHASE)\s*[-:]*\s*/i,'');
  if(/^(?:NTUC FAIRPRICE|FAIRPRICE|SHENG SIONG|COLD STORAGE)\b/i.test(merchant)) return 'groceries';
  if(/^(?:SIMPLYGO|BUS\/MRT|TRANSITLINK|EZ-LINK)\b/i.test(merchant)) return 'transport';
  if(/^(?:SINGTEL|STARHUB|SIMBA TELECOM)\b/i.test(merchant)) return 'telecom';
}
