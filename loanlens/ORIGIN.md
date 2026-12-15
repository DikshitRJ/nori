# Upstream and scope

The [organizer’s championship entry](https://github.com/landing-ai/ade-fintech/blob/e60233fd1da1f802b5a9bee3460112c007049119/data/projects_data.json#L2-L10) links to [rrahul1011/loanlens_ai](https://github.com/rrahul1011/loanlens_ai/tree/52914547077dce5580da46e0ae15050522fec4e7). The branch is `ds_integration_v2`. The pinned source commit is `52914547077dce5580da46e0ae15050522fec4e7`.

Copyright (c) 2025 LoanLens. The [original MIT license](LICENSE) accompanies the adapted application. It applies to the upstream work. The original project’s loan-document workflow, Python services and React application are the foundation of this review desk.

The source checkout was made by cloning that branch. Sparse checkout excluded records, media, binary indexes and generated case history. This repository carries the adapted application, without upstream Git history. The original source and its license remain inspectable at the pinned link.

Nori accepts synthetic, structured documents. No upstream applicant files, pretrained indexes, conversation memories, branding assets, direct model SDKs or access keys are distributed. The only permitted write is to a case-local mock review log. A note records evidence for a reviewer and never grants or denies credit.

## Changes from the championship version

- [Backend map](backend/PORT.md) covers the six document processors, evaluation, scoring, case retrieval, summary and routing. The Node server starts the adapted Python controller without a network-facing application server. Original model, OCR and embedding clients are not invoked.
- The [original React application](https://github.com/rrahul1011/loanlens_ai/tree/52914547077dce5580da46e0ae15050522fec4e7/frontend/src) supplies the app and component structure. [UserState](frontend/src/context/UserState.jsx) retains document-group state, but submits one packet. [Task](frontend/src/pages/home/components/Task.jsx) checks intake for each of two independent slots. [Outcomes](frontend/src/pages/Outcomes.jsx) retains document cards and dashboard selection with new review, source and receipt views.
- [DocumentDetailsDashboard](frontend/src/pages/outcome_components/DocumentDetailsDashboard.jsx) adapts formatting and field grouping. The bank and tax views show units and exact input links. [ChatBox](frontend/src/pages/outcome_components/ChatBox.jsx) is now local search over the active case. There is no second chat model.
- Upstream direct hosted extraction, image analysis, vector databases, sample uploads and lending verdicts were removed. Synthetic extracts replace live documents. Nori supplies the [tool and receipt layer](../src/loan.js), [TrueForge connection](../src/trueforge.js), [source locations](../src/vendor/source-map.js), [trace validation](../src/note-trace.js) and [scored cases](../eval/dossiers.js). CreditMatch is the separate fee workflow.
