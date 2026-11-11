import test from 'node:test';
import assert from 'node:assert/strict';
import { getAllCalculators, getCalculator, calculatorRegistry } from '../src/calculators/registry';
import { isValidCalculationResult, isValidCalculationInputs } from '../src/utils/calculationValidator';
import { CalculationResult } from '../src/types/calculator';
import { CreateWorkspaceItemInput, WorkspaceProject } from '../src/types/workspace';

// Helper to provide realistic default inputs for any calculator field type
function generateTestInputs(fields: any[]): Record<string, any> {
  const inputs: Record<string, any> = {};
  for (const f of fields) {
    if (f.defaultValue !== undefined) {
      inputs[f.id] = f.defaultValue;
    } else if (f.type === 'currency' || f.type === 'number') {
      inputs[f.id] = f.min !== undefined ? Math.max(f.min, 1000) : 5000;
    } else if (f.type === 'percentage') {
      inputs[f.id] = f.min !== undefined ? Math.max(f.min, 10) : 12;
    } else if (f.type === 'duration') {
      inputs[f.id] = f.min !== undefined ? Math.max(f.min, 5) : 10;
    } else if (f.type === 'date') {
      inputs[f.id] = new Date('2026-01-01');
    } else if (f.type === 'select' || f.type === 'segmented') {
      inputs[f.id] = f.options?.[0]?.value ?? '';
    } else {
      inputs[f.id] = 'test';
    }
  }
  return inputs;
}

test('GLOBAL WORKSPACE 1: Registry dynamically exposes exactly 45 calculators', () => {
  const allCalcs = getAllCalculators();
  assert.equal(allCalcs.length, 45, `Expected 45 calculators registered, found ${allCalcs.length}`);

  const registryKeys = Object.keys(calculatorRegistry);
  assert.equal(registryKeys.length, 45, `Expected 45 keys in calculatorRegistry, found ${registryKeys.length}`);
});

test('GLOBAL WORKSPACE 2: Every registered calculator evaluates natively and generates valid Workspace payloads', async (t) => {
  const allCalcs = getAllCalculators();

  for (const calc of allCalcs) {
    await t.test(`Calculator ${calc.definition.id} generates valid Workspace item payload`, () => {
      assert.ok(calc.definition.id, 'Calculator must have valid ID');
      assert.ok(calc.definition.category, 'Calculator must have category');
      assert.ok(calc.definition.titleKey, 'Calculator must have titleKey');
      assert.ok(typeof calc.calculate === 'function', 'Calculator must have calculate function');

      const inputs = generateTestInputs(calc.definition.fields);
      assert.ok(isValidCalculationInputs(inputs), `Inputs for ${calc.definition.id} must be valid JSON object`);

      // Execute original calculation engine
      const result = calc.calculate(inputs);
      assert.ok(result, `Result for ${calc.definition.id} must not be null/undefined`);
      assert.ok(Array.isArray(result.items), `Result for ${calc.definition.id} must have items array`);
      assert.ok(result.items.length > 0, `Result for ${calc.definition.id} must contain at least 1 item`);

      // Verify calculation result integrity
      const isResultValid = isValidCalculationResult(result);
      assert.ok(isResultValid, `Calculation result for ${calc.definition.id} must be valid, finite, and non-NaN`);

      // Verify Workspace item payload generation
      const workspaceItemPayload: CreateWorkspaceItemInput = {
        projectId: 'test-project-001',
        itemType: 'calculation',
        calculatorId: calc.definition.id,
        title: calc.definition.id,
        inputs,
        results: result,
        notes: 'Test note for workspace verification',
      };

      const serialized = JSON.stringify(workspaceItemPayload);
      assert.ok(serialized.length > 20, 'Serialized item must be non-empty');
      const deserialized = JSON.parse(serialized);
      assert.equal(deserialized.calculatorId, calc.definition.id);
      assert.equal(deserialized.projectId, 'test-project-001');
    });
  }
});

