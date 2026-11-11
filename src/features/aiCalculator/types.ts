import { CalculatorDefinition } from '../../types/calculator';

export interface ExtractedSlot {
  fieldId: string;
  value: any;
  rawMatchedText?: string;
  confidence: number;
}

export interface ParseResult {
  matched: boolean;
  calculatorId?: string;
  definition?: CalculatorDefinition;
  confidence: number; // 0.0 to 1.0
  inputs: Record<string, any>;
  missingRequiredFields: string[];
  detectedKeywords: string[];
  suggestedCalculators?: string[];
  ambiguityReason?: 'no_intent_matched' | 'multiple_intents' | 'missing_required_slots' | 'invalid_values';
  userExplanation: string;
}
