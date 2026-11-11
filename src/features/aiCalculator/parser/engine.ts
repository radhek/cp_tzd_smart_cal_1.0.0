import { getCalculator } from '../../../calculators/registry';
import { validateInputs } from '../../../calculators/engine';
import { extractNumericEntities, normalizeIndicNumerals } from './numberNormalizer';
import { INTENT_RULES, IntentRule } from './intentRules';
import { extractSlotsForCalculator } from './slotExtractor';
import { ParseResult } from '../types';

export class LocalNLPParser {
  /**
   * Parses natural language query locally and deterministically.
   * NEVER calculates math or financial figures inside this function.
   */
  static parse(rawQuery: string): ParseResult {
    if (!rawQuery || !rawQuery.trim()) {
      return {
        matched: false,
        confidence: 0,
        inputs: {},
        missingRequiredFields: [],
        detectedKeywords: [],
        suggestedCalculators: ['finance-emi', 'finance-sip', 'business-gst', 'daily-bill-splitter'],
        ambiguityReason: 'no_intent_matched',
        userExplanation: 'Please enter a calculation query, for example: "EMI for 50 Lakh at 8.5% for 20 years"',
      };
    }

    const normalizedQuery = normalizeIndicNumerals(rawQuery.trim().toLowerCase());
    const numericTokens = extractNumericEntities(rawQuery);

    // 1. Score intent rules
    const scoredIntents: { rule: IntentRule; score: number; matchedKeywords: string[] }[] = [];

    for (const rule of INTENT_RULES) {
      // Check negative keywords (veto patterns)
      if (rule.negativeKeywords && rule.negativeKeywords.some(neg => normalizedQuery.includes(neg.toLowerCase()))) {
        continue;
      }

      let score = 0;
      const matchedKeywords: string[] = [];
      let hasPrimary = false;

      // Helper to check word or phrase match
      const checkMatch = (kw: string) => {
        const kwLower = kw.toLowerCase();
        if (kwLower.length <= 4 && !/[\u0900-\u0D7F]/.test(kwLower)) {
          // Use word boundary for short Latin tokens (e.g. 'si', 'ci', 'age', 'roi', 'emi')
          return new RegExp(`\\b${kwLower}\\b`, 'i').test(normalizedQuery);
        }
        return normalizedQuery.includes(kwLower);
      };

      // Check primary keywords
      for (const kw of rule.primaryKeywords) {
        if (checkMatch(kw)) {
          score = rule.baseConfidence;
          hasPrimary = true;
          matchedKeywords.push(kw);
          break; // Avoid double counting within primary keywords
        }
      }

      // Check secondary keywords
      for (const sec of rule.secondaryKeywords) {
        if (checkMatch(sec)) {
          score += hasPrimary ? 0.04 : 0.20;
          matchedKeywords.push(sec);
        }
      }

      if (score > 0) {
        scoredIntents.push({
          rule,
          score: Math.min(1.0, score),
          matchedKeywords,
        });
      }
    }

    // Sort by confidence score descending
    scoredIntents.sort((a, b) => b.score - a.score);

    // 2. If no intent matched with minimum confidence
    if (scoredIntents.length === 0 || scoredIntents[0].score < 0.45) {
      // Provide suggestions based on broad category or common calculators
      return {
        matched: false,
        confidence: scoredIntents[0]?.score || 0,
        inputs: {},
        missingRequiredFields: [],
        detectedKeywords: [],
        suggestedCalculators: ['finance-emi', 'finance-sip', 'business-gst', 'daily-bill-splitter'],
        ambiguityReason: 'no_intent_matched',
        userExplanation: "We couldn't clearly identify which calculator to use. Please choose a calculator or rephrase your query.",
      };
    }

    const topMatch = scoredIntents[0];
    const calculatorEntry = getCalculator(topMatch.rule.calculatorId);

    if (!calculatorEntry) {
      return {
        matched: false,
        confidence: 0,
        inputs: {},
        missingRequiredFields: [],
        detectedKeywords: topMatch.matchedKeywords,
        suggestedCalculators: ['finance-emi', 'business-gst'],
        ambiguityReason: 'no_intent_matched',
        userExplanation: 'Calculator definition not found in registry.',
      };
    }

    // 3. Extract slots
    const { inputs, missingFields } = extractSlotsForCalculator(
      calculatorEntry.definition,
      numericTokens,
      normalizedQuery
    );

    // 4. Validate inputs using core engine
    const validation = validateInputs(calculatorEntry.definition, inputs);
    const hasValidationErrors = !validation.isValid;

    // 5. Build user-friendly explanation
    let explanation = `Identified: ${calculatorEntry.definition.titleKey}`;
    if (missingFields.length > 0) {
      explanation += `. Missing required fields: ${missingFields.join(', ')}`;
    } else if (hasValidationErrors) {
      explanation += '. Some inputs need adjustments.';
    }

    // Alternate suggestions if close runners-up exist
    const suggestions = scoredIntents
      .slice(1, 4)
      .map(item => item.rule.calculatorId)
      .filter(id => id !== topMatch.rule.calculatorId);

    return {
      matched: true,
      calculatorId: topMatch.rule.calculatorId,
      definition: calculatorEntry.definition,
      confidence: topMatch.score,
      inputs,
      missingRequiredFields: missingFields,
      detectedKeywords: topMatch.matchedKeywords,
      suggestedCalculators: suggestions.length > 0 ? suggestions : undefined,
      ambiguityReason: missingFields.length > 0 ? 'missing_required_slots' : undefined,
      userExplanation: explanation,
    };
  }
}