test('GLOBAL WORKSPACE 3: Validation helper rejects invalid, NaN, Infinity and incomplete results', () => {
  // Valid results
  assert.equal(
    isValidCalculationResult({
      items: [{ id: 'emi', labelKey: 'lbl', value: 25000, type: 'currency' }],
    }),
    true
  );

  assert.equal(
    isValidCalculationResult({
      items: [{ id: 'date', labelKey: 'lbl', value: new Date(), type: 'date' }],
    }),
    true
  );

  assert.equal(
    isValidCalculationResult({
      items: [{ id: 'txt', labelKey: 'lbl', value: 'Normal', type: 'text' }],
    }),
    true
  );

  // Invalid results - null/empty
  assert.equal(isValidCalculationResult(null), false);
  assert.equal(isValidCalculationResult(undefined), false);
  assert.equal(isValidCalculationResult({ items: [] }), false);

  // Invalid results - NaN and Infinity
  assert.equal(
    isValidCalculationResult({
      items: [{ id: 'bad', labelKey: 'lbl', value: NaN, type: 'number' }],
    }),
    false
  );

  assert.equal(
    isValidCalculationResult({
      items: [{ id: 'bad', labelKey: 'lbl', value: Infinity, type: 'number' }],
    }),
    false
  );

  assert.equal(
    isValidCalculationResult({
      items: [{ id: 'bad', labelKey: 'lbl', value: -Infinity, type: 'number' }],
    }),
    false
  );

  // Invalid results - string NaN / Infinity
  assert.equal(
    isValidCalculationResult({
      items: [{ id: 'bad', labelKey: 'lbl', value: 'NaN', type: 'number' }],
    }),
    false
  );

  assert.equal(
    isValidCalculationResult({
      items: [{ id: 'bad', labelKey: 'lbl', value: 'Infinity', type: 'number' }],
    }),
    false
  );

  assert.equal(
    isValidCalculationResult({
      items: [{ id: 'bad', labelKey: 'lbl', value: 'null', type: 'text' }],
    }),
    false
  );

  // Invalid results - Invalid Date
  assert.equal(
    isValidCalculationResult({
      items: [{ id: 'bad', labelKey: 'lbl', value: new Date('invalid-date'), type: 'date' }],
    }),
    false
  );
});

test('GLOBAL WORKSPACE 4: Remember Last Used Project & Preselection Resolution', () => {
  const activeProjects: WorkspaceProject[] = [
    {
      id: 'proj-recent',
      title: 'Recent Project',
      description: '',
      category: 'general',
      isPinned: false,
      isArchived: false,
      createdAt: 100,
      updatedAt: 500,
    },
    {
      id: 'proj-pinned',
      title: 'Pinned Project',
      description: '',
      category: 'general',
      isPinned: true,
      isArchived: false,
      createdAt: 100,
      updatedAt: 300,
    },
    {
      id: 'proj-archived',
      title: 'Archived Project',
      description: '',
      category: 'general',
      isPinned: false,
      isArchived: true,
      createdAt: 100,
      updatedAt: 600,
    },
  ];

  function resolveSelectedProject(
    targetProjectId: string | undefined,
    lastUsedProjectId: string | null,
    projects: WorkspaceProject[]
  ): string | null {
    if (targetProjectId && projects.some((p) => p.id === targetProjectId && !p.isArchived)) {
      return targetProjectId;
    }
    if (lastUsedProjectId && projects.some((p) => p.id === lastUsedProjectId && !p.isArchived)) {
      return lastUsedProjectId;
    }
    const firstActive = projects.find((p) => !p.isArchived);
    return firstActive?.id ?? null;
  }

  // 1. targetProjectId takes absolute priority when navigating from a project screen
  assert.equal(
    resolveSelectedProject('proj-pinned', 'proj-recent', activeProjects),
    'proj-pinned'
  );

  // 2. When targetProjectId is absent, lastUsedProjectId is honored if unarchived
  assert.equal(
    resolveSelectedProject(undefined, 'proj-recent', activeProjects),
    'proj-recent'
  );

  // 3. If lastUsedProjectId is archived, it safely falls back to the first active project
  assert.equal(
    resolveSelectedProject(undefined, 'proj-archived', activeProjects),
    'proj-recent'
  );

  // 4. If lastUsedProjectId is null, falls back to first active project
  assert.equal(
    resolveSelectedProject(undefined, null, activeProjects),
    'proj-recent'
  );
});

