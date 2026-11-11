import { calculatorRegistry } from '../src/calculators/registry';
import { LocalNLPParser } from '../src/features/aiCalculator/parser/engine';

// We import the prompt dictionary from our productionAudit test
import { AUDIT_PROMPTS } from './audit_prompts_data';

console.log('=== RUNNING 225 PROMPT NLP PARSER AUDIT ===');

let total = 0;
let passed = 0;
const failures: { calcId: string; prompt: string; expected: string; got: string; confidence: number }[] = [];

for (const [calcId, prompts] of Object.entries(AUDIT_PROMPTS)) {
  for (const prompt of prompts) {
    total++;
    const res = LocalNLPParser.parse(prompt);
    if (res.calculatorId === calcId && res.confidence >= 0.7) {
      passed++;
    } else {
      failures.push({
        calcId,
        prompt,
        expected: calcId,
        got: res.calculatorId || 'undefined',
        confidence: res.confidence,
      });
    }
  }
}

console.log(`Total Prompts: ${total}`);
console.log(`Passed: ${passed} (${((passed / total) * 100).toFixed(1)}%)`);
console.log(`Failed: ${failures.length}`);

if (failures.length > 0) {
  console.log('\n--- DETAILED FAILURES ---');
  for (const f of failures) {
    console.log(`[${f.calcId}] Prompt: "${f.prompt}" -> Got: "${f.got}" (Confidence: ${f.confidence.toFixed(2)})`);
  }
}
