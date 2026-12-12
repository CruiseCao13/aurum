import type {BankRow} from '../evidence.ts';

export type DateIssue={
  code:'invalidDocumentDate'|'invalidStatementBookingDate'|'missingStatementRowDate';
  field:'date'|'activity'|'value';
  page:number;
  line:number;
};

// Local only. Preview rows deliberately lack account, source key and running
// balance. They cannot be submitted to the ledger as a parsed document.
export class BankDateError extends Error {
  issues:DateIssue[];
  preview:Pick<BankRow,'posted'|'amount'|'currency'|'description'|'location'>[];
  period:{from:string;to:string};
  institution:string;
  constructor(issues:DateIssue[],rows:BankRow[],period:{from:string;to:string},institution:string) {
    super(issues[0].code);
    this.issues=issues;
    this.preview=rows.map(({posted,amount,currency,description,location})=>({posted,amount,currency,description,location}));
    this.period=period;
    this.institution=institution;
  }
}
