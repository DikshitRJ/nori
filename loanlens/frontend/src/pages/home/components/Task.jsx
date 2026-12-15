import { useContext, useEffect, useRef } from "react";
import "../styling/task.css";
import { userContext } from "../../../context/userContext";

const Task = ({initial}) => {
  const {
    documentGroups, uploadStatuses, uploadSummary, uploadDocumentGroup,
    getFinalVerdict, source, name, editSource, busy,
  } = useContext(userContext);
  const first = useRef(true);
  useEffect(() => {
    if (first.current && !source && !name) uploadDocumentGroup(initial);
    first.current = false;
  }, []);

  const handleFileChange = event => {
    const inputEl = event.target;
    const files = Array.from(inputEl.files || []);
    if (files.length === 0) return;
    uploadDocumentGroup(files[0]);
    inputEl.value = "";
  };

  return <section className="grid editor">
    <div className="card pad stack">
      <div className="between"><h2>Case packet</h2><small>{name}</small></div>
      <textarea aria-label="Synthetic case JSON" spellCheck={false}
        disabled={busy} value={source} onChange={e=>editSource(e.target.value)}/>
      <div className="between">
        <p className="muted">Synthetic JSON · Amounts in cents</p>
        <button className="primary" disabled={busy || !source.trim()}
          onClick={()=>getFinalVerdict()}>Review documents →</button>
      </div>
    </div>
    <aside className="stack">
      <div className="upload-card stack">
        <h2>Load synthetic data</h2>
        <label className="upload-dropzone"
          onDragOver={e=>e.preventDefault()}
          onDrop={e=>{ e.preventDefault(); if (!busy) uploadDocumentGroup(e.dataTransfer.files.length===1 ? e.dataTransfer.files[0] : null); }}>
          <input type="file" className="upload-input" accept=".json,application/json"
            aria-label="Upload synthetic JSON" disabled={busy} onChange={handleFileChange}/>
          <b>Drop JSON or browse</b><small>One packet · 64 KiB max</small>
        </label>
        <div className="samples">
          {["complete","conflict","missing"].map(key=>
            <button key={key} aria-pressed={name===key+'.json'} disabled={busy}
              onClick={()=>uploadDocumentGroup(key)}>{key}</button>)}
        </div>
      </div>
      <div className="upload-card">
        <div className="between"><h2>Document check</h2>
          <b>{uploadSummary.completed} / {uploadSummary.total}</b></div>
        {documentGroups.map(item => {
          const uploadState = uploadStatuses[item.key] || {};
          const isCompleted = uploadState.status === 'completed';
          return <div key={item.key} className="file between">
            <span>{item.title}</span>
            <small className={isCompleted?'ok':'hold'}>{isCompleted?'Present':uploadState.status==='idle'?'Unchecked':'Missing'}</small>
          </div>;
        })}
        <p className="muted">Set a missing document to null. A missing file can still be reviewed.</p>
      </div>
    </aside>
  </section>;
};
export default Task;
