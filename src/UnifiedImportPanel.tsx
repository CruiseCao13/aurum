import {TransferCandidates} from './TransferCandidates.tsx';
import {PurchaseReview} from './PurchaseReview.tsx';
import {purchaseSelections,purchaseRules,type PurchaseCategory} from './finance/purchase-rules.ts';
import {isWallet,walletMatches} from './finance/documents/wallet-csv.ts';
import {bindBankExport,nativeBankParser,type BankExport} from './finance/documents/bank-csv.ts';
import {StatementSummary,PayrollDetails} from './StatementSummary.tsx';
import {cleanStatement,statementBoundary} from './finance/history.ts';
import {usePdfPassword} from './usePdfPassword.tsx';
import {ManualPayslipReview,type PayslipMapping} from './ManualPayslipReview.tsx';
import {eligibleBrokerCashWallets} from './finance/broker-wallets.ts';
import {ManualStatementMapping} from './ManualStatementMapping.tsx';
import type {MappingInput} from './finance/manual-mapping.ts';
import {BankFieldReview,canCorrectBank} from './BankFieldReview.tsx';
import {correctBankRows,type BankEdits} from './finance/bank-corrections.ts';
import {BrokerActivity,BrokerStatementReview,brokerSelection,brokerTargets,emptyBrokerChoice,type BrokerChoice} from './BrokerStatementReview.tsx';
import {redactImport,type ImportTrace} from './finance/import-diagnostics.ts';
import {LedgerOriginal,saveDownload} from './LedgerOriginal.tsx';
import {CheckCircle2,FileText,Upload} from 'lucide-react';
import {useEffect,useRef,useState,type ChangeEvent} from 'react';
import {BankPdfCheck} from './BankPdfCheck.tsx';
import {momentInstant,type JournalAccount} from './finance/journal.ts';
import {parseAmount,singaporeDate,type Currency} from './core.ts';
import {maxBatchFiles,bankSource,EvidenceReadError,fileDigest,prepareEvidenceFile,rowLocator,type BankRow,type Evidence,type EvidenceDocument,type ScanPreview,type PdfReviewReason} from './finance/evidence.ts';
import {scanInBrowser} from './evidence-scans.ts';
import type {reviewableTransfers} from './finance/transfer-review.ts';
import type {Exception} from './finance/reconciliation.ts';
import {ruleBatchLimit,ruleImpact,suggestRule} from './finance/review.ts';
import {ExchangePreview,confirmExchange,exchangeIssue,explainExchange,previewExchange,type SelectedExchange} from './ExchangePreview.tsx';
import {exchangeLimit} from './finance/exchange-schema.ts';
import {institution,minor} from './finance/exchange.ts';
import {WorkspaceSheet} from './WorkspaceForms.tsx';
import {describeLedgerError,isLocalLedger,LedgerHttpError,requestV2,unifiedWrite,workspaceFetch} from './incremental-client.ts';

type Draft={retryDates?:import('./finance/evidence.ts').DateRetry;dateReview?:import('./finance/documents/bank-dates.ts').BankDateError;acceptAllocation?:true;diagnostics?:Awaited<ReturnType<typeof redactImport>>;bankCandidate?:EvidenceDocument;
  currencySource?:BankExport;reason?:PdfReviewReason;source?:string[][];bytes:ArrayBuffer;doc:EvidenceDocument;mime:string;id:string;scan?:ScanPreview};
