import {z} from 'zod';
import {singaporeDate,type Currency} from '../core.ts';
import {LedgerReads} from './ledger-reads.ts';
import {UnifiedEvidence} from './unified-evidence.ts';
import {archiveId,SegmentedArchives,verifyBackupZip} from './segments.ts';
import {HttpError} from './state.ts';
import type {Encryption} from './crypto.ts';
import type {IncrementalLedger} from './incremental.ts';
import type {LedgerStorage} from './ledger-storage.ts';

const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const lifetime=10*60*1000;
const proofSchema=z.strictObject({
  id:archiveId,through:z.number().int().nonnegative(),revision:z.number().int().nonnegative(),
  expires:z.number().int(),headerHash:z.string().regex(/^[a-f0-9]{64}$/)
});
const permitSchema=proofSchema.extend({nonce:z.uuid()});
const tokenSchema=z.string().min(1).max(2048);
export const prepareResetBody=z.strictObject({proof:tokenSchema});
export const confirmResetBody=z.strictObject({permit:tokenSchema,confirmation:z.literal('erase-test-ledger')});

export class TestLedger {
  private readonly storage;
  private readonly db;
  private readonly ledger;
  private readonly key;
  private readonly archives;
  constructor(db:LedgerStorage,ledger:IncrementalLedger,key:Encryption,archives?:SegmentedArchives) {
    this.storage=db;this.db=db.withSession('first-primary');this.ledger=ledger;this.key=key;this.archives=archives;
  }
  private async open<T extends {expires:number}>(schema:z.ZodType<T>,token:string,purpose:string) {
    let claim:T;
    try {claim=schema.parse(JSON.parse(decoder.decode(await this.key.open(token,purpose))));}
    catch {throw new HttpError(422,'invalid_reset_proof');}
    if(claim.expires<Date.now()) throw new HttpError(409,'reset_proof_expired');
    return claim;
  }
  private seal(claim:unknown,purpose:string) {
    return this.key.seal(encoder.encode(JSON.stringify(claim)),purpose);
  }
  private resetReceipt() {
    return this.db.prepare('SELECT permit,previous_revision FROM ledger_test_reset WHERE singleton=1')
      .first<{permit:string;previous_revision:number}>();
  }
  private async sameRevision(claim:Pick<z.infer<typeof proofSchema>,'revision'|'through'>) {
    const head=await this.ledger.assertReadable();
    return head.mode==='active'&&head.revision===claim.revision&&head.sequence===claim.through;
  }
  async verify(bytes:Uint8Array) {
    const restored=await verifyBackupZip(this.key,bytes);
    const {counts,revision,through,id,headerHash}=restored;
    let proof:string|null=null;
    if(this.archives&&revision!==undefined&&counts.accounts+counts.events+counts.evidence>0&&
       !await this.resetReceipt().catch(()=>null)&&await this.sameRevision({revision,through}).catch(()=>false)&&
       await this.archives.headerMatches(id,headerHash).catch(()=>false)) {
      proof=await this.seal({id,through,revision,headerHash,expires:Date.now()+lifetime},'test-ledger/verified');
    }
    return {counts,proof};
  }
  async prepare(token:string) {
    if(!this.archives) throw new HttpError(404,'not_found');
    const proof=await this.open(proofSchema,token,'test-ledger/verified');
    if(await this.resetReceipt()) throw new HttpError(409,'test_reset_used');
    if(!await this.sameRevision(proof)||!await this.archives.headerMatches(proof.id,proof.headerHash)) {
      throw new HttpError(409,'reset_revision_changed');
    }
    return {permit:await this.seal({...proof,nonce:crypto.randomUUID()},'test-ledger/authorize')};
  }
  async confirmEmpty(revision:number,currency:Currency) {
    if(!this.archives) throw new HttpError(404,'not_found');
    const receipt=await this.resetReceipt();
    if(!receipt||receipt.previous_revision+1!==revision) throw new HttpError(409,'reset_revision_changed');
    const reads=new LedgerReads(this.storage,this.ledger);
    const today=singaporeDate(),month=today.slice(0,7);
    const [view,activity,documents,history,report,snapshots]=await Promise.all([
      this.ledger.overview(month),this.ledger.activity({limit:1}),
      new UnifiedEvidence(this.storage,this.ledger).workspace(),reads.wealthHistory(currency,'ALL',today),
      reads.report(month+'-01',today),reads.snapshots(currency)
    ]);
    if(view.revision!==revision||!view.emptyAfterReset||view.sequence||view.chart.length||view.balances.length||view.monthly.length||
       activity.events.length||documents.evidence.documents.length||documents.evidence.batches.length||documents.evidence.links.length||
       documents.originals.length||documents.exceptions.length||history.points.length||snapshots.length||
       report.revision!==revision||report.currencies.length||report.unclassified||report.categories.length||
       (await this.ledger.assertReadable()).revision!==revision) throw new HttpError(409,'empty_check_incomplete');
    return {view};
  }
  async reset(token:string) {
    if(!this.archives) throw new HttpError(404,'not_found');
    const proof=await this.open(permitSchema,token,'test-ledger/authorize');
    const prior=await this.resetReceipt();
    if(prior?.permit===proof.nonce) return {revision:prior.previous_revision+1};
    if(prior) throw new HttpError(409,'test_reset_used');
    if(!await this.sameRevision(proof)) throw new HttpError(409,'reset_revision_changed');
    try {
      // The migration trigger guards the revision and performs all deletions in this statement.
      await this.db.prepare('INSERT INTO ledger_test_reset (singleton,permit,archived_id,previous_revision) VALUES (1,?,?,?)')
        .bind(proof.nonce,proof.id,proof.revision).all();
    } catch(error) {
      const receipt=await this.resetReceipt();
      if(receipt?.permit===proof.nonce) return {revision:receipt.previous_revision+1};
      if(receipt) throw new HttpError(409,'test_reset_used');
      if(!await this.sameRevision(proof)) throw new HttpError(409,'reset_revision_changed');
      throw error;
    }
    return {revision:proof.revision+1};
  }
}
