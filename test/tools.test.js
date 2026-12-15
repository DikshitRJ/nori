import test from 'node:test';
import assert from 'node:assert/strict';
import { checkArguments, toolDefinitions, ToolError } from '../src/tools.js';

test('only apply_register declares writes, and takes only the two identifiers', () => {
  const tools = toolDefinitions();
  assert.equal(tools.length, 6);
  assert.deepEqual(tools.filter(t => !t.annotations.readOnlyHint).map(t => t.name), ['apply_register']);
  for (const tool of tools) {
    const args = { caseId: 'abc' };
    if (tool.name === 'apply_register') args.proposalId = 'def';
    assert.deepEqual(tool.inputSchema.required, Object.keys(args));
    assert.equal(tool.inputSchema.additionalProperties, false);
    checkArguments(tool.name, args);
    for (const extra of [{ approved: true }, { amount: 1000 }, { registration: 'R4' }]) {
      assert.throws(() => checkArguments(tool.name, { ...args, ...extra }), ToolError);
    }
  }
});

test('reject missing IDs, empty values and unrelated tool names', () => {
  for (const args of [{}, null, [], { caseId: '   ' }, { caseId: 1 }, { caseId: 'x'.repeat(129) }]) {
    assert.throws(() => checkArguments('inspect_batch', args), ToolError);
  }
  assert.throws(() => checkArguments('apply_register', { caseId: 'abc' }), ToolError);
  assert.throws(() => checkArguments('constructor', { caseId: 'abc' }), ToolError);
});
