import { calculatorRegistry } from '../src/calculators/registry';
import { INTENT_RULES } from '../src/features/aiCalculator/parser/intentRules';
import { LocalNLPParser } from '../src/features/aiCalculator/parser/engine';

console.log('--- STARTING CALCULATOR AUDIT ---');

const parser = new LocalNLPParser();
const registeredEntries = Object.entries(calculatorRegistry);
console.log(`Total Registered Calculators: ${registeredEntries.length}`);

const ruleMap = new Map<string, any>();
for (const rule of INTENT_RULES) {
  ruleMap.set(rule.calculatorId, rule);
}

console.log(`Total Intent Rules: ${INTENT_RULES.length}`);

// 1. Check intent rule alignment with registry
const unmappedCalculators: string[] = [];
for (const [id] of registeredEntries) {
  if (!ruleMap.has(id)) {
    unmappedCalculators.push(id);
  }
}

const invalidRules: string[] = [];
for (const rule of INTENT_RULES) {
  if (!calculatorRegistry[rule.calculatorId]) {
    invalidRules.push(rule.calculatorId);
  }
}

console.log('Unmapped Calculators (in registry, no rule):', unmappedCalculators);
console.log('Invalid Rules (in rules, not in registry):', invalidRules);
