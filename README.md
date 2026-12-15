# Nori

Nori includes two separate TrueForge workflows. [CreditMatch](#creditmatch) reconciles event fees. [LoanLens](docs/dossiers.md) checks six synthetic documents and prepares an evidence note. The latter adapts the [cloned LoanLens application](loanlens/ORIGIN.md) across its Python backend and React frontend. Each workflow has its own input format, tools and approval policy. Use one workflow for both judge files.

## CreditMatch

A campus treasurer has a list of registration claims and one account’s direct credits. CreditMatch answers three questions. Which registrations have unique bank evidence? Which need investigation? How much incoming money remains unassigned?

One TrueForge agent uses six MCP tools. The matching engine accounts for every paise. The agent reviews exceptions and proposes a verified-only mock register update. TrueForge must pause for a human decision before that tool runs. **Synthetic data only. Nothing here transfers funds, contacts a registrant or connects to a bank.**

## Run the live demo

Use Node.js 24.19 or later in the 24.x line, npm, Python 3.11+ on PATH as python3 and a running [Ollama](https://ollama.com/) service. The tested system used Ollama 0.34.2 on Apple silicon. Allow space and memory for the 9B local model. Download and rehearse before the event. Internet access is needed for installation.

```sh
git clone https://github.com/rizamohamedt/nori.git
cd nori
ollama pull qwen3.5:9b
npm run setup:desk
npm run setup:forge
npm test
npm run score
npm run live
```

Open [CreditMatch](http://127.0.0.1:4281) or [LoanLens](http://127.0.0.1:4281/loanlens/). The following steps cover CreditMatch. See the [LoanLens input card, instructions and worked examples](docs/dossiers.md) for document review. Wait for the terminal to confirm native approval. Keep the terminal open. No key or environment file is required. Use a dedicated local account on a trusted laptop. Ports 4281 and 18891 must be free. Ollama listens on 11434.

1. Load one synthetic JSON file into Case A and press **Run in TrueForge**. Repeat immediately for Case B. Each submission gets a separate session with the same [instruction](src/workflow.js) and its own case ID.
2. Use **View session** on each case. Expand the tools in TrueForge. Compare the proposed registrations, evidence, case and proposal IDs with the desk before deciding. Use **Approve once** or deny. Never enable automatic approval. If the preview is empty, expect no approval prompt.
3. Click **Refresh register** for the receipt, elapsed time and token usage. The desk displays rupees. The tools and agent use paise. Verify exceptions and totals against the linked rows. A missing receipt means the update is unconfirmed.

Stop with Ctrl+C. The mock register and isolated TrueForge session store are disposable. For a local rehearsal without Ollama or TrueForge run `npm start` and open [port 4280](http://127.0.0.1:4280). Its simulated decisions cannot demonstrate native approval.

## CreditMatch input card

Upload one UTF-8 JSON object up to 64 KiB for a single synthetic INR account. Give an inclusive `from` and `to` in YYYY-MM-DD, `currency` equal to `INR`, 1–30 `claims` and 0–30 `bank` rows. Each row needs a unique `id`, `date`, 12-digit `ref` string and positive integer `paise` written as decimal digits without exponent or fraction. A claim also needs `registration` and may have a null reference. A bank row needs `kind` of `CREDIT` or `REVERSAL`. Use invented identifiers only. The [judge’s guide](docs/rubric.md) gives exact limits, precedence, manual answer keys, edge cases and zero-paise tolerance.

| Sample | Expected result |
| --- | --- |
| [Ordinary](examples/ordinary.json) | R1 and R2 verified for ₹800.00. Await approval. |
| [Contested](examples/contested.json) | Two competing claims and a ₹50.00 mismatch. Hold all three. ₹800.00 unassigned. |
| [Repeated](examples/repeated.json) | Count C1 once and flag C3. Propose R1 and R2 for ₹800.00. |

## Check the evidence

`npm run score` checks [25 labelled CreditMatch scenarios](eval/cases.js) and reports per-case failures, verification precision and recall, exact citation coverage, amount error and unexpected writes. `npm test` exercises the engine, permutations, HTTP service, MCP, session configuration and receipt handling. The same commands run the Python backend tests and [15 scored LoanLens cases](eval/dossiers.js). Both commands run locally without inference. Judge live model output separately.

See the [tool contract](docs/tools.md), [license and reuse notes](docs/dependencies.md) and [agent configuration](src/agent.js). The local service uses exact reference, date and amount matching. It cannot prove payer identity, resolve splits or settlement delays, or detect a forged statement. Gross unassigned credits include reversed credits. They are not a balance. Each case has an independent in-memory register. Reloading a file creates a new case.

## Live checks and recovery

- A refresh reads the original session. It never starts a new one. [Trace verification](src/trace.js) checks the tool results and approval order against the register. It does not grade model prose. Read the explanation beside the deterministic evidence.
- A model error or missing answer is an incomplete run. Show the warnings and the last confirmed receipt. Never treat an approval request or a timeout as success. Do not repeat a submission to recover a lost response.
- An ambiguous reference or a reversal needs human investigation. A valid, fully held file should finish without an approval request. An invalid file stops at the loader with field errors before any inference.
- One preview lasts ten minutes. Cases expire after one hour. Each submitted file gets an isolated register. Use this demo for one synthetic account per session. The [operator guide](docs/tools.md) covers storage, status and safety limits.
