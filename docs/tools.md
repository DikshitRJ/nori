# CreditMatch tools

## Before connecting

Use a fresh synthetic batch. In live mode, configure TrueForge to **require a human decision for every `apply_register` call**. Disable automatic approval for this tool. If you cannot verify that policy, leave the connector disabled. The local practice buttons do not count as evidence of native approval.

The server checks case and proposal IDs and recomputes eligible rows. The connector authorizes access to the server. **Neither the connector credential nor a proposal proves user consent.** TrueForge must hold the call until a human accepts the exact proposed changes. A denial means the host must withhold the call. Never forward an approval flag or let an agent call the server directly outside the controlled host.

## One case, one decision

All six tools take the `caseId` returned when the dashboard loads a file. Only `apply_register` also takes `proposalId`. Both are opaque strings. No other arguments are accepted.

| Tool | What to inspect |
| --- | --- |
| `inspect_batch` | Original claim and bank rows, inclusive date range and currency. Match by ID, never by array position. |
| `match_credits` | Every verdict, reason and bank ID. A conflict's signed delta equals the claim less the bank credit, in paise. |
| `inspect_conflicts` | If there are holds or unassigned credits, review the exception rows and supporting evidence. A credit can appear in several holds while contributing only once to the gross unassigned sum. |
| `preview_register` | Compare each proposed registration, claim ID, bank ID and amount with the source. A null proposal ID means there is nothing to approve. |
| `apply_register` | After native approval only, commit the entire verified subset to this case's in-memory mock register. Never pass an amount or list of registrations. |
| `read_receipt` | Check `applied`, `registrationIds` and `receiptId`. When applied, verify the proposal ID, changes and total as well. |

Display cited amounts and held rows before requesting approval. On rejection, report no change only after reading the receipt. If a response is lost, read the receipt before taking further action. Repeating a completed proposal yields that same receipt. Never create a new case to retry a write.

## Limits

Each upload creates an isolated register, even for identical files. The service holds up to 128 cases per process. A case expires one hour after loading. A preview expires ten minutes after issue or when its case expires, whichever comes first. Previewing again before expiry reuses the same proposal. An expired preview requires a new preview and fresh approval. A restart discards all cases and receipts. There is no cross-upload deduplication, durable storage or real transfer.

## Transport

The live endpoint uses [MCP Streamable HTTP](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) at `/mcp`. POST one JSON-RPC 2.0 message per request using `application/json`. Include `application/json, text/event-stream` in Accept. After [initialization](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle), send the negotiated MCP-Protocol-Version header. The endpoint supports 2025-11-25, 2025-06-18 and 2025-03-26. It returns JSON for requests, 202 for notifications and 405 for GET. No SSE stream or persistent protocol session is required.

[Tool responses](https://modelcontextprotocol.io/specification/2025-11-25/server/tools) provide results as structured data and serialized text. A tool error has `isError: true`. Stop on any error and check state before reporting success. Run `node --test test/mcp.test.js test/tools.test.js test/register.test.js` for local checks. These tests do not exercise a TrueForge session or validate the host's approval configuration.

## Check a live trace

**Refresh register** joins the local receipt to the corresponding TrueForge session events. The session starts with one turn. The desk shows the latest state, the host’s token counts when available, and time from turn creation to completion rounded up to seconds, including any operator delay.

[The trace check](../src/trace.js) compares the case, match report, preview and receipt. For an approved update, it checks that the native pause and approval refer to the same tool call, that the tool result follows approval, and that the agent separately read back the receipt. A completed turn can still lack a summary or a complete approval path. Inspect the underlying session. This check cannot grade free-text explanations or prove who clicked a button.

The digest is SHA-256 over the submitted UTF-8 JSON text. Whitespace and property order matter. Field pointers give one-based lines and columns in the submitted text. Tabs count as one column. Different uploads still have different case IDs. Compare the case and proposal IDs on the desk with the native tool request.

If anything times out, check the receipt and session before considering further action. Never infer a write from a tool request. A missing or expired receipt is insufficient evidence of success. If a tool’s answers and the model’s explanation differ, pause the decision and inspect the cited rows.

The demo trusts the local TrueForge process. The host is bound to loopback with no multi-user authentication. The generated connector credential lives in the dedicated runtime for this run. A normal shutdown clears the temporary database. A forced process kill can leave temporary files. Do not expose the demo through a public tunnel.

For dense conflicts the MCP transport can factor repeated lists and reasons into shared dictionaries. Resolve bankIdsRef and reasonRef using the dictionaries before reading a verdict. The desk always renders expanded evidence. The [stress test](../test/compact.test.js) checks reconstruction.