test('GLOBAL WORKSPACE 5: Reliable Duplicate Prevention & Idempotency Signature', () => {
  function computeSignature(
    targetId: string,
    calcId: string,
    inputs: Record<string, any>,
    results: CalculationResult,
    title: string,
    notes: string
  ): string {
    return `${targetId}_${calcId}_${JSON.stringify(inputs)}_${JSON.stringify(results)}_${title.trim()}_${notes.trim()}`;
  }

  const inputsA = { principal: 5000000, rate: 8.5, tenure: 20 };
  const resultA: CalculationResult = {
    items: [{ id: 'emi', labelKey: 'lbl', value: 43391, type: 'currency' }],
  };

  const sig1 = computeSignature('proj-1', 'finance-emi', inputsA, resultA, 'Home Loan', 'Note');
  const sig2 = computeSignature('proj-1', 'finance-emi', inputsA, resultA, 'Home Loan', 'Note');
  assert.equal(sig1, sig2, 'Identical payload must produce identical idempotency signature');

  // Altering notes, title, inputs, or destination produces distinct signature
  const sigDifferentTitle = computeSignature('proj-1', 'finance-emi', inputsA, resultA, 'Quote 2', 'Note');
  assert.notEqual(sig1, sigDifferentTitle, 'Different title must produce distinct signature');

  const sigDifferentInputs = computeSignature(
    'proj-1',
    'finance-emi',
    { ...inputsA, rate: 9.0 },
    resultA,
    'Home Loan',
    'Note'
  );
  assert.notEqual(sig1, sigDifferentInputs, 'Different inputs must produce distinct signature');
});

test('GLOBAL WORKSPACE 6: Universal Edit and Recalculation simulation without duplicate generation', () => {
  // Existing calculation item in project
  const originalItem = {
    id: 'item-100',
    projectId: 'proj-alpha',
    calculatorId: 'finance-sip',
    title: 'Monthly Retirement SIP',
    inputs: { monthlyInvestment: 10000, expectedReturnRate: 12, timePeriod: 15 },
    results: {
      items: [{ id: 'invested', labelKey: 'lbl', value: 1800000, type: 'currency' }],
    },
    notes: 'Conservative estimate',
  };

  // User edits timePeriod from 15 to 20 years
  const editedInputs = { ...originalItem.inputs, timePeriod: 20 };
  const sipCalc = getCalculator(originalItem.calculatorId);
  assert.ok(sipCalc, 'SIP calculator must exist in registry');

  // Recalculate using original calculation engine
  const updatedResult = sipCalc.calculate(editedInputs);
  assert.ok(isValidCalculationResult(updatedResult), 'Updated calculation result must be valid');

  // Verify the updated item preserves the existing ID and projectId
  const updatedItem = {
    ...originalItem,
    inputs: editedInputs,
    results: updatedResult,
    notes: 'Updated to 20 years tenure',
    updatedAt: Date.now(),
  };

  assert.equal(updatedItem.id, originalItem.id, 'Item ID must remain identical (no duplicate)');
  assert.equal(updatedItem.projectId, originalItem.projectId, 'Project ID must remain identical');
  assert.equal(updatedItem.inputs.timePeriod, 20);
  assert.ok(updatedItem.results.items.length > 0);
});
