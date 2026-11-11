import test from 'node:test';
import assert from 'node:assert';
import { mapProjectRow, mapItemRow, mapHistoryRow } from '../src/services/workspace/workspaceMappers';

test('mapProjectRow maps SQLite row to WorkspaceProject model correctly', () => {
  const row = {
    id: 'proj_123',
    title: 'Home Renovation',
    description: 'Budget for kitchen & bath',
    category: 'finance',
    is_pinned: 1,
    is_archived: 0,
    created_at: 1700000000000,
    updated_at: 1700000005000,
  };

  const project = mapProjectRow(row);

  assert.strictEqual(project.id, 'proj_123');
  assert.strictEqual(project.title, 'Home Renovation');
  assert.strictEqual(project.description, 'Budget for kitchen & bath');
  assert.strictEqual(project.category, 'finance');
  assert.strictEqual(project.isPinned, true);
  assert.strictEqual(project.isArchived, false);
  assert.strictEqual(project.createdAt, 1700000000000);
  assert.strictEqual(project.updatedAt, 1700000005000);
});

test('mapItemRow parses JSON inputs and results safely', () => {
  const itemRow = {
    id: 'item_456',
    project_id: 'proj_123',
    item_type: 'calculation' as const,
    calculator_id: 'finance-emi',
    title: 'HDFC Home Loan',
    inputs_json: JSON.stringify({ principal: 5000000, rate: 8.5, tenure: 20 }),
    results_json: JSON.stringify({
      items: [
        { id: 'emi', labelKey: 'calculators.emi.monthlyEmi', value: 43391, type: 'currency', isPrimary: true }
      ]
    }),
    notes: 'Compared against SBI quote',
    order_index: 0,
    created_at: 1700000010000,
    updated_at: 1700000010000,
  };

  const item = mapItemRow(itemRow);

  assert.strictEqual(item.id, 'item_456');
  assert.strictEqual(item.projectId, 'proj_123');
  assert.strictEqual(item.itemType, 'calculation');
  assert.strictEqual(item.calculatorId, 'finance-emi');
  assert.strictEqual(item.title, 'HDFC Home Loan');
  assert.deepStrictEqual(item.inputs, { principal: 5000000, rate: 8.5, tenure: 20 });
  assert.strictEqual(item.results?.items[0].value, 43391);
  assert.strictEqual(item.notes, 'Compared against SBI quote');
});

test('mapItemRow handles corrupted or null JSON gracefully without crashing', () => {
  const corruptRow = {
    id: 'item_bad',
    project_id: 'proj_123',
    item_type: 'calculation' as const,
    calculator_id: 'finance-emi',
    title: 'Bad Item',
    inputs_json: '{invalid-json',
    results_json: null,
    notes: null,
    order_index: 1,
    created_at: 1700000020000,
    updated_at: 1700000020000,
  };

  const item = mapItemRow(corruptRow);
  assert.strictEqual(item.id, 'item_bad');
  assert.strictEqual(item.inputs, undefined);
  assert.strictEqual(item.results, undefined);
  assert.strictEqual(item.notes, '');
});

test('mapHistoryRow parses historical snapshots accurately', () => {
  const historyRow = {
    id: 'hist_789',
    item_id: 'item_456',
    inputs_json: JSON.stringify({ principal: 4000000, rate: 9.0 }),
    results_json: JSON.stringify({ items: [] }),
    notes_snapshot: 'Initial estimate',
    created_at: 1700000000000,
  };

  const snapshot = mapHistoryRow(historyRow);
  assert.strictEqual(snapshot.id, 'hist_789');
  assert.strictEqual(snapshot.itemId, 'item_456');
  assert.strictEqual(snapshot.inputs?.principal, 4000000);
  assert.strictEqual(snapshot.notesSnapshot, 'Initial estimate');
});
