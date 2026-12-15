// A deliberately closed input vocabulary. Validation messages never echo raw input.
const identifier = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(value);
const reference = value => typeof value === 'string' && /^[0-9]{12}$/.test(value);
const money = value => Number.isSafeInteger(value) && value > 0 && value <= 10_000_000_000;

function isoDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const day = new Date(value);
  return Number.isFinite(day.valueOf()) && day.toISOString().slice(0, 10) === value;
}

const claimSchema = {
  id: identifier, registration: identifier, date: isoDay,
  ref: value => value === null || reference(value), paise: money,
};
const bankSchema = {
  id: identifier, kind: value => value === 'CREDIT' || value === 'REVERSAL',
  date: isoDay, ref: reference, paise: money,
};
const batchSchema = {
  currency: value => value === 'INR',
  from: isoDay, to: isoDay,
  claims: value => Array.isArray(value) && value.length >= 1 && value.length <= 30,
  bank: value => Array.isArray(value) && value.length <= 30,
};

function checkShape(input, schema, path, errors) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    errors.push(path + ' must be an object.');
    return;
  }
  if (Object.keys(input).some(key => !Object.hasOwn(schema, key))) {
    errors.push(path + ' has unsupported fields.');
  }
  for (const [name, accepts] of Object.entries(schema)) {
    if (!Object.hasOwn(input, name) || !accepts(input[name])) {
      errors.push(path + '.' + name + ' is missing or invalid.');
    }
  }
}

/** Return all field errors at the current level before inspecting dependent data. */
export function validate(batch) {
  const errors = [];
  checkShape(batch, batchSchema, 'batch', errors);
  if (errors.length) return errors;
  for (const [collection, schema] of [['claims', claimSchema], ['bank', bankSchema]]) {
    for (const [index, row] of batch[collection].entries()) {
      checkShape(row, schema, collection + '[' + index + ']', errors);
    }
  }
  if (errors.length) return errors;

  if (batch.from > batch.to) errors.push('Coverage starts after it ends.');
  const ids = new Set();
  for (const row of [...batch.claims, ...batch.bank]) {
    if (ids.has(row.id)) errors.push('Repeated row ID ' + row.id + '.');
    ids.add(row.id);
  }
  for (const row of batch.bank) {
    if (!covered(batch, row)) errors.push('Bank row ' + row.id + ' is outside coverage.');
  }
  const submitted = new Map();
  for (const row of batch.claims) {
    const first = submitted.get(row.registration);
    if (first && (first.ref !== row.ref || first.paise !== row.paise || first.date !== row.date)) {
      errors.push('Inconsistent claims for registration ' + row.registration + '.');
    }
    submitted.set(row.registration, row);
  }
  return errors;
}

function covered(batch, row) {
  return batch.from <= row.date && row.date <= batch.to;
}

// Called only after out-of-scope, repeated and competing claims are separated.
function decideSingleClaim(claim, bankRows) {
  if (bankRows.some(row => row.kind === 'REVERSAL')) {
    return { status: 'reversed', reason: 'A reversal references this payment. Check the statement history.' };
  }
  if (bankRows.length > 1) {
    return { status: 'ambiguous', reason: 'Multiple credits share this reference. Request a unique payment record.' };
  }
  if (bankRows.length === 0) {
    return { status: 'not_found', reason: 'Reference absent from this extract. Ask for bank confirmation.' };
  }

  const [credit] = bankRows;
  const differences = [];
  if (claim.date !== credit.date) differences.push('date');
  if (claim.paise !== credit.paise) differences.push('amount');
  if (differences.length) {
    return {
      status: 'conflict',
      reason: 'Check the ' + differences.join(' and ') + ' against bank row ' + credit.id + '.',
      deltaPaise: claim.paise - credit.paise,
    };
  }
  return { status: 'verified', reason: 'Reference, date and amount match one available credit.' };
}

function byId(a, b) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function classify(batch, claim, peers, matches) {
  const first = peers.find(row => row.registration === claim.registration);
  if (first.id !== claim.id) {
    return { status: 'duplicate', reason: 'Repeat of ' + first.id + ' for the same registration. Count only the first claim.' };
  }
  if (!covered(batch, claim)) {
    return { status: 'outside_coverage', reason: 'Claim date outside the statement. Request a covering extract.' };
  }
  if (claim.ref === null) {
    return { status: 'missing_reference', reason: 'Ask for the payment reference. An amount alone cannot identify a credit.' };
  }
  const competing = peers.filter(row => row.ref === claim.ref && covered(batch, row));
  if (competing.length > 1) {
    return {
      status: 'contested',
      reason: 'Reference shared by claims ' + competing.map(row => row.id).join(', ') + '. Hold all competing claims.',
    };
  }
  return decideSingleClaim(claim, matches);
}

/** Pure deterministic report. Bank evidence can support many holds but only one allocation. */
export function reconcile(batch) {
  const errors = validate(batch);
  if (errors.length) throw new TypeError(errors.join(' '));

  const claims = batch.claims.toSorted(byId);
  const bank = batch.bank.toSorted(byId);
  const first = new Map();
  for (const claim of claims) {
    if (!first.has(claim.registration)) first.set(claim.registration, claim);
  }
  const canonical = [...first.values()];
  const used = new Set();
  const rows = claims.map(claim => {
    const matches = covered(batch, claim) ? bank.filter(row => row.ref === claim.ref) : [];
    const decision = classify(batch, claim, canonical, matches);
    if (decision.status === 'verified') used.add(matches[0].id);
    const { id, registration, paise } = claim;
    return { id, registration, paise, bankIds: matches.map(row => row.id), ...decision };
  });
  // A reversal can be present even if no covered claim mentions its reference.
  // Keep it visible for review without folding it into either gross credit sum.
  const linked = new Set(rows.flatMap(row => row.bankIds));
  const unmatchedReversalIds = bank
    .filter(row => row.kind === 'REVERSAL' && !linked.has(row.id))
    .map(row => row.id);
  const unassigned = bank.filter(row => row.kind === 'CREDIT' && !used.has(row.id));
  return {
    verifiedPaise: bank.reduce((sum, row) => sum + (used.has(row.id) ? row.paise : 0), 0),
    unassignedPaise: unassigned.reduce((sum, row) => sum + row.paise, 0),
    rows,
    unassignedIds: unassigned.map(row => row.id),
    unmatchedReversalIds,
  };
}
