import test from 'node:test';
import assert from 'node:assert';
import { extractNumericEntities, parseScaleSuffix, normalizeIndicNumerals } from '../src/features/aiCalculator/parser/numberNormalizer';

test('parseScaleSuffix handles Indian and Western scale units', () => {
  assert.strictEqual(parseScaleSuffix(50, 'lakh'), 5000000);
  assert.strictEqual(parseScaleSuffix(50, 'L'), 5000000);
  assert.strictEqual(parseScaleSuffix(50, 'lac'), 5000000);
  assert.strictEqual(parseScaleSuffix(1.5, 'cr'), 15000000);
  assert.strictEqual(parseScaleSuffix(2, 'crore'), 20000000);
  assert.strictEqual(parseScaleSuffix(10, 'k'), 10000);
  assert.strictEqual(parseScaleSuffix(2.5, 'm'), 2500000);
  assert.strictEqual(parseScaleSuffix(50, 'लाख'), 5000000);
  assert.strictEqual(parseScaleSuffix(1, 'કરોડ'), 10000000);
});

test('normalizeIndicNumerals converts Devanagari and Gujarati numerals to ASCII digits', () => {
  assert.strictEqual(normalizeIndicNumerals('५० लाख'), '50 लाख');
  assert.strictEqual(normalizeIndicNumerals('૧.૫ કરોડ'), '1.5 કરોડ');
  assert.strictEqual(normalizeIndicNumerals('१२३४५'), '12345');
  assert.strictEqual(normalizeIndicNumerals('૬૭૮૯૦'), '67890');
});

test('extractNumericEntities extracts currency amounts, percentages, and durations accurately', () => {
  const query = 'Calculate EMI for 50 Lakh home loan at 8.5% interest for 20 years';
  const tokens = extractNumericEntities(query);

  const amountToken = tokens.find(t => t.type === 'currency_or_amount');
  const percentToken = tokens.find(t => t.type === 'percentage');
  const durationToken = tokens.find(t => t.type === 'duration_years');

  assert.ok(amountToken, 'Should extract amount token');
  assert.strictEqual(amountToken.value, 5000000);

  assert.ok(percentToken, 'Should extract percentage token');
  assert.strictEqual(percentToken.value, 8.5);

  assert.ok(durationToken, 'Should extract duration token');
  assert.strictEqual(durationToken.value, 20);
});

test('extractNumericEntities handles rupee symbol and Indian terminology', () => {
  const query = 'Split ₹ 4500 bill among 4 people with 10% tip';
  const tokens = extractNumericEntities(query);

  const billToken = tokens.find(t => t.value === 4500);
  const peopleToken = tokens.find(t => t.value === 4);
  const tipToken = tokens.find(t => t.value === 10 && t.type === 'percentage');

  assert.ok(billToken, 'Should identify ₹4500');
  assert.ok(peopleToken, 'Should identify 4 people');
  assert.ok(tipToken, 'Should identify 10% tip');
});
