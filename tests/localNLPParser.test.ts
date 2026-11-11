import test from 'node:test';
import assert from 'node:assert';
import { LocalNLPParser } from '../src/features/aiCalculator/parser/engine';
import { getCalculator } from '../src/calculators/registry';

test('LocalNLPParser correctly identifies and slots EMI query', () => {
  const result = LocalNLPParser.parse('EMI for 50 lakh at 8.5% for 20 years');

  assert.strictEqual(result.matched, true);
  assert.strictEqual(result.calculatorId, 'finance-emi');
  assert.strictEqual(result.inputs.principal, 5000000);
  assert.strictEqual(result.inputs.rate, 8.5);
  assert.strictEqual(result.inputs.tenure, 20);
  assert.strictEqual(result.inputs.tenureUnit, 'years');
  assert.strictEqual(result.missingRequiredFields.length, 0);

  // Verify calculation engine executes output correctly
  const entry = getCalculator(result.calculatorId!);
  assert.ok(entry, 'Calculator entry must exist in registry');
  const calcResult = entry.calculate(result.inputs);
  const emiItem = calcResult.items.find(i => i.id === 'emi');
  assert.ok(emiItem, 'EMI result item should exist');
  assert.strictEqual(typeof emiItem.value, 'number');
  assert.strictEqual(Math.round(emiItem.value as number), 43391);
});

test('LocalNLPParser correctly identifies and slots SIP query', () => {
  const result = LocalNLPParser.parse('SIP of 10000 per month for 15 years at 12% return');

  assert.strictEqual(result.matched, true);
  assert.strictEqual(result.calculatorId, 'finance-sip');
  assert.strictEqual(result.inputs.monthlyInvestment, 10000);
  assert.strictEqual(result.inputs.expectedReturn, 12);
  assert.strictEqual(result.inputs.time, 15);
  assert.strictEqual(result.missingRequiredFields.length, 0);

  const entry = getCalculator(result.calculatorId!);
  const calcResult = entry!.calculate(result.inputs);
  const totalMaturity = calcResult.items.find(i => i.id === 'futureValue');
  assert.ok(totalMaturity, 'Maturity value should exist');
  assert.ok(Number(totalMaturity.value) > 1800000);
});

test('LocalNLPParser correctly identifies and slots GST queries', () => {
  const result = LocalNLPParser.parse('GST on 50000 at 18%');

  assert.strictEqual(result.matched, true);
  assert.strictEqual(result.calculatorId, 'business-gst');
  assert.strictEqual(result.inputs.baseAmount, 50000);
  assert.strictEqual(result.inputs.rate, 18);
  assert.strictEqual(result.inputs.gstType, 'intra');

  const entry = getCalculator(result.calculatorId!);
  const calcResult = entry!.calculate(result.inputs);
  const totalAmount = calcResult.items.find(i => i.id === 'finalAmount');
  assert.strictEqual(Number(totalAmount?.value), 59000);
});

test('LocalNLPParser correctly identifies bill splitter query with tip', () => {
  const result = LocalNLPParser.parse('Split ₹ 4500 among 4 friends with 10% tip');

  assert.strictEqual(result.matched, true);
  assert.strictEqual(result.calculatorId, 'daily-bill-splitter');
  assert.strictEqual(result.inputs.totalBill, 4500);
  assert.strictEqual(result.inputs.people, 4);
  assert.strictEqual(result.inputs.tipPercent, 10);

  const entry = getCalculator(result.calculatorId!);
  const calcResult = entry!.calculate(result.inputs);
  const perPerson = calcResult.items.find(i => i.id === 'perPerson');
  // (4500 + 450) / 4 = 1237.5
  assert.strictEqual(Number(perPerson?.value), 1237.5);
});

test('LocalNLPParser handles incomplete query safely and flags missing required fields', () => {
  const result = LocalNLPParser.parse('Calculate home loan EMI for 30 lakh');

  assert.strictEqual(result.matched, true);
  assert.strictEqual(result.calculatorId, 'finance-emi');
  assert.strictEqual(result.inputs.principal, 3000000);
  // Rate and tenure were not supplied
  assert.ok(result.missingRequiredFields.includes('rate'));
  assert.ok(result.missingRequiredFields.includes('tenure'));
  assert.strictEqual(result.ambiguityReason, 'missing_required_slots');
});

test('LocalNLPParser handles completely unrecognized or empty queries safely with fallback', () => {
  const emptyResult = LocalNLPParser.parse('');
  assert.strictEqual(emptyResult.matched, false);
  assert.strictEqual(emptyResult.ambiguityReason, 'no_intent_matched');
  assert.ok(emptyResult.suggestedCalculators && emptyResult.suggestedCalculators.length > 0);

  const gibberishResult = LocalNLPParser.parse('Tell me the weather in Mumbai tomorrow');
  assert.strictEqual(gibberishResult.matched, false);
  assert.strictEqual(gibberishResult.ambiguityReason, 'no_intent_matched');
  assert.ok(gibberishResult.suggestedCalculators && gibberishResult.suggestedCalculators.length > 0);
});

test('LocalNLPParser supports Hindi / Devanagari numerals and keywords', () => {
  const result = LocalNLPParser.parse('५० लाख का लोन ईएमआई 8.5% दर 20 वर्ष');

  assert.strictEqual(result.matched, true);
  assert.strictEqual(result.calculatorId, 'finance-emi');
  assert.strictEqual(result.inputs.principal, 5000000);
  assert.strictEqual(result.inputs.rate, 8.5);
  assert.strictEqual(result.inputs.tenure, 20);
});
