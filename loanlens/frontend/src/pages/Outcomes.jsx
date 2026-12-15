import { useContext, useMemo, useState } from 'react';
import { userContext } from '../context/userContext';
import './outcome_components/styling/outcome.css';
import ChatBox from './outcome_components/ChatBox';
import BankStatementDashboard from './outcome_components/BankDashboard';
import TaxReturnDashboard from './outcome_components/TaxDashboard';
import DocumentDetailsDashboard from './outcome_components/DocumentDetailsDashboard';
import { Citations } from './outcome_components/Evidence';

const STATUS_CONFIG = {
  idle: {label:"Unchecked"}, completed: {label:"Present"}, missing: {label:"Missing"},
};

const Outcomes = () => {
  const {
    documentGroups, uploadStatuses, uploadSummary, resetUploads, busy, denied,
    finalVerdict, getFinalVerdict,
  } = useContext(userContext);
  const [activeKey, setActiveKey] = useState(() => documentGroups?.[0]?.key ?? null);
  const progress = finalVerdict.progress;
  const cards = useMemo(() => {
    if (!Array.isArray(documentGroups)) {
      return [];
    }
    return documentGroups.map((group) => {
      const state = uploadStatuses?.[group.key] || {};
      const statusKey = state.status || "idle";
      const status = STATUS_CONFIG[statusKey] || STATUS_CONFIG.idle;

      return {
        key: group.key,
        title: group.title,
        statusKey,
        status,
        response: state.response,
      };
    });
  }, [documentGroups, uploadStatuses]);

  const { report, live, agentUrl, instruction, preview, receipt, evidence, caseId } = finalVerdict;
  const active = cards.find(card=>card.key===activeKey);
  const Dashboard = active.key==='bank' ? BankStatementDashboard :
    active.key==='tax' ? TaxReturnDashboard : DocumentDetailsDashboard;
  const submit = decision => () => getFinalVerdict(decision);
  return <div className="stack">
    <div className="between">
      <div className="ids">
        <small>Case ID · <code>{caseId}</code></small>
        {preview?.proposalId && <small>Proposal ID · <code>{preview.proposalId}</code></small>}
      </div>
      <div className="actions">
        <button disabled={busy} onClick={resetUploads}>Edit packet</button>
        <button disabled={busy} onClick={submit('refresh')}>Refresh note</button>
      </div>
    </div>
    <section className="banner card pad">
      <div className="kicker">Review status</div>
      <h2>{({ready:'Ready for review',review:'Needs review',incomplete:'Incomplete file'})[report.status]}</h2>
      <p>{report.summary}</p>
    </section>
    {live && <section className="card pad stack">
      <div className="between">
        <h2>TrueForge session</h2>
        <div className="actions">

          {agentUrl && /^https?:\/\//i.test(agentUrl) &&
            <a target="_blank" rel="noopener noreferrer" href={agentUrl}>Open TrueForge ↗</a>}
        </div>
      </div>
      {finalVerdict.uncertain && <p role="alert" className="error">Session launch unconfirmed. Check TrueForge. Do not resubmit.</p>}
      <p>Compare both IDs above with the tool request. Approve or deny only in TrueForge, then refresh here.</p>
      <small>This report uses local rules. Model commentary is advisory. Resolve subject ID disagreements independently before relying on these figures.</small>
      {progress && <p role="status" className="muted">
        Session · {progress.status}
        {progress.seconds != null && ' · '+progress.seconds+'s including review'}
        {progress.inputTokens != null && progress.outputTokens != null &&
          ' · '+progress.inputTokens+' input + '+progress.outputTokens+' output tokens'}
        {progress.hasSummary === false && ' · Check the session for a missing summary.'}
      </p>}
      {progress?.verification && <p><b>{progress.verification}</b></p>}
      {progress?.textMatches === false && <p role="alert" className="error">The session answer differs from the verified text. Use the cited record below.</p>}
      {progress?.textMatches === true && <small>Session text matches the cited record.</small>}
      <details open={progress?.textMatches === false}><summary>Verified text from the review log</summary>
        <pre>{finalVerdict.reviewText}</pre></details>
      <details><summary>Instruction and case ID</summary><pre>{instruction}</pre></details>
    </section>}
    <div className="grid outcome">
      <div className="stack">
        <section className="card pad stack">
          <h2>Findings</h2>
          {!report.findings.length && <p>No exceptions flagged by these checks. Review the indicators and sources below.</p>}
          {report.findings.map(item=><article key={item.id} className="issue">
            <h3>{item.reason}</h3><p>{item.next}</p>
            <Citations sources={item.sources}/>
          </article>)}
        </section>
        <ChatBox report={report} evidence={evidence}/>
      </div>
      <aside className="stack">
        <section className="card pad stack">
          <h2>Mock review note</h2>
          <p className="muted">The note records this status, summary and findings. It has no lending effect.</p>
          {preview?.note && <details><summary>Inspect exact note</summary>
            <pre>{JSON.stringify(preview.note,null,2)}</pre></details>}
          {receipt.applied ? <div role="status">
            <b className="ok">Recorded</b><p>Receipt · {receipt.receiptId}</p>
            <details><summary>Recorded note</summary><pre>{JSON.stringify(receipt.note,null,2)}</pre></details>
          </div> : denied || progress?.decision === "deny" ? <p role="status">Denied. No note recorded.</p> :
          live ? <p>No note receipt confirmed.</p> :
          preview?.proposalId ? <div className="actions">
            <button disabled={busy} className="primary" onClick={submit('approve')}>Record mock note</button>
            <button disabled={busy} onClick={submit('deny')}>Deny</button>
          </div> : <p>No note proposed.</p>}
        </section>
        <div className="card pad stack">
          <h2>Source documents · {uploadSummary.completed}/{uploadSummary.total}</h2>
          <div className="docs">
            {cards.map(card=><button key={card.key} aria-pressed={activeKey===card.key}
              onClick={()=>setActiveKey(card.key)}>
              {card.title}{card.statusKey!=='completed' && <small className="hold">{card.status.label}</small>}
            </button>)}
          </div>
          {active.statusKey==='completed' ?
            <Dashboard key={active.key} title={active.title} data={active.response}
              indicators={report.indicators} documentKey={active.key}/> :
            <div><p>{active.title} missing.</p><Citations sources={['/documents/'+active.key]}/></div>}
          <details><summary>Packet digest · SHA-256</summary><code>{evidence.digest}</code></details>
        </div>
      </aside>
    </div>
  </div>;
};
export default Outcomes;