type ReviewView={evidence:Evidence;originals:string[];exceptions:Exception[];pendingOverlaps?:Exception[];transfers?:ReturnType<typeof reviewableTransfers>;reports:Array<{id:string;canAnchor:boolean;result:{difference:string;status:string}|null}>};
const encode=(buffer:ArrayBuffer)=>{
  const bytes=new Uint8Array(buffer);
  const native=(bytes as Uint8Array&{toBase64?():string}).toBase64;
  if(native) return native.call(bytes);
  let binary='';
  for(let index=0;index<bytes.length;index+=8192) binary+=String.fromCharCode(...bytes.subarray(index,index+8192));
  return btoa(binary);
};
const mimes:Record<string,string>={pdf:'application/pdf',csv:'text/csv',json:'application/json',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg'};

export function UnifiedImportPanel({revision,masked=false,refresh,zh,format,chart,newAccount,openStatus}:{revision:number;masked?:boolean;refresh:()=>Promise<void>;zh:boolean;format:(n:bigint,c:Currency)=>string;chart:JournalAccount[];newAccount?:()=>void;openStatus:()=>void}) {
  const [context,setContext]=useState<ReviewView|null>(null);
  const [skipSuggestions,setSkipSuggestions]=useState<Record<string,boolean>>({});
  const [ruleSelection,setRuleSelection]=useState<Record<string,string[]>>({});
  const [transferKeys,setTransferKeys]=useState<string[]>([]);
  const [exchange,setExchange]=useState<SelectedExchange>();
  const [bankEdits,setBankEdits]=useState<Record<string,BankEdits>>({});
  const [overlapChoices,setOverlapChoices]=useState<Record<string,string>>({});
  const [brokers,setBrokers]=useState<Record<string,BrokerChoice>>({});
  const [payslips,setPayslips]=useState<Record<string,PayslipMapping|undefined>>({});
  const [mappings,setMappings]=useState<Record<string,MappingInput|undefined>>({});
  const [drafts,setDrafts]=useState<Draft[]>([]);
  const [scanChecks,setScanChecks]=useState<Record<string,{count:string;opening:string;closing:string}>>({});
  const [openings,setOpenings]=useState<Record<string,string>>({});
  const [categories,setCategories]=useState(new Map<string,PurchaseCategory>());
  const [assigned,setAssigned]=useState<Record<string,string>>({});
  const [remember,setRemember]=useState<Record<string,boolean>>({});
  const [failed,setFailed]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [removed,setRemoved]=useState(false);
  const [deleting,setDeleting]=useState<string>();
  const [signIn,setSignIn]=useState(false);
  const [visible,setVisible]=useState(20);
  const [issueFilter,setIssueFilter]=useState('all');
  const [issueQuery,setIssueQuery]=useState('');
  const [issueLimit,setIssueLimit]=useState(15);
  const [storageFault,setStorageFault]=useState(false);
  const field=useRef<HTMLInputElement>(null);
  const photos=useRef<HTMLInputElement>(null);
  const chooser=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const active=useRef(false);
  const tr=(en:string,han:string)=>zh?han:en;
  const {requestPassword,dialog}=usePdfPassword(tr);
  const dateMessages:Record<string,string>={
    missingStatementPeriod:tr('Check that the statement header and period are present.','未找到完整账期，请核对账单首页。'),
    ambiguousStatementPeriod:tr('The statement periods conflict. Check the account and header.','多个账期存在冲突，请核对账户和表头。'),
    invalidStatementPeriod:tr('Check the period boundaries. A lone as-at date must be month-end.',
      '账期起止日异常。只有截止日时，需核实是否为自然月末。'),
    invalidDocumentDate:tr('A date could not be resolved. Check the day, month and year.','日期无法唯一确定，请对照原件核对年月日。'),
    invalidStatementBookingDate:tr('Check the posting order and period boundaries.','入账日期超出账期或顺序异常，请核对入账列。'),
    missingStatementRowDate:tr('A movement has no readable date.','流水缺少可识别日期，请对照原件补充。')
  };
  const reviewMessages:Record<PdfReviewReason,string>={
    account:tr('Select a statement with one identifiable account.','请核对账单是否只包含一个可辨认的账户。'),
    period:tr('Check the statement period and transaction dates.','请核对账单期间和交易日期。'),
    currency:tr('The currency is missing, inconsistent or unsupported.','币种缺失、相互冲突或暂不支持。'),
    amount:tr('Check the amounts, signs and printed balances.','请核对金额、收支方向和原件余额。'),
    payroll:tr('Check the pay items, dates, gross pay and deductions.','请核对工资项目、发薪日、应发金额和扣款。'),
    summary:tr('Only a summary was found. Choose the file that includes transaction details.','只找到汇总信息，请选择包含交易明细的月结单。'),
    columns:tr('The deposit table is incomplete or its columns could not be separated. Check that all pages are included.','存款明细表不完整或无法分列，请检查是否包含全部页面。'),
    table:tr('The table could not be verified. Check the fields below.','无法核验表格，请在下方核对字段。')
  };
  const locale=zh?'zh-SG':'en-SG';
  const dateFormat=new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeZone:'UTC'});
  const timeFormat=new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Singapore'});
  function rows(doc:EvidenceDocument,limit:number) {
    if(!doc.rows?.length) return null;
    return <ul className="statement-lines">{doc.rows.slice(0,limit).map((row:BankRow,index)=>{
      const instant=momentInstant(row.activity);
      const day=row.activity?.date??row.posted;
      const date=instant?timeFormat.format(new Date(instant)):dateFormat.format(new Date(day+'T00:00:00Z'));
      return <li key={rowLocator(row,index)}>
        <time className="muted" dateTime={instant??day} title={instant}>{date}</time>
        <span dir="auto">{row.description}{row.dateFix&&<small>{tr('Date corrected','已核对日期')} · {row.dateFix}</small>}</span>
        <strong>{format(BigInt(row.amount),row.currency)}</strong>
        {doc.extraction==='ocr'&&row.observedBalance!==undefined&&<small>
          {tr('Posted','入账')} · {dateFormat.format(new Date(row.posted+'T00:00:00Z'))}
          {' · '+tr('Printed balance','原件余额')+' '}{format(BigInt(row.observedBalance),row.currency)}
        </small>}
      </li>;
    })}</ul>;
  }

  useEffect(()=>{
    let mounted=true;
    void requestV2<ReviewView>('evidence').then(next=>{if(mounted)setContext(next);},
      error=>{if(mounted)setFailed(describeLedgerError(error,zh));});
    return ()=>{mounted=false;};
  },[zh]);

  useEffect(()=>{
    const control=field.current,images=photos.current;
    const cancel=()=>{
      clearTimeout(chooser.current);
      setMessage(zh?'未选择文件。':'No file selected.');
    };
    control?.addEventListener('cancel',cancel);
    images?.addEventListener('cancel',cancel);
    return ()=>{images?.removeEventListener('cancel',cancel);control?.removeEventListener('cancel',cancel);clearTimeout(chooser.current);};
  },[zh]);

  async function synchronize() {
    await refresh();
    const next=await requestV2<ReviewView>('evidence');
    setContext(next);
    return next;
  }
  function showFailure(error:unknown,prefix='') {
    setStorageFault(error instanceof LedgerHttpError&&['storage_unavailable','encryption_unavailable','r2_get_failed','r2_put_failed'].includes(error.code??''));
    setSignIn(error instanceof LedgerHttpError&&error.code==='fresh_access_required');
    setFailed(prefix+describeLedgerError(error,zh));
  }
  async function perform(effect:()=>Promise<unknown>) {
    if(active.current) return;
    active.current=true;setBusy(true);setMessage('');setFailed('');setStorageFault(false);setSignIn(false);
    try {await effect();}
    catch(error) {
      setMessage('');
      if(error instanceof LedgerHttpError&&error.code==='revision_conflict') {
        try {
          await synchronize();
          setFailed(tr('The ledger changed. Review the refreshed data and try again.','账本已更新，请核对最新数据后重试。'));
          return;
        } catch { /* Preserve the original error if the latest data cannot be loaded. */ }
      }
      showFailure(error);
    }
    finally {active.current=false;setBusy(false);}
  }
  const itemised=(doc:EvidenceDocument)=>doc.parser==='smrt-payroll-items-v2'&&!!doc.payroll;
  const candidates=(doc:EvidenceDocument)=>chart.filter(item=>item.role==='asset'&&!item.componentOf&&!item.security&&!item.profile?.archived&&
    (!doc.rows?.length||walletMatches(doc.rows[0].institution,item))&&
    (doc.parser!==nativeBankParser||['bank','savings','cash'].includes(item.profile?.kind??'cash'))&&
    (itemised(doc)?doc.payroll!.slip.currency===item.currency&&['bank','savings','cash'].includes(item.profile?.kind??'cash'):
      !!doc.rows?.length&&doc.rows.every(row=>row.currency===item.currency)));
  const single=(doc:EvidenceDocument)=>itemised(doc)||!!doc.rows?.length&&new Set(doc.rows.map(row=>row.account)).size===1;
  function checkedScan(draft:Draft) {
    const fields=scanChecks[draft.id];
    if(!fields||!draft.doc.report||!/^[1-9][0-9]{0,3}$/.test(fields.count)) return undefined;
    try {
      const values={count:Number(fields.count),opening:String(parseAmount(fields.opening)),closing:String(parseAmount(fields.closing))};
      if(values.count===draft.doc.rows?.length&&values.opening===draft.doc.report.opening&&values.closing===draft.doc.report.closing) return values;
    } catch { /* Incomplete numeric inputs remain pending. */ }
  }
  const confirmed=new Set(context?.evidence.batches.filter(batch=>batch.status==='confirmed').flatMap(batch=>batch.documents));
  const previousRows=context?.evidence.documents.flatMap(doc=>confirmed.has(doc.id)?doc.rows??[]:[])??[];
  const rules=purchaseRules(previousRows);

  const decisions=context?.evidence.decisions??[];
  const undoneDecisions=new Set(decisions.flatMap(item=>item.reverses?[item.reverses]:[]));
  const savedRules=context?.evidence.rules?.filter(rule=>!rule.disabledAt&&!undoneDecisions.has(rule.decision))??[];
  function sourceKey(doc:EvidenceDocument) {
    const row=doc.rows?.[0];
    return row&&(doc.report||doc.parser===nativeBankParser)&&!doc.brokerage?JSON.stringify([institution(row.institution),row.account,row.currency]):undefined;
  }
  const bankWallets=chart.filter(item=>item.role==='asset'&&!item.componentOf&&!item.security&&!item.profile?.archived&&
    ['bank','savings','cash'].includes(item.profile?.kind??'cash'));
  function chooseAccount(draft:Draft,account:string) {
    if(draft.currencySource) {
      const wallet=bankWallets.find(item=>item.id===account);
      if(!wallet) return;
      setDrafts(previous=>previous.map(item=>item===draft||item.currencySource?.account===draft.currencySource!.account&&
        item.doc.status==='unsupported'?{...item,doc:bindBankExport(item.doc,item.currencySource!,wallet.currency)}:item));
    }
    setAssigned(previous=>({...previous,[draft.id]:account}));
  }
  function selection(draft:Draft):string {
    const stored=context?.evidence.batches.find(item=>item.id===draft.id);
    const staged=stored&&context?.evidence.documents.find(doc=>doc.id===draft.doc.id);
    if(staged) return 'account/'+(staged.payroll?.account??staged.rows?.[0]?.account);
    if(Object.hasOwn(assigned,draft.id)) return assigned[draft.id];
    const available=candidates(draft.doc);
    const first=draft.doc.rows?.[0];
    if(itemised(draft.doc)) {
      const slip=draft.doc.payroll!.slip;
      const matches=(row:BankRow)=>row.type==='salary'&&row.posted===slip.paidOn.date&&row.amount===slip.net&&
        row.currency===slip.currency&&(row.referenceKind==='observed'||slip.bankReference==='unmatched/'+draft.doc.id||
          row.reference===slip.bankReference);
      const accounts=new Set([...previousRows.filter(matches).map(row=>'account/'+row.account),
        ...drafts.filter(item=>!itemised(item.doc)&&item.doc.rows?.some(matches)&&
          (!item.doc.statementCheck||cleanStatement(item.doc))).map(selection)].filter(Boolean));
      return accounts.size===1?available.find(account=>accounts.has(account.id))?.id??'':'';
    }
    if(!first||first.account==='unbound-wallet') return '';
    const mapped=new Set(previousRows.filter(row=>institution(row.institution)===institution(first.institution)&&row.currency===first.currency&&
      (row.sourceAccount??row.account)===first.account).map(row=>'account/'+row.account));
    const key=sourceKey(draft.doc);
    if(key&&mapped.size<=1) {
      const choices=new Set(drafts.filter(item=>sourceKey(item.doc)===key).map(item=>assigned[item.id]).filter(Boolean));
      if(choices.size) return choices.size===1?available.find(item=>choices.has(item.id))?.id??'':'';
    }
    if(mapped.size) return mapped.size===1?available.find(item=>mapped.has(item.id))?.id??'':'';
    const issuer=institution(first.institution);
    if(key&&first.account.startsWith('pdf-')&&['DBS / POSB','OCBC','UOB'].includes(issuer)) {
      const eligible=bankWallets.filter(wallet=>wallet.currency===first.currency&&
        institution(wallet.profile?.institution??'')===issuer);
      if(eligible.length===1&&!previousRows.some(row=>row.sourceAccount&&'account/'+row.account===eligible[0].id&&
        row.sourceAccount!==first.account)&&!drafts.some(other=>other!==draft&&sourceKey(other.doc)&&sourceKey(other.doc)!==key&&
        institution(other.doc.rows![0].institution)===issuer&&other.doc.rows![0].currency===first.currency))
        return eligible[0].id;
    }
    return available.find(item=>item.id==='account/'+first.account)?.id??'';
  }
  function paymentReview(doc:EvidenceDocument) {
    const pending=doc.paymentReview;
    if(!pending) return null;
    const labels={external:tr('Check the funding account or card statement','核对支付渠道或对应银行卡账单'),
      status:tr('Check transaction status or refund','核对交易状态或退款'),
      direction:tr('Check the direction of payment','核对收支方向'),
      details:tr('Check the date, amount and order ID','核对日期、金额及订单号')};
    return <details className="unified-evidence-row">
      <summary>{pending.institution} · {pending.held.length} {tr('rows held outside the ledger','条记录未计入账本，请核对')}</summary>
      {pending.held.map(({row,reason})=><p key={row}>{tr('Record ','记录 ')}{row} · {labels[reason]}</p>)}
    </details>;
  }
  function preview(draft:Draft) {
    const edits=bankEdits[draft.id];
    if(!edits?.length) return draft.doc;
    try {return correctBankRows(draft.doc,edits);}
    catch {return draft.doc;}
  }
  function purchaseReview() {
    const docs=drafts.filter(draft=>!confirmed.has(draft.doc.id)).map(preview);
    return <PurchaseReview docs={docs} tr={tr} busy={busy} rules={rules} changes={categories} format={format}
      change={(key,category)=>setCategories(previous=>{
        const next=new Map(previous);
        if(category) next.set(key,category);else next.delete(key);
        return next;
      })}/>;
  }
  function offerOpening(draft:Draft) {
    const {report}=draft.doc;
    const account=selection(draft);
    return account&&report&&report.opening!=='0'&&report.to<=singaporeDate()&&!draft.doc.brokerage&&
      cleanStatement(preview(draft))&&!previousRows.some(row=>'account/'+row.account===account&&row.posted<report.from)&&
      !drafts.slice(0,drafts.indexOf(draft)).some(item=>item.doc.report&&selection(item)===account);
  }
  const knownSource=(draft:Draft)=>context?.evidence.documents.some(doc=>doc.id===draft.doc.id&&doc.exchange?.sourceHash===doc.id);
  function choosing() {
    clearTimeout(chooser.current);
    setFailed('');setStorageFault(false);
    setMessage(tr('Waiting for file selection…','等待文件选择…'));
    chooser.current=setTimeout(()=>setMessage(tr('If Files did not open, tap the file picker again.','如未打开「文件」，请再次轻点文件选择器。')),15000);
  }
  function byPeriod(a:Draft,b:Draft) {
    const order=(draft:Draft)=>draft.doc.report?.from??draft.doc.brokerage?.from??(draft.doc.payroll?'payroll':'other');
    return order(a).localeCompare(order(b));
  }
  async function readDraft(file:File,mime:string,known:Set<string>,position:string):Promise<Draft|undefined> {
    const stages={read:tr('Reading file','读取文件'),pdf:tr('Starting PDF reader','启动 PDF 阅读器'),
        parse:tr('Extracting statement data','提取账单数据'),ocr:tr('Reading the image on this device','正在此设备识别图片文字')};
    let source:string[][]|undefined;
    const trace:ImportTrace={},steps:Parameters<typeof redactImport>[1]=[];
    const result=await prepareEvidenceFile(file,new Date().toISOString(),step=>{
      steps.push(step);
      setMessage(stages[step]+position+': '+file.name);
    },known,scanInBrowser,mime==='application/pdf'?trace:undefined,
      ['application/pdf','text/csv','image/png','image/jpeg'].includes(mime)?rows=>{source=rows;}:undefined,requestPassword);
    if(!result.document) return;
    const csv=result.currencySource;
    if(csv) {
      const prior=new Set(previousRows.filter(row=>row.institution===csv.institution&&(row.sourceAccount??row.account)===csv.account)
        .map(row=>'account/'+row.account));
      const wallet=prior.size===1&&bankWallets.find(item=>prior.has(item.id));
      if(wallet) result.document=bindBankExport(result.document,csv,wallet.currency);
    }
    const needsHelp=result.document.status==='unsupported';
    const diagnostics=needsHelp&&trace.fileType==='pdf'?await redactImport(trace,steps,undefined,
      result.scan?.status==='failed'?result.scan.code:undefined):undefined;
    return {currencySource:csv,retryDates:result.retryDates,dateReview:result.dateReview,reason:result.reason,source:!csv&&needsHelp?source:undefined,bytes:result.bytes,
      doc:result.document,mime,id:crypto.randomUUID(),scan:result.scan,diagnostics,bankCandidate:result.bankCandidate};
  }
  function checkDates(draft:Draft,form:FormData) {
    void perform(async()=>{
      try {
        const doc=await draft.retryDates!(form.getAll('date').map(String));
        setDrafts(previous=>previous.map(item=>item===draft?{...item,doc,reason:undefined,dateReview:undefined,
          retryDates:undefined,source:undefined,diagnostics:undefined}:item).sort(byPeriod));
        setMessage(tr('Dates checked. Review the statement balances.','日期已核验，请确认账单余额。'));
      } catch {
        setFailed(tr('Check the dates, row order and printed balances. No transactions were posted.',
          '日期、流水顺序或原件余额仍有异常，尚未入账。'));
      }
    });
  }
  function reread(doc:EvidenceDocument) {
    void perform(async()=>{
      setMessage(tr('Reading the original on this device…','正在本机重新识别原件…'));
      const response=await workspaceFetch('/api/v2/evidence/originals/'+encodeURIComponent(doc.id),{
        cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(24000)});
      if(!response.ok) throw new LedgerHttpError(response.type==='opaqueredirect'?401:response.status,'original_missing');
      const bytes=await response.arrayBuffer();
      if(await fileDigest(bytes)!==doc.id) throw new LedgerHttpError(422,'invalid_original');
      const file=new File([bytes],doc.name,{type:'application/pdf'});
      let result:Draft|undefined;
      try {result=await readDraft(file,file.type,new Set(),'');}
      catch(error) {
        if(error instanceof EvidenceReadError) {
          setMessage(error.message==='pdf_skipped'?tr('Skipped locked PDF.','已跳过加密 PDF。'):
            tr('Could not read the PDF. The saved original is unchanged.','无法重新识别 PDF，原件未变动。'));
          return;
        }
        throw error;
      }
      if(!result) return;
      const draft=result;
      setDrafts(previous=>[...previous.filter(item=>item.doc.id!==doc.id),draft].sort(byPeriod));
      setMessage(tr('Check the preview before confirming. No transactions have been posted.','请核对识别结果，确认前不会入账。'));
      requestAnimationFrame(()=>document.getElementById(draft.id)?.scrollIntoView({block:'center'}));
    });
  }
  function acceptBank(draft:Draft) {
    const doc=draft.bankCandidate;
    if(!doc) return;
    setDrafts(previous=>previous.map(item=>item===draft?{...item,doc,source:undefined,bankCandidate:undefined,
      diagnostics:undefined,reason:undefined}:item).sort(byPeriod));
    setMessage(tr('Check the destination account and balances.','请核对入账账户与余额。'));
  }
  function downloadLayout(draft:Draft) {
    const report={version:2,localOnly:true,files:[{...draft.diagnostics,file:1,reason:draft.reason??'layout'}]};
    saveDownload(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),'Aurum-redacted-diagnostics.json');
  }
  function upload(event:ChangeEvent<HTMLInputElement>) {
    clearTimeout(chooser.current);
    const selector=event.currentTarget,files=Array.from(selector.files??[]);
    selector.value='';
    if(!files.length) {setMessage(tr('No file selected.','未选择文件。'));return;}
    void perform(async()=>{
      setDrafts([]);setCategories(new Map());setAssigned({});setOpenings({});setExchange(undefined);
      const jsonFiles=files.filter(file=>/\.json$/i.test(file.name));
      for(const file of jsonFiles) {
        if(file.size>exchangeLimit) {
          if(files.length===1) {setFailed(explainExchange(new LedgerHttpError(413,'body_limit'),zh));return;}
          continue;
        }
        setMessage(tr('Checking JSON file…','正在检查 JSON 文件…'));
        let raw:unknown;
        try {raw=JSON.parse(await file.text());}
        catch {continue;}
        if(!raw||typeof raw!=='object'||!('schema_version' in raw)) continue;
        if(files.length!==1) {setFailed(tr('Choose the exchange package by itself.','请单独选择一个交换数据包。'));setMessage('');return;}
        try {
          setMessage(tr('Checking sources and reconciling the package…','正在校验来源并核对数据包…'));
          setExchange(await previewExchange(file));
          setMessage('');
        } catch(error) {setFailed(explainExchange(error,zh));setMessage('');}
        return;
      }
      if(files.length>maxBatchFiles) {setFailed(tr('Choose up to '+maxBatchFiles+' files at a time.','每次最多选择 '+maxBatchFiles+' 份文件。'));return;}
      const parsed:Draft[]=[],unread:string[]=[];
      const known=new Set<string>();
      const errors:Record<string,string>={
        file_size:tr('Empty file or above the 4 MiB limit','文件为空或超过 4 MiB'),
        file_read_timeout:tr('File read timed out','读取文件超时'),
        file_read_failed:tr('Could not read the file from this device','无法从此设备读取文件'),
        pdf_start_failed:tr('PDF reader could not start. Reload and retry.','PDF 阅读器未能启动，请刷新后重试。'),
        pdf_timeout:tr('PDF extraction timed out','PDF 提取超时'),
        pdf_limit:tr('PDF is too long to process at once','PDF 页数或内容超过单次处理上限'),
        pdf_password:tr('Could not unlock this PDF. Select it again to retry.','未能解锁 PDF，请重新选择文件重试。'),
        pdf_skipped:tr('Skipped this locked PDF','已跳过加密 PDF'),
        pdf_invalid:tr('This PDF could not be read','无法读取此 PDF'),
        pdf_bank_layout:tr('Text was read, but the account, period or transaction table could not be verified.','已读取文字，但无法核对银行账户、账期或完整流水表。'),
        file_layout_invalid:tr('This file format could not be verified','无法核对文件格式')
      };
      for(const [index,file] of files.entries()) {
        const mime=mimes[file.name.split('.').at(-1)?.toLowerCase()??'']??
          (['image/jpeg','image/png','application/pdf'].includes(file.type)?file.type:undefined);
        const position=' · '+(index+1)+'/'+files.length;
        if(!mime) {unread.push(file.name+' · '+tr('Unsupported file type','不支持该文件类型'));continue;}
        try {
          const result=await readDraft(file,mime,known,position);
          if(!result) {unread.push(file.name+' · '+tr('Duplicate file in this selection','本次所选文件中有重复'));continue;}
          known.add(result.doc.id);
          parsed.push(result);
        } catch(error) {
          const detail=error instanceof EvidenceReadError?errors[error.message]:undefined;
          unread.push(file.name+' · '+(detail??errors.file_read_failed));
        }
      }
      // Process older periods first, then link payslips against confirmed bank rows.
      parsed.sort(byPeriod);
      setDrafts(parsed);
      const recognized=parsed.filter(draft=>draft.doc.status==='parsed').length;
      const bankChecks=parsed.filter(draft=>draft.bankCandidate).length;
      setMessage(bankChecks?tr('Check the source bank before confirming.','请先确认所识别流水表的银行。'):parsed.length?tr('Files read: '+parsed.length+' · Parsed: '+recognized+' · Needs mapping: '+(parsed.length-recognized),
        '已读取 '+parsed.length+' 份 · 已解析 '+recognized+' 份 · 待映射 '+(parsed.length-recognized)+' 份'):'');
      if(unread.length) setFailed(unread.join('\n'));
    });
  }
  function acceptExchange() {
    if(!exchange) return;
    void perform(async()=>{
      setMessage(tr('Saving the encrypted package and ledger…','正在保存加密数据包并入账…'));
      let result:Awaited<ReturnType<typeof confirmExchange>>;
      try {result=await confirmExchange(exchange);}
      catch(error) {
        if(error instanceof LedgerHttpError&&error.code==='revision_conflict') {
          try {setExchange(await previewExchange(exchange.file));}
          catch(reason) {setFailed(explainExchange(reason,zh));setMessage('');return;}
          setMessage(tr('The ledger changed. Review the refreshed preview before confirming.','账本已更新，请核对新的预览后确认。'));
        } else {setFailed(explainExchange(error,zh));setMessage('');}
        return;
      }
      setExchange(undefined);
      try {
        await synchronize();
        setMessage(result.duplicate?tr('Package already recorded · No new ledger entries','数据包已有记录 · 没有新增分录'):
          exchange.preview.posted||exchange.preview.openingCount?tr('Exchange package imported.','数据包已导入。'):
            tr('Package saved · No new ledger entries','数据包已保存 · 没有新增分录'));
      } catch {
        setMessage(tr('The package is saved. Reload to see the latest balances.','数据包已保存，请刷新查看最新余额。'));
      }
    });
  }
  function brokerChoice(id:string,doc:EvidenceDocument):BrokerChoice {
    if(brokers[id]) return brokers[id];
    if(!doc.brokerage||!context) return emptyBrokerChoice;
    const wallets:Record<string,string>={};
    for(const target of brokerTargets(doc)) {
      const previous=new Set(context.evidence.documents.flatMap(prior=>
        confirmed.has(prior.id)&&prior.brokerage?.broker===target.statement.broker?
          prior.brokerMappings?.filter(map=>map.statement===target.statement.account&&map.currency===target.cash.currency)
            .map(map=>map.wallet)??[]:[]));
      const matches=eligibleBrokerCashWallets(chart,target.cash.currency,new Set(Object.values(wallets)));
      const wallet=matches.find(item=>previous.has(item.id));
      if(previous.size===1&&wallet) wallets[target.id]=wallet.id;
    }
    return {...emptyBrokerChoice,wallets};
  }
  const setBrokerChoice=(id:string,value:BrokerChoice)=>setBrokers(previous=>({...previous,[id]:value}));
  const brokerAction=(id:string,doc:EvidenceDocument)=>{
    const choice=brokerChoice(id,doc);
    return {action:'confirm-broker',id,mappings:brokerSelection(doc,choice),edits:Object.values(choice.edits)};
  };
  function brokerReady(id:string,doc:EvidenceDocument) {
    const choice=brokerChoice(id,doc);
    return !Object.values(choice.invalid).some(Boolean)&&
      brokerSelection(doc,choice).every((item,_,all)=>eligibleBrokerCashWallets(chart,item.currency,
        new Set(all.filter(other=>other!==item).map(other=>other.wallet))).some(wallet=>wallet.id===item.wallet));
  }
  const bankReview=(id:string,doc:EvidenceDocument)=>canCorrectBank(doc)&&<BankFieldReview doc={doc} tr={tr}
    edits={bankEdits[id]??[]} save={edits=>setBankEdits(previous=>({...previous,[id]:edits}))}/>;
  const hasMapping=(id:string)=>Boolean(mappings[id]||payslips[id]);
  const pendingChoices=(doc:string)=>context?.pendingOverlaps?.filter(item=>item.document===doc)??[];
  function overlapReview(doc:string) {
    const items=pendingChoices(doc);
    if(!items.length) return null;
    return <div className="form">
      <h4>{tr('Check possible duplicates','核对可能重复的流水')}</h4>
      {items.map(item=><label key={item.id}>
        {item.row?.description||item.locator} · {item.row?.posted} · {item.row&&format(BigInt(item.row.amount),item.row.currency)}
        <select value={overlapChoices[item.id]??''} onChange={event=>setOverlapChoices(previous=>({...previous,[item.id]:event.target.value}))}>
          <option value="">{tr('Choose how to import this row','选择本笔流水的处理方式')}</option>
          {item.matches?.map(match=><option key={match.id} value={'match/'+match.id}>
            {tr('Link to existing entry','关联已有交易')} · {match.memo||match.kind}</option>)}
          {item.separate&&<option value="keep">{tr('Import as a separate entry','作为独立交易入账')}</option>}
        </select>
      </label>)}
    </div>;
  }
  const showMapper=(id:string,doc:EvidenceDocument,source?:string[][])=>doc.status==='unsupported'&&
    ['pdf','csv','image'].includes(doc.format)&&<>
      {!payslips[id]&&<ManualStatementMapping doc={doc} chart={chart} tr={tr} source={source} value={mappings[id]}
        save={value=>setMappings(previous=>({...previous,[id]:value}))}/>}
      {doc.format==='pdf'&&!mappings[id]&&<ManualPayslipReview doc={doc.id} chart={chart} tr={tr} value={payslips[id]}
        save={value=>setPayslips(previous=>({...previous,[id]:value}))}/>}
    </>;
  function suggestions(draft:Draft) {
    if(!context||draft.doc.brokerage||!draft.doc.rows?.length||confirmed.has(draft.doc.id)) return [];
    const account=selection(draft);
    if(!account) return [];
    return (preview(draft).rows??[]).flatMap((row,index)=>{
      const rule=suggestRule(context.evidence,{...row,account:account.slice(8)});
      return rule?[{rule:rule.id,locator:rowLocator(row,index),action:rule.action,row}]:[];
    }).slice(0,ruleBatchLimit);
  }
  function suggestReview(draft:Draft) {
    const proposed=suggestions(draft);
    if(!proposed.length) return null;
    return <div>
      <label className="reset-agreement"><input type="checkbox" disabled={busy} checked={!skipSuggestions[draft.id]}
        onChange={event=>setSkipSuggestions({...skipSuggestions,[draft.id]:!event.target.checked})}/>
        {tr('Apply saved classifications','应用已确认的商户分类')} · {proposed.length}
      </label>
      {proposed.map(({row,action,locator})=><small key={locator} style={{display:'block'}}>
        {row.posted} · {row.description} · {format(BigInt(row.amount),row.currency)} · {action==='income'?tr('Income','收入'):tr('Expense','支出')}
      </small>)}
    </div>;
  }
  const confirmAction=(id:string,target=id)=>{
    if(payslips[id]) return {action:'confirm-payroll',id:target,...payslips[id]};
    if(mappings[id]) return {action:'confirm-mapped',id:target,mapping:mappings[id]};
    const batch=context?.evidence.batches.find(item=>item.id===target);
    const overlaps=(batch?.documents??[]).flatMap(doc=>pendingChoices(doc)).flatMap(item=>{
      const choice=overlapChoices[item.id];
      return choice?[{id:item.id,choice:choice==='keep'?'keep':'match',target:choice.startsWith('match/')?choice.slice(6):undefined}]:[];
    });
    const draft=drafts.find(item=>item.id===id);
    const proposals=draft&&!skipSuggestions[id]?suggestions(draft).map(({rule,locator})=>({rule,locator})):[];
    const suggested=proposals.length?proposals:undefined;
    const purchases=draft?purchaseSelections(preview(draft),categories):undefined;
    const includeOpening=draft&&offerOpening(draft)&&openings[id]===selection(draft)?true:undefined;
    return bankEdits[id]?.length?{action:'confirm-bank',id:target,edits:bankEdits[id],overlaps,includeOpening,suggested,purchases}:
      {action:'confirm',id:target,overlaps,includeOpening,suggested,purchases};
  };
  function readyToSubmit(item:Draft) {
    if(item.doc.rows?.some(row=>row.allocation)&&!item.acceptAllocation) return false;
    if(item.doc.status==='unsupported'&&context?.originals.includes(item.doc.id)&&!hasMapping(item.id)) return false;
    if(item.currencySource&&!item.doc.rows||item.doc.extraction&&!checkedScan(item)) return false;
    if(brokerTargets(item.doc).length) return brokerReady(item.id,item.doc);
    return !single(item.doc)||!!knownSource(item)||!!selection(item)||!!context?.evidence.batches.some(batch=>batch.id===item.id);
  }
  const boundaries=new Map<string,ReturnType<typeof statementBoundary>>();
  const bySource=new Map<string,NonNullable<EvidenceDocument['report']>[]>();
  for(const doc of context?.evidence.documents??[]) {
    const row=doc.rows?.[0];
    if(!confirmed.has(doc.id)||!doc.report||!row||!cleanStatement(doc)) continue;
    const key=JSON.stringify([institution(row.institution),row.sourceAccount??row.account,row.currency]);
    const intervals=bySource.get(key)??[];
    intervals.push(doc.report);
    bySource.set(key,intervals);
  }
  const heldSources=new Set<string>();
  const readyDrafts=drafts.filter(draft=>{
    const key=sourceKey(draft.doc),report=preview(draft).report;
    const ready=readyToSubmit(draft);
    if(!key||!report||confirmed.has(draft.doc.id)) return ready;
    const history=bySource.get(key)??[];
    const boundary=statementBoundary(report,history);
    boundaries.set(draft.id,boundary);
    history.push(report);
    bySource.set(key,history);
    // Do not jump ahead of an earlier period still awaiting review.
    if(heldSources.has(key)) return false;
    if(!ready||!cleanStatement(preview(draft))) heldSources.add(key);
    return ready;
  });
  function boundaryWarning(draft:Draft) {
    const issue=boundaries.get(draft.id);
    if(!issue) return null;
    if(issue.kind==='overlap') return <p className="muted">{tr('Overlapping statement dates. Check for duplicates.',
      '账期重叠，请核对是否重复。')}</p>;
    return <p className="message error">{issue.kind==='gap'&&
      tr('Missing statement period ','缺少账期 ')+issue.from+' – '+issue.to+' · '}
      {tr('Opening less previous closing','期初与上期期末差额')} {format(issue.difference,draft.doc.report!.currency)}{' · '}
      {tr('Check the earlier records first.','请先核对较早的流水。')}</p>;
  }
  function confirmDrafts() {
    void perform(async()=>{
      let nextRevision=revision,stored=0,skipped=0;
      const submitted=new Set<string>();
      const done=new Set<string>();
      const issues:string[]=[];
      const held=new Set<string>();
      try {
        for(const draft of readyDrafts) {
          const targetAccount=selection(draft);
          if(targetAccount&&held.has(targetAccount)) continue;
          try {
            const prior=context?.evidence.batches.find(batch=>batch.id===draft.id||hasMapping(draft.id)&&batch.documents.includes(draft.doc.id));
            const target=prior?.id??draft.id;
            const isBroker=brokerTargets(draft.doc).length>0;
            if(!prior) {
              const account=!isBroker&&single(draft.doc)?selection(draft):undefined;
              if(!isBroker&&single(draft.doc)&&!account&&!knownSource(draft)) throw new LedgerHttpError(422,'statement_account_mismatch');
              const scanReview=checkedScan(draft);
              if(draft.doc.extraction&&!scanReview) throw new LedgerHttpError(422,'scan_review_required');
              setMessage((isLocalLedger()?tr('Saving on this device…','正在本机加密保存…'):tr('Encrypting and uploading…','正在加密上传…'))+' '+draft.doc.name);
              try {
                const result=await unifiedWrite('evidence/stage',nextRevision,{batch:draft.id,mime:draft.mime,account:account||undefined,
                  document:draft.doc,acceptAllocation:draft.acceptAllocation,scanReview,bytes:encode(draft.bytes)});
                nextRevision=result.revision;
                if(result.attached||knownSource(draft)) {stored++;done.add(draft.id);continue;}
              } catch(error) {
                if(!(error instanceof LedgerHttpError&&error.code==='duplicate_original')) throw error;
                skipped++;
                done.add(draft.id);
                continue;
              }
            }
            if(!prior||prior.status==='pending'||hasMapping(draft.id)&&prior.status==='confirmed') {
              setMessage(tr('Confirming in the ledger…','正在确认入账…')+' '+draft.doc.name);
              const result=await unifiedWrite('evidence/action',nextRevision,isBroker?brokerAction(draft.id,draft.doc):confirmAction(draft.id,target));
              nextRevision=result.revision;
            }
            if(prior?.status==='reversed') skipped++;
            else submitted.add(target);
            done.add(draft.id);
          } catch(error) {
            // A validation failure leaves this file pending. Later months of
            // the same account must not jump over a missing statement.
            if(!(error instanceof LedgerHttpError&&error.status===422)||readyDrafts.length===1) throw error;
            if(targetAccount) held.add(targetAccount);
            issues.push(draft.doc.name+' · '+describeLedgerError(error,zh));
          }
        }
      } catch(error) {
        if(done.size&&!(error instanceof LedgerHttpError&&error.code==='revision_conflict')) {
          showFailure(error,tr('Files already processed: ','已处理文件数 ')+done.size+' · '+tr('Current file','当前文件')+' · ');
          try {await synchronize();} catch { /* Leave the remaining drafts available for retry. */ }
          setMessage('');
          return;
        }
        // Recover the authoritative revision and whether upload or posting already committed.
        try {await synchronize();}
        catch { /* Keep the current draft for retry if the connection is still down. */ }
        throw error;
      } finally {
        setDrafts(previous=>previous.filter(draft=>!done.has(draft.id)));
      }
      setMessage(tr('Refreshing balances and reports…','正在更新余额及财报…'));
      let latest:ReviewView;
      try {latest=await synchronize();}
      catch(error) {
        setFailed(describeLedgerError(error,zh));
        setMessage(tr('Files were processed. Reload to verify posting results.','文件已处理，请刷新核对入账结果。'));
        return;
      }
      if(issues.length) setFailed(issues.join('\n'));
      const batches=latest.evidence.batches.filter(batch=>submitted.has(batch.id));
      const posted=batches.filter(batch=>batch.events.length>0).length;
      stored+=batches.length-posted;
      setMessage((posted?tr('Confirmed statements: '+posted,'已入账 '+posted+' 份'):tr('No new ledger entries','没有新增分录'))+
        (stored?tr(' · Originals saved: '+stored,' · 已保留原件 '+stored+' 份'):'')+
        (skipped?tr(' · Duplicates or withdrawn: '+skipped,' · 重复或已撤回 '+skipped+' 份'):''));
    });
  }
  function action(body:unknown) {
    void perform(async()=>{
      setMessage(tr('Saving changes…','正在保存修改…'));
      await unifiedWrite('evidence/action',revision,body);
      setDeleting(undefined);
      setTransferKeys([]);
      setRuleSelection({});
      setMessage(tr('Changes saved. Refreshing balances…','已保存，正在更新余额…'));
      let latest:ReviewView;
      try {latest=await synchronize();}
      catch {setFailed(tr('Changes were saved. Reload to see the latest balances.','修改已保存，请刷新查看最新余额。'));setMessage('');return;}
      const args=body as {action?:string;id?:string};
      const batch=latest.evidence.batches.find(item=>item.id===args.id);
      setMessage(args.action?.startsWith('confirm')&&batch&&!batch.events.length?
        tr('Evidence saved · no new entries','凭证已保存 · 无新增分录'):tr('Ledger updated.','账本已更新。'));
    });
  }
  const query=issueQuery.trim().toUpperCase();
  const issues=context?.exceptions.filter(({reason,row})=>
    (issueFilter==='all'||issueFilter===reason||issueFilter==='other'&&!['transfer','unknown'].includes(reason))&&
    (!query||[row?.posted,row?.institution,row?.description,row?.currency,
      chart.find(a=>a.id==='account/'+row?.account)?.label].some(value=>value?.toUpperCase().includes(query))))??[];
  return <section className="panel statement-workflow">
    <div className="form statement-intro">
      <div className="statement-header"><span className="visual-icon"><Upload size={20}/></span><div><h2>{tr('Upload statements','上传账单')}</h2>
        <p className="muted">{tr('Choose bank or broker statements, payslips, CSV, JSON or images. Unlock protected PDFs here.','选择银行账单、券商结单、工资单、CSV、JSON 或图片。加密 PDF 可在本机解锁。')}</p></div></div>
      {!isLocalLedger()&&<div className="muted">
        {tr('Cloud ledger · Preview on this device. After confirmation, originals are stored encrypted and entries sync across devices.',
          '云端账本 · 本机预览，确认后原件加密保存，账目可跨设备查看。')}
        <details><summary>{tr('Other storage option','其他存储方式')}</summary>
          <a className="text-action" href="/?ledger=local#capture">
            {tr('Open a separate on-device ledger without sync','打开独立本机账本（不与云端同步）')}</a>
        </details>
      </div>}
      <input ref={field} className="file-choice" id="statement-files" aria-label={tr('Choose files','选择文件')} type="file" multiple
        accept=".pdf,.csv,.json,.png,.jpg,.jpeg,application/pdf,text/csv,application/json,image/png,image/jpeg" disabled={busy} onClick={choosing} onChange={upload}/>
      <button type="button" className="secondary compact" disabled={busy} onClick={()=>photos.current?.click()}>
        {tr('Choose screenshots from Photos','从相册选择截图')}</button>
      <input ref={photos} hidden type="file" multiple accept="image/png,image/jpeg" disabled={busy} onClick={choosing} onChange={upload}/>
      <p className="message statement-status" role="status">{message}</p>
      {failed&&<p className="message error statement-errors" role="alert">{failed}</p>}
      {storageFault&&<button className="text-action" onClick={openStatus}>{tr('Open workspace status','查看工作区状态')}</button>}
      {!context&&!busy&&failed&&<button className="secondary compact" onClick={()=>void perform(synchronize)}>{tr('Retry loading statements','重新加载账单')}</button>}
    </div>
    {dialog}
    <BankPdfCheck zh={zh} format={format} prior={context?.evidence.documents}/>
    {exchange&&<ExchangePreview selection={exchange} busy={busy} tr={tr} format={format} accept={acceptExchange} close={()=>setExchange(undefined)}/>}
    {drafts.length>0&&<div className="form statement-preview">
      <h3>{tr('Review files','核对文件')}</h3>
      {drafts.length>1&&purchaseReview()}
      <TransferCandidates chart={chart} format={format} tr={tr} pending={context?.transfers?.pending??[]} prior={previousRows}
        drafts={drafts.filter(d=>!confirmed.has(d.doc.id)&&d.doc.rows?.some(row=>row.type==='transfer'))
          .map(d=>({doc:preview(d),account:selection(d)}))}/>
      {drafts.map(draft=><div className="draft-file" id={draft.id} key={draft.id}>
        <div className="draft-heading"><p><FileText size={17}/><strong>{draft.doc.name}</strong></p>
          <button className="text-action" disabled={busy} type="button" onClick={()=>{
            setDrafts(previous=>previous.filter(item=>draft.id!==item.id));setMessage('');
          }}>{tr('Remove','移除')}</button>
        </div>
        <small>{draft.dateReview?.institution??draft.currencySource?.institution??draft.doc.report?.institution??draft.doc.payroll?.institution??draft.doc.brokerage?.broker??draft.doc.rows?.[0]?.institution??
          (draft.bankCandidate?tr('Bank table found','已找到银行流水表'):draft.doc.wealth?'OCBC':draft.doc.format==='image'?tr('Image original','图片原件'):tr('Layout not recognized','未识别版式'))}
          {draft.doc.rows?.length?' · '+draft.doc.rows.length+tr(' transactions',' 笔交易'):''}</small>
        {boundaryWarning(draft)}
        {paymentReview(draft.doc)}
        {isWallet(draft.doc.rows?.[0]?.institution??'')&&<p className="muted">{tr(
          'Only wallet balance movements are included. Select the matching CNY wallet and check the transaction dates.',
          '仅列钱包余额变动。请选择该平台对应的人民币钱包，并核对交易日期。')}</p>}
        <StatementSummary doc={preview(draft)} format={format} tr={tr}/>
        {draft.doc.brokerage&&<BrokerActivity doc={draft.doc} format={format} tr={tr} masked={masked}/>}
        {draft.doc.payroll&&<PayrollDetails slip={draft.doc.payroll.slip} tr={tr} format={format}/>}
        {confirmed.has(draft.doc.id)&&context?.originals.includes(draft.doc.id)&&draft.doc.status==='parsed'&&
          context.evidence.documents.some(doc=>doc.id===draft.doc.id&&doc.status==='parsed')&&
          <small>{tr('This original is already in the ledger. No duplicate entry will be added.','该原件已有记录，不会重复入账。')}</small>}
        {brokerTargets(draft.doc).length>0&&<BrokerStatementReview doc={draft.doc} chart={chart} tr={tr} value={brokerChoice(draft.id,draft.doc)}
          onChange={choice=>setBrokerChoice(draft.id,choice)} rules={context?.evidence.brokerRules}/>}
        {newAccount&&brokerTargets(draft.doc).some(({cash})=>!eligibleBrokerCashWallets(chart,cash.currency).length)&&
          <button className="secondary compact" type="button" onClick={newAccount}>{tr('Add a brokerage cash account','添加券商现金账户')}</button>}
        {draft.currencySource&&<p className="muted">{tr('No currency in the export. Check the account and currency below.',
          '原件未标明币种，请核对所选账户及币种。')}</p>}
        {draft.doc.parser===nativeBankParser&&<small>{tr('Transaction export · No verified opening or closing balance',
          '交易明细 · 无法独立核对期初期末余额')}</small>}
        {!brokerTargets(draft.doc).length&&(draft.currencySource||single(draft.doc))&&!knownSource(draft)&&<label>
          {itemised(draft.doc)?tr('Receiving account','工资到账账户'):tr('Statement account','账单对应账户')}
          <select value={selection(draft)} disabled={busy||context?.evidence.batches.some(batch=>batch.id===draft.id)}
            onChange={event=>chooseAccount(draft,event.target.value)}>
          <option value="">{tr('Choose an account','选择账户')}</option>
          {(draft.currencySource?bankWallets:candidates(draft.doc)).map(item=><option value={item.id} key={item.id}>{item.label??item.id} · {item.currency}</option>)}
        </select></label>}
        {!brokerTargets(draft.doc).length&&(draft.currencySource||single(draft.doc))&&!knownSource(draft)&&!(draft.currencySource?bankWallets:candidates(draft.doc)).length&&newAccount&&<button className="secondary compact" onClick={newAccount}>{tr('Add a matching account','添加同币种账户')}</button>}
        {offerOpening(draft)&&!knownSource(draft)&&<label className="reset-agreement">
          <input type="checkbox" disabled={busy} checked={openings[draft.id]===selection(draft)}
            onChange={event=>setOpenings({...openings,[draft.id]:event.target.checked?selection(draft):''})}/>
          {tr('Use the printed opening balance if this is the first statement','若账本没有更早记录，采用原件期初余额')}
        </label>}
        {draft.doc.rows?.some(row=>row.allocation)&&<label className="reset-agreement">
          <input type="checkbox" disabled={busy} checked={!!draft.acceptAllocation}
            onChange={event=>{
              const checked=event.target.checked;
              setDrafts(items=>items.map(item=>item===draft?{...item,acceptAllocation:checked?true:undefined}:item));
            }}/>
          <span>{tr('Keep the printed date and allocate to the start of this statement. The bank did not specify a posting date.',
            '保留原件日期，按本账期首日归账。银行未单列入账日，请核对后勾选。')}
            {' '+draft.doc.rows.filter(row=>row.allocation).length+tr(' transactions',' 笔交易')+' · '+
              draft.doc.rows[0].activity?.date+' → '+draft.doc.report?.from}</span>
        </label>}
        {draft.reason&&<p className="message error">{dateMessages[draft.diagnostics?.dateRule??'']??reviewMessages[draft.reason]} {draft.diagnostics?.dateRule}</p>}
        {draft.dateReview&&<details className="unified-evidence-row" open>
          <summary>{draft.dateReview.period.from} – {draft.dateReview.period.to} · {draft.dateReview.preview.length}
            {tr(' readable rows · Date issues ',' 笔可预览 · 日期异常 ')}{draft.dateReview.issues.length}</summary>
          <small>{tr('Preview only. Check these lines against the original before mapping.',
            '仅供预览。请按页码和文字行号核对原件，日期未确认前不入账。')}</small>
          <form className="form" onSubmit={event=>{event.preventDefault();checkDates(draft,new FormData(event.currentTarget));}}>
            {draft.dateReview.issues.map(issue=><label key={issue.page+'-'+issue.line}>
              {tr('Page ','第 ')}{issue.page}{tr(' · Line ',' 页 · 行 ')}{issue.line} · {issue.field} · {issue.code}
              <input type="date" name="date" required min={draft.dateReview!.period.from} max={draft.dateReview!.period.to}/>
            </label>)}
            <button className="secondary compact" disabled={busy} type="submit">{tr('Check dates and balances','重新核对日期与余额')}</button>
          </form>
          <details><summary>{tr('Show readable rows','查看其余流水')}</summary>
            <ul className="statement-lines">{draft.dateReview.preview.map(row=>
              <li key={row.location!.page+'-'+row.location!.row}><time>{row.posted}</time>
                <span dir="auto">{row.description}</span><strong>{format(BigInt(row.amount),row.currency)}</strong></li>)}</ul>
          </details>
        </details>}
        {draft.bankCandidate&&!hasMapping(draft.id)&&<>
          <p>{tr('All printed balances match. Confirm the bank for these transactions.','原件余额全部相符，请确认这些流水的来源。')}
            {' · '+draft.bankCandidate.rows!.length+tr(' transactions',' 笔交易')}</p>
          <button type="button" className="secondary compact" disabled={busy} onClick={()=>acceptBank(draft)}>
            {tr('Use DBS / POSB table','使用 DBS / POSB 流水表')}</button>
        </>}
        {draft.diagnostics&&!draft.bankCandidate&&!hasMapping(draft.id)&&<>
          <small>{tr('Pages','页数')} {draft.diagnostics.pages??'—'} · {tr('Text lines','文字行数')} {draft.diagnostics.extractionRows??0}</small>
          <button type="button" className="text-action" onClick={()=>downloadLayout(draft)}>
            {tr('Download redacted layout','下载脱敏版式')}</button>
        </>}
        {!draft.currencySource&&!draft.bankCandidate&&!draft.doc.paymentReview&&draft.doc.status==='unsupported'&&draft.doc.format!=='image'&&!hasMapping(draft.id)&&
          <p className="muted">{tr('Saving an original alone does not post transactions.','仅保存原件不会入账。')}</p>}
        {!!preview(draft).statementCheck?.mismatch.length&&<p className="message error">{tr('The statement has a balance discrepancy. Review it before confirming.','账单余额无法对平，请核对后确认。')}</p>}
        {draft.scan?.status==='read'&&<details className="unified-evidence-row" open>
          <summary>{tr('Text read on this device','此设备识别的文字')}</summary>
          <p className="muted">{tr('Check these results against the original. This text cannot create transactions.','请对照原件核对。识别文字不会生成流水。')}</p>
          {draft.scan.summary.text?<p className="statement-errors" dir="auto">{draft.scan.summary.text}</p>:
            <p className="muted">{tr('No readable text was found.','未识别到可读文字。')}</p>}
        </details>}
        {draft.scan?.status==='failed'&&<p className="message error">{draft.scan.code==='ocr_limit'?
          tr('Images must be within 25 megapixels and scanned PDFs within four pages.','图片最多 2500 万像素，扫描 PDF 最多四页。'):
          draft.scan.code==='ocr_timeout'?tr('Image recognition timed out.','图片文字识别超时。'):
            tr('Image recognition could not start on this device. The original can still be saved.','此设备暂无法识别图片文字，仍可保留原件。')}</p>}
        {draft.doc.extraction==='ocr'&&<>
          <p>{tr('Compare every extracted row against the original. Enter the printed transaction count and balances to confirm.',
            '请逐笔对照原件，再输入实际流水笔数和账单期初、期末余额。')}</p>
          {([
            ['count',tr('Printed transaction count','原件流水笔数')],
            ['opening',tr('Printed opening balance','原件期初余额')],
            ['closing',tr('Printed closing balance','原件期末余额')]
          ] as const).map(([field,label])=><label key={field}>{label}
            <input inputMode={field==='count'?'numeric':'decimal'} required value={scanChecks[draft.id]?.[field]??''}
              onChange={event=>setScanChecks({...scanChecks,[draft.id]:{...(scanChecks[draft.id]??{count:'',opening:'',closing:''}),[field]:event.target.value}})}/>
          </label>)}
          {checkedScan(draft)&&<p className="verified-note">{tr('Printed count and balances match.','流水笔数和余额一致。')}</p>}
          <button className="secondary compact" type="button" onClick={()=>setDrafts(drafts.map(item=>item.id===draft.id?
            {...item,doc:{id:draft.doc.id,name:draft.doc.name,importedAt:draft.doc.importedAt,format:draft.doc.format,
              status:'unsupported',parser:'none'}}:item))}>{tr('Keep original only','仅保留原件')}</button>
        </>}
        {!draft.currencySource&&showMapper(draft.id,draft.doc,draft.source)}
        {bankReview(draft.id,draft.doc)}
        {drafts.length===1&&purchaseReview()}
        {suggestReview(draft)}
        {overlapReview(draft.doc.id)}
        {rows(preview(draft),3)}
        {(draft.doc.rows?.length??0)>3&&<details className="unified-evidence-row">
          <summary>{tr('Show more transactions','查看更多流水')}</summary>
          {rows({...draft.doc,rows:preview(draft).rows?.slice(3)},1000)}
        </details>}
      </div>)}
      {readyDrafts.length<drafts.length&&<p role="status" className="muted">
        {tr('Ready to import','可确认')} {readyDrafts.length} · {tr('Waiting for review','待核对')} {drafts.length-readyDrafts.length}
      </p>}
      <button className="primary" onClick={confirmDrafts} disabled={busy||!readyDrafts.length}>{readyDrafts.length>0&&readyDrafts.length<drafts.length?
        tr('Confirm ready files','确认已就绪的文件'):drafts.every(draft=>!draft.currencySource&&draft.doc.status==='unsupported'&&!hasMapping(draft.id))?
          tr('Save originals','保存原件'):tr('Confirm import','确认导入')}</button>
    </div>}
    {context?.transfers&&<TransferCandidates chart={chart} format={format} tr={tr} busy={busy}
      transfers={context.transfers} confirm={keys=>action({action:'rematch-transfer',keys})}/>}
    {!!context?.evidence.batches.length&&<h3 className="section-title">{tr('Statement history','账单记录')}</h3>}
    {context?.evidence.batches.some(batch=>batch.status==='reversed')&&<div className="form">
      <label className="reset-agreement"><input type="checkbox" checked={removed} onChange={event=>setRemoved(event.target.checked)}/>
        {tr('Show withdrawn statements','显示已撤回账单')}</label></div>}
    {context?.evidence.batches.filter(batch=>removed||batch.status!=='reversed').slice(-visible).reverse().map(batch=>{
      const documents=context.evidence.documents.filter(doc=>batch.documents.includes(doc.id));
      const broker=documents.length===1&&brokerTargets(documents[0]).length>0?documents[0]:undefined;
      const originalsOnly=documents.length>0&&documents.every(doc=>doc.status==='unsupported');
      const canMap=originalsOnly&&batch.documents.length===1&&batch.status!=='reversed'&&!batch.events.length;
      return <details className="unified-evidence-row" key={batch.id} >
        <summary><span dir="auto">{(documents.find(doc=>doc.exchange?.packageVersion)?.name??documents.map(doc=>doc.name).join(', '))}</span><small>{batch.status==='pending'?tr('Pending review','待确认'):batch.status==='reversed'?tr('Reversed','已冲销'):originalsOnly?tr('Original saved · not posted','原件已保存 · 未入账'):
          batch.events.length?tr('Entries posted','已写入分录'):tr('Evidence saved · no new entries','凭证已保存 · 无新增分录')}</small></summary>
        <div className="form">
          {documents.map(doc=>{
            const report=context.reports.find(item=>item.id===doc.id);
            const sourceMismatch=!!doc.statementCheck?.mismatch.length;
            const ledgerMismatch=batch.status==='confirmed'&&report?.result?.status==='unresolved';
            return <div key={doc.id}>
              {context.originals.includes(doc.id)?<LedgerOriginal className="secondary compact" id={doc.id} name={doc.name}>{tr('Download original','下载原件')}</LedgerOriginal>:
                <p className="muted">{tr('Original unavailable','原件缺失')}</p>}
              {paymentReview(doc)}
              {canMap&&doc.format==='pdf'&&context.originals.includes(doc.id)&&
                <button type="button" className="secondary compact" disabled={busy||drafts.length>=maxBatchFiles||drafts.some(item=>item.doc.id===doc.id)}
                  onClick={()=>reread(doc)}>{tr('Read saved PDF again','重新识别已存 PDF')}</button>}
              <p>{doc.status==='parsed'?
                doc.brokerage?tr(doc.brokerage.broker+' · '+doc.brokerage.fills.length+' executions',doc.brokerage.broker+' · '+doc.brokerage.fills.length+' 笔成交'):
                doc.payroll?tr('Payroll evidence','工资凭证'):
                doc.wealth?tr(doc.wealth.positions.length+' reported positions',doc.wealth.positions.length+' 项报告余额'):
                doc.imageExtract?tr('Text observation for an existing transaction','已有交易的文字观察'):
                doc.exchange?.broker?tr('Brokerage positions and cash','券商持仓及现金'):
                doc.exchange?.packageVersion?tr('Exchange package','交换数据包'):
                tr((doc.rows?.length??0)+' extracted transaction rows','提取 '+(doc.rows?.length??0)+' 笔交易'):
                doc.format==='image'?tr('Image original. No transaction will be created.','图片原件，不会生成流水。'):tr('Needs manual review','需人工核对')}</p>
              {doc.exchange?.issue?.length? <p className="finance-note">{doc.exchange.issue.map(code=>exchangeIssue(code,tr)).join(' · ')}</p>:null}
              {doc.brokerage&&<BrokerActivity doc={doc} format={format} tr={tr} masked={masked}/>}
              {doc.payroll&&!doc.exchange?.payrollDetail&&<PayrollDetails slip={doc.payroll.slip} format={format} tr={tr}
                linked={context.evidence.links.some(link=>link.document===doc.id&&link.locator==='P1')}/>}
              {doc.exchange?.payrollDetail&&<details className="unified-evidence-row">
                <summary>{tr('Payroll details','工资明细')} · {doc.exchange.payrollDetail.pay_period}</summary>
                <ul className="backup-history">{doc.exchange.payrollDetail.components.map((item,index)=><li key={index}>
                  <strong>{item.label}</strong><small>{item.earned_period}{item.reported_dys_hrs?' · '+item.reported_dys_hrs:''}</small>
                  {item.amount!==null&&<small>{format(minor(item.amount),doc.exchange!.payrollDetail!.currency)}</small>}
                </li>)}</ul>
              </details>}
              {sourceMismatch&&<p className="message error">{tr('The statement contains a balance discrepancy.','账单原件中的余额无法对平。')}</p>}
              {ledgerMismatch&&!sourceMismatch&&<p className="message error">{tr('Statement and ledger balances differ.','账单余额与账本不一致。')}</p>}
              {batch.status==='confirmed'&&report?.result?.status==='verified'&&!sourceMismatch&&<p className="verified-note"><CheckCircle2 size={16}/>{tr('Balance reconciled','余额已对账')}</p>}
              {report?.canAnchor&&<button className="secondary compact" disabled={busy} onClick={()=>action({action:'anchor',id:doc.id})}>
                {tr('Use verified opening balance','采用已核对期初余额')}</button>}
              {canMap&&!drafts.some(draft=>draft.id===batch.id)&&showMapper(batch.id,doc)}
              {doc.mappingProof&&<p className="muted">{doc.mappingProof.grade==='format'?tr('Format only · no balance check','仅格式校验 · 未对账'):
                doc.mappingProof.grade==='totals'?tr('Totals and count checked','合计与笔数校验通过'):tr('Printed balances checked','原件余额检查通过')}</p>}
              {!doc.mappingProof&&doc.parser!=='broker-booked-v1'&&doc.rows?.length&&!doc.report&&<p className="muted">{tr('Format only · no balance check','仅格式校验 · 未对账')}</p>}
              {batch.status==='pending'&&!drafts.some(draft=>draft.id===batch.id)&&bankReview(batch.id,doc)}
              {batch.status==='pending'&&!drafts.some(draft=>draft.id===batch.id)&&overlapReview(doc.id)}
              {!!doc.bankCorrections?.length&&<details className="unified-evidence-row">
                <summary>{tr('Confirmed row corrections','已确认的流水纠正')} · {doc.bankCorrections.length}</summary>
                {doc.bankCorrections.map(item=><p key={item.row}>{item.row} · {item.previous.date} → {item.date} ·
                  {' '}{format(BigInt(item.previous.amount),doc.report!.currency)} → {format(BigInt(item.amount),doc.report!.currency)}</p>)}
              </details>}
              {!!doc.brokerCorrections?.length&&<details className="unified-evidence-row">
                <summary>{tr('Reviewed fields','已人工核对字段')} · {doc.brokerCorrections.length}</summary>
                {doc.brokerCorrections.map(row=><p key={row.locator}>{row.locator} · {row.posted} · {row.reference??'—'}
                  {' · '}{row.kind}{' · '}{row.related??'—'}</p>)}
              </details>}
              {rows(doc,10)}
              {(doc.rows?.length??0)>10&&<p className="muted">{tr('First 10 rows shown.','此处预览前 10 笔。')}</p>}
            </div>;
          })}
          {batch.status!=='reversed'&&<button className="secondary compact" disabled={busy}
            onClick={()=>{setFailed('');setSignIn(false);setDeleting(batch.id);}}>{tr('Delete statement','删除账单')}</button>}
          {batch.status==='pending'&&broker&&!drafts.some(draft=>draft.id===batch.id)&&<BrokerStatementReview doc={broker} chart={chart} tr={tr}
            value={brokerChoice(batch.id,broker)} onChange={choice=>setBrokerChoice(batch.id,choice)} rules={context.evidence.brokerRules}/>}
          {(batch.status==='pending'||canMap&&hasMapping(batch.id))&&!drafts.some(draft=>draft.id===batch.id)&&(originalsOnly||documents.some(doc=>doc.status==='parsed'))&&<button className="primary" disabled={busy||!!broker&&!brokerReady(batch.id,broker)}
            onClick={()=>action(broker?brokerAction(batch.id,broker):confirmAction(batch.id))}>{originalsOnly&&!hasMapping(batch.id)?tr('Keep original','保留原件'):tr('Confirm statement','确认入账')}</button>}
        </div>
      </details>;
    })}
    {context&&context.evidence.batches.length>visible&&<div className="form">
      <button className="secondary compact" onClick={()=>setVisible(value=>value+20)}>{tr('Show earlier statements','查看更早账单')}</button>
    </div>}
    {context?.exceptions.length? <div className="form">
      <h3>{tr('Needs your review','待确认异常')} · {context.exceptions.length}</h3>
      {(context.exceptions.length>10||issueQuery||issueFilter!=='all')&&<>
        <label>{tr('Search date, account or description','搜索日期、账户或摘要')}
          <input type="search" autoComplete="off" value={issueQuery} onChange={e=>{setIssueQuery(e.target.value);setIssueLimit(15);}}/></label>
        <label>{tr('Review type','待核对类型')}<select value={issueFilter} onChange={e=>{setIssueFilter(e.target.value);setIssueLimit(15);}}>
          <option value="all">{tr('All items','全部')}</option>
          <option value="transfer">{tr('Unpaired transfers','未配对转账')}</option>
          <option value="unknown">{tr('Unknown purpose','用途未知')}</option>
          <option value="other">{tr('Other issues','其他异常')}</option>
        </select></label>
        <small role="status">{tr('Matching entries','符合条件的流水')} · {issues.length}</small>
      </>}
      {issues.slice(0,issueLimit).map(item=>{
        const suggestion=item.row&&suggestRule(context.evidence,item.row);
        return <div key={item.id}>
        <p>{item.row?.description??tr('Unmatched source document','尚未匹配的凭证')} · {item.row?.reference??item.locator}</p>
        {item.row&&item.reason!=='duplicate'&&<small>{item.row.posted} · {chart.find(a=>a.id==='account/'+item.row?.account)?.label??item.row.institution}
          {' · '}{format(BigInt(item.row.amount),item.row.currency)}</small>}
        {item.reason==='duplicate'&&item.row&&<p className="muted">
          {tr('Possible duplicate · ','可能重复 · ')}{item.row.posted} · {format(BigInt(item.row.amount),item.row.currency)}
        </p>}
        {!!item.matches?.length&&<form className="form" onSubmit={event=>{
          event.preventDefault();
          const target=new FormData(event.currentTarget).get('target');
          if(target) action({action:'match-overlap',id:item.id,target});
        }}>
          <label>{tr('Match to an existing manual entry','匹配到已有手工记录')}<select name="target" required defaultValue="">
            <option value="">{tr('Choose the matching entry','选择对应的记录')}</option>
            {item.matches.map(match=><option value={match.id} key={match.id}>{match.memo||match.kind}</option>)}
          </select></label>
          <button className="secondary compact" disabled={busy}>{tr('Link to entry','关联记录')}</button>
        </form>}
        {item.separate&&<button className="secondary compact" disabled={busy}
          onClick={()=>action({action:'keep-overlap',id:item.id})}>{tr('Confirm as a separate entry','确认为独立交易')}</button>}
        {(item.reason==='unknown'||item.reason==='transfer')&&item.row&&<>
          {suggestion&&<p className="muted">{suggestion.action==='expense'?tr('Saved rule: expense','已保存的规则：支出'):tr('Saved rule: income','已保存的规则：收入')}</p>}
          {item.row.type==='unknown'&&item.row.description.trim()&&!suggestion&&<label className="reset-agreement">
            <input type="checkbox" checked={!!remember[item.id]} onChange={event=>setRemember({...remember,[item.id]:event.target.checked})}/>
            {tr('Remember for this description and account','记住这个账户中相同摘要的分类')}</label>}
          <button className="secondary compact" disabled={busy}
            onClick={()=>action({action:'resolve',id:item.id,choice:BigInt(item.row!.amount)<0n?'expense':'income',
              remember:!suggestion&&item.row!.type==='unknown'&&!!remember[item.id]})}>
            {BigInt(item.row.amount)<0n?tr('Classify as expense','确认为支出'):tr('Classify as income','确认为收入')}</button>
        </>}
        {(item.reason==='unknown'||item.reason==='transfer')&&item.row&&<details className="unified-evidence-row">
          <summary>{tr('Other options','其他处理方式')}</summary>
          <form className="form" onSubmit={event=>{
            event.preventDefault();
            const counter=new FormData(event.currentTarget).get('counter');
            if(counter) action({action:'resolve',id:item.id,choice:'loan',counter});
          }}>
            <label>{tr('Loan counter-account','借贷对应账户')}<select name="counter" required>
              <option value="">{tr('Choose an account','请选择账户')}</option>
              {chart.filter(account=>account.currency===item.row?.currency&&account.id!=='account/'+item.row?.account&&
                (BigInt(item.row!.amount)<0n?account.ownership?.purpose==='receivable':account.role==='liability')).map(account=>
                <option key={account.id} value={account.id}>{account.label??account.id}</option>)}
            </select></label>
            <button className="secondary compact" disabled={busy}>{tr('Classify as loan','确认为借贷')}</button>
          </form>
        </details>}
      </div>;})}
      {issues.length>issueLimit&&<button type="button" className="secondary compact" onClick={()=>setIssueLimit(issueLimit+15)}>
        {tr('Show more entries','查看更多流水')} · {issueLimit} / {issues.length}</button>}
    </div>:null}
    {!!(context?.transfers?.matched.length||context?.transfers?.pending.length)&&<details className="unified-evidence-row">
      <summary>{tr('Transfer matches','转账匹配')}</summary>
      <div className="form">
        {context?.transfers?.matched.map(match=><div key={match.id}>
          <ul>{match.rows.map(row=><li key={row.key}>{row.posted} · {chart.find(account=>account.id==='account/'+row.account)?.label??row.account} · {row.description} · {format(BigInt(row.amount),row.currency)}</li>)}</ul>
          <button className="secondary compact" disabled={busy} onClick={()=>action({action:'unmatch-transfer',flow:match.id})}>
            {tr('Undo this match','撤销这组匹配')}</button>
        </div>)}
        {!!context?.transfers?.pending.length&&<fieldset>
          <legend>{tr('Choose entries for one transfer','选择属于同一笔转账的流水')}</legend>
          {context.transfers.pending.map(row=><label key={row.key} className="reset-agreement">
            <input type="checkbox" disabled={busy||transferKeys.length>=12&&!transferKeys.includes(row.key)}
              checked={transferKeys.includes(row.key)} onChange={event=>setTransferKeys(keys=>
                event.target.checked?[...keys,row.key]:keys.filter(key=>key!==row.key))}/>
            {row.posted} · {chart.find(account=>account.id==='account/'+row.account)?.label??row.account} · {row.description} · {format(BigInt(row.amount),row.currency)}
          </label>)}
          <button className="secondary compact" disabled={busy||transferKeys.length<2}
            onClick={()=>action({action:'rematch-transfer',keys:transferKeys})}>{tr('Confirm selected match','确认所选匹配')}</button>
        </fieldset>}
      </div>
    </details>}
    {context?.evidence.brokerRules?.some(rule=>!rule.disabledAt)&&<details className="unified-evidence-row">
      <summary>{tr('Broker statement rules','券商账单核对规则')}</summary>
      <div className="form">{context.evidence.brokerRules.filter(rule=>!rule.disabledAt).map(rule=><div key={rule.document+rule.locator}>
        <p>{rule.broker} · {rule.label} · {rule.kind}</p>
        <LedgerOriginal className="text-action" id={rule.document}>{tr('Download source statement','下载规则来源账单')}</LedgerOriginal>
        <button className="secondary compact" disabled={busy}
          onClick={()=>action({action:'disable-broker-rule',document:rule.document,locator:rule.locator})}>{tr('Stop using this rule','停用此规则')}</button>
      </div>)}</div>
    </details>}
    {!!savedRules.length&&<details className="unified-evidence-row">
      <summary>{tr('Saved classification rules','已保存的分类规则')}</summary>
      <div className="form">{savedRules.map(rule=>{
        const impact=ruleImpact(context!.evidence,rule,context!.exceptions);
        const keys=ruleSelection[rule.id]??[];
        return <details className="unified-evidence-row" key={rule.id}>
          <summary dir="auto">{rule.description} · {rule.action==='expense'?tr('Expense','支出'):tr('Income','收入')}</summary>
          <p>{impact.candidates.length} {tr('unclassified entries in scope','笔待分类流水符合条件')}</p>
          {!!impact.conflicts.length&&<p className="muted">{impact.conflicts.length} {tr('entries still need individual review','笔流水仍须逐笔核对')}</p>}
          {impact.candidates.length>0&&<fieldset>
            <legend>{tr('Choose entries to classify','选择要应用分类的流水')}</legend>
            {impact.candidates.map(item=><label className="reset-agreement" key={item.id}>
              <input type="checkbox" checked={keys.includes(item.id)} disabled={busy||keys.length>=ruleBatchLimit&&!keys.includes(item.id)}
                onChange={event=>setRuleSelection({...ruleSelection,[rule.id]:event.target.checked?[...keys,item.id]:keys.filter(id=>id!==item.id)})}/>
              {item.row!.posted} · {format(BigInt(item.row!.amount),item.row!.currency)}
            </label>)}
            <button className="secondary compact" disabled={busy||!keys.length}
              onClick={()=>action({action:'apply-rule',id:rule.id,items:keys})}>{tr('Confirm selected classifications','确认所选分类')}</button>
          </fieldset>}
          <button className="secondary compact" disabled={busy} onClick={()=>action({action:'disable-rule',id:rule.id})}>
            {tr('Stop using this rule','停用此规则')}</button>
        </details>;
      })}</div>
    </details>}
    {context?.evidence.ruleRuns?.some(run=>!run.undoneAt)&&<details className="unified-evidence-row">
      <summary>{tr('Applied classification rules','已应用的分类规则')}</summary>
      <div className="form">{context.evidence.ruleRuns.filter(run=>!run.undoneAt).map(run=><div key={run.id}>
        <p>{context.evidence.rules?.find(rule=>rule.id===run.rule)?.description} · {run.decisions.length} {tr('entries','笔流水')}</p>
        <button className="secondary compact" disabled={busy} onClick={()=>action({action:'undo-rule-run',id:run.id})}>
          {tr('Undo this application','撤销本次应用')}</button>
      </div>)}</div>
    </details>}
    {decisions.some(item=>item.event&&item.action!=='undo'&&!undoneDecisions.has(item.id))&&<details className="unified-evidence-row">
      <summary>{tr('Previous classifications','已确认的分类')}</summary>
      <div className="form">{decisions.filter(item=>item.event&&item.action!=='undo'&&!undoneDecisions.has(item.id)).slice(-20).reverse().map(item=><div key={item.id}>
        <p dir="auto">{previousRows.find(row=>bankSource(row)===item.item)?.description??tr('Reviewed transaction','已核对流水')}</p>
        <button className="secondary compact" disabled={busy} onClick={()=>action({action:'undo',id:item.item})}>
          {item.action==='match'?tr('Unlink statement row','取消流水关联'):item.action==='keep'?tr('Reverse separate entry','冲销独立交易'):
            tr('Undo classification','撤销分类')}</button>
      </div>)}</div>
    </details>}
    {deleting&&<WorkspaceSheet tr={tr} close={()=>{if(!busy)setDeleting(undefined);}} title={tr('Delete this statement?','确认删除账单？')}>
      <div className="form"><p>{tr('Aurum reverses exclusive entries and preserves the original for audit. Linked records may need review first.',
        'Aurum 会冲销仅属于此账单的分录，并保留原件供审计。部分关联记录需要先处理。')}</p>
        {failed&&<p className="message error" role="alert">{failed}</p>}
        {signIn&&<a className="secondary" href="/cdn-cgi/access/logout">{tr('Sign in again','重新登录')}</a>}
        <button className="primary reset-confirm" disabled={busy} onClick={()=>action({action:'delete',id:deleting})}>
          {tr('Confirm delete statement','确认删除账单')}</button>
      </div>
    </WorkspaceSheet>}
  </section>;
}
