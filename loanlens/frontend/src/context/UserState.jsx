import { useCallback, useMemo, useState } from "react";
import { userContext } from "./userContext";

const DOCUMENT_GROUPS = [
  { key: "identity", title: "Identity document" },
  { key: "bank", title: "Bank statement" },
  { key: "tax", title: "Tax return" },
  { key: "credit", title: "Credit report" },
  { key: "income", title: "Income proof" },
  { key: "utility", title: "Utility bill" },
];

const createInitialUploadState = () =>
  DOCUMENT_GROUPS.reduce((acc, group) => {
    acc[group.key] = { status: "idle", response: null };
    return acc;
  }, {});

const UserState = ({ children, prop }) => {
  const { showAlert, host } = prop;
  const [source, setSource] = useState("");
  const [name, setName] = useState("");
  const [finalVerdict, setFinalVerdict] = useState(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(true);
  const [denied, setDenied] = useState(false);

  // Keep the exact text sent to the server. Re-serializing it would shift citations.
  const uploads = useMemo(() => {
    const state = createInitialUploadState();
    try {
      const documents = JSON.parse(source).documents;
      for (const group of DOCUMENT_GROUPS) {
        const response = documents?.[group.key];
        state[group.key] = {
          status: response && typeof response === 'object' && !Array.isArray(response)
            ? "completed" : "missing",
          response,
        };
      }
    } catch { /* Invalid drafts stay editable until submission. */ }
    return state;
  }, [source]);

  const completed = Object.values(uploads).filter(
    (item) => item.status === "completed"
  ).length;

  const resetUploads = useCallback(() => {
    setFinalVerdict(null);
    setEditing(true);
    setDenied(false);
    showAlert(null);
  }, [showAlert]);

  async function perform(work) {
    if (busy) return;
    showAlert(null);
    setBusy(true);
    try { await work(); }
    catch (error) { showAlert(error.message, "danger"); }
    finally { setBusy(false); }
  }

  const uploadDocumentGroup = (file) => perform(async () => {
    if (typeof file === "string") {
      const response = await fetch('/loanlens/examples/' + file + '.json');
      if (!response.ok) throw new Error("Unable to load this example.");
      setSource(await response.text());
      setName(file + '.json');
    } else {
      if (!file || !/\.json$/i.test(file.name)) throw new Error("Choose one JSON file.");
      if (file.size > 65536) throw new Error("Choose a file up to 64 KiB.");
      const text = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
      setSource(text);
      setName(file.name);
    }
  });

  const getFinalVerdict = (action = 'submit') => perform(async () => {
    const submit = action === 'submit';
    const refresh = action === 'refresh';
    const path = submit ? host : host + '/' + encodeURIComponent(finalVerdict.caseId)
      + (refresh ? '' : '/decision');
    const response = await fetch(path, refresh ? {} : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: submit ? source : JSON.stringify({proposalId: finalVerdict.preview.proposalId, decision:action}),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Could not load this case.");
    if (!submit && payload.caseId !== finalVerdict.caseId) throw new Error("Case ID changed. Reload the case.");
    setFinalVerdict(payload);
    setEditing(false);
    if (!refresh) setDenied(action === 'deny');
    if (submit) window.scrollTo(0,0);
  });

  const value = {
    documentGroups: DOCUMENT_GROUPS, uploadStatuses: uploads,
    uploadSummary: {completed, total:DOCUMENT_GROUPS.length},
    uploadDocumentGroup, resetUploads, finalVerdict, getFinalVerdict,
    source, name, busy, editing, denied,
    editSource(text) { setSource(text); setName("Edited input"); },
  };
  return <userContext.Provider value={value}>{children}</userContext.Provider>;
};
export default UserState;
