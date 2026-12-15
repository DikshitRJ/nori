export type Credit = {
  rowId: string; transactionId: string; date: string; senderId: string;
  displayName?: string; recipientId: string; paise: number;
}
type Period = { rowId: string; from: string; to: string }
export type Evidence = Period & (
  | { type: 'ownership'; senderId: string; personId: string }
  | { type: 'relationship'; personId: string; recipientPersonId: string; role: 'parent'|'sibling'|'child'|'spouse'|'other' }
  | { type: 'assertion'; senderId?: string; transactionId?: string; claim: string }
)
export type Packet = {
  caseId: string; recipientId: string; recipientPersonId: string;
  from: string; to: string; alertReason: string; flaggedIds: string[];
  credits: Credit[]; evidence: Evidence[];
}
export type Verdict = 'family'|'other'|'missing_owner'|'owner_conflict'|'missing_relationship'|'relationship_conflict'
export type Transfer = {
  transactionId: string; date: string; senderId: string; paise: number; flagged: boolean;
  creditIds: string[]; verdict: Verdict; ownerIds: string[]; relationshipIds: string[];
  assertionIds: string[]; personId?: string; role?: string;
}
export type Issue = { transactionId: string; reason: 'wrong_recipient'|'outside_period'|'conflicting_duplicate'; creditIds: string[] }
export type Action = { id: string; text: string; sources: string[] }
export type Report = {
  ledgerPaise: number; familyPaise: number; unattributedPaise: number; partial: boolean;
  transfers: Transfer[]; exclusions: Issue[]; missingFlags: string[];
  unusedEvidenceIds: string[]; actions: Action[];
}
