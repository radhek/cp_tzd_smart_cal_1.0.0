import { CalculatorDefinition } from '../../../types/calculator';
import { ParsedNumberToken } from './numberNormalizer';

export const extractSlotsForCalculator = (
  definition: CalculatorDefinition,
  tokens: ParsedNumberToken[],
  normalizedQuery: string
): { inputs: Record<string, any>; missingFields: string[] } => {
  const inputs: Record<string, any> = {};
  const usedTokenIndices = new Set<number>();
  const queryLower = normalizedQuery.toLowerCase();

  // Helper to mark token as consumed
  const consumeToken = (idx: number, fieldId: string, value: any) => {
    usedTokenIndices.add(idx);
    inputs[fieldId] = value;
  };

  switch (definition.id) {
    case 'finance-emi':
    case 'finance-loan': {
      // 1. Percentage -> rate
      const rateIdx = tokens.findIndex((t, i) => !usedTokenIndices.has(i) && t.type === 'percentage');
      if (rateIdx !== -1) {
        consumeToken(rateIdx, 'rate', tokens[rateIdx].value);
      }

      // 2. Duration -> tenure / time
      const tenureIdx = tokens.findIndex((t, i) => 
        !usedTokenIndices.has(i) && (t.type === 'duration_years' || t.type === 'duration_months')
      );
      if (tenureIdx !== -1) {
        const token = tokens[tenureIdx];
        const fieldName = definition.id === 'finance-emi' ? 'tenure' : 'time';
        consumeToken(tenureIdx, fieldName, token.value);
        if (definition.id === 'finance-emi') {
          inputs['tenureUnit'] = token.type === 'duration_months' ? 'months' : 'years';
        }
      }

      // 3. Currency / Largest amount -> principal
      const remaining = tokens
        .map((t, idx) => ({ t, idx }))
        .filter(({ idx }) => !usedTokenIndices.has(idx));
      
      const currencyMatch = remaining.find(({ t }) => t.type === 'currency_or_amount') ||
                            remaining.sort((a, b) => b.t.value - a.t.value)[0];
      if (currencyMatch) {
        consumeToken(currencyMatch.idx, 'principal', currencyMatch.t.value);
      }

      // 4. If tenure still missing, look for a remaining small integer (e.g. "for 20")
      const fieldName = definition.id === 'finance-emi' ? 'tenure' : 'time';
      if (!inputs[fieldName]) {
        const fallbackTenure = tokens
          .map((t, idx) => ({ t, idx }))
          .filter(({ idx, t }) => !usedTokenIndices.has(idx) && t.value >= 1 && t.value <= 40)[0];
        if (fallbackTenure) {
          consumeToken(fallbackTenure.idx, fieldName, fallbackTenure.t.value);
          if (definition.id === 'finance-emi' && !inputs['tenureUnit']) {
            inputs['tenureUnit'] = 'years';
          }
        }
      }
      break;
    }

    case 'finance-sip': {
      // 1. Percentage -> expectedReturn
      const rateIdx = tokens.findIndex((t, i) => !usedTokenIndices.has(i) && t.type === 'percentage');
      if (rateIdx !== -1) {
        consumeToken(rateIdx, 'expectedReturn', tokens[rateIdx].value);
      }

      // 2. Duration -> time
      const timeIdx = tokens.findIndex((t, i) => 
        !usedTokenIndices.has(i) && (t.type === 'duration_years' || t.type === 'duration_months')
      );
      if (timeIdx !== -1) {
        consumeToken(timeIdx, 'time', tokens[timeIdx].value);
      }

      // 3. Amount -> monthlyInvestment
      const remaining = tokens
        .map((t, idx) => ({ t, idx }))
        .filter(({ idx }) => !usedTokenIndices.has(idx));
      const amountMatch = remaining.find(({ t }) => t.type === 'currency_or_amount') || remaining[0];
      if (amountMatch) {
        consumeToken(amountMatch.idx, 'monthlyInvestment', amountMatch.t.value);
      }

      // 4. Fallback time if missing
      if (!inputs['time']) {
        const fallbackTime = tokens
          .map((t, idx) => ({ t, idx }))
          .filter(({ idx, t }) => !usedTokenIndices.has(idx) && t.value >= 1 && t.value <= 50)[0];
        if (fallbackTime) {
          consumeToken(fallbackTime.idx, 'time', fallbackTime.t.value);
        }
      }
      break;
    }

    case 'finance-simple-interest':
    case 'finance-compound-interest': {
      // Percentage -> rate
      const rateIdx = tokens.findIndex((t, i) => !usedTokenIndices.has(i) && t.type === 'percentage');
      if (rateIdx !== -1) {
        consumeToken(rateIdx, 'rate', tokens[rateIdx].value);
      }

      // Duration -> time
      const timeIdx = tokens.findIndex((t, i) => 
        !usedTokenIndices.has(i) && (t.type === 'duration_years' || t.type === 'duration_months')
      );
      if (timeIdx !== -1) {
        consumeToken(timeIdx, 'time', tokens[timeIdx].value);
      }

      // Amount -> principal
      const remaining = tokens
        .map((t, idx) => ({ t, idx }))
        .filter(({ idx }) => !usedTokenIndices.has(idx));
      const amountMatch = remaining.find(({ t }) => t.type === 'currency_or_amount') || remaining[0];
      if (amountMatch) {
        consumeToken(amountMatch.idx, 'principal', amountMatch.t.value);
      }

      // Fallback time
      if (!inputs['time']) {
        const fallbackTime = tokens
          .map((t, idx) => ({ t, idx }))
          .filter(({ idx, t }) => !usedTokenIndices.has(idx) && t.value >= 1 && t.value <= 50)[0];
        if (fallbackTime) {
          consumeToken(fallbackTime.idx, 'time', fallbackTime.t.value);
        }
      }
      if (definition.id === 'finance-compound-interest' && !inputs['frequency']) {
        inputs['frequency'] = '1';
      }
      break;
    }

    case 'finance-discount': {
      // Percentage -> discountPercent
      const rateIdx = tokens.findIndex((t, i) => !usedTokenIndices.has(i) && t.type === 'percentage');
      if (rateIdx !== -1) {
        consumeToken(rateIdx, 'discountPercent', tokens[rateIdx].value);
      }

      // Amount -> originalPrice
      const remaining = tokens
        .map((t, idx) => ({ t, idx }))
        .filter(({ idx }) => !usedTokenIndices.has(idx));
      const priceMatch = remaining.find(({ t }) => t.type === 'currency_or_amount') || remaining[0];
      if (priceMatch) {
        consumeToken(priceMatch.idx, 'originalPrice', priceMatch.t.value);
      }
      break;
    }

    case 'business-gst':
    case 'business-gst-inclusive':
    case 'business-gst-exclusive':
    case 'business-cgst':
    case 'business-sgst':
    case 'business-igst': {
      // 1. Rate: either percentage token or known GST slab (0, 5, 12, 18, 28)
      const rateIdx = tokens.findIndex((t, i) => 
        !usedTokenIndices.has(i) && (t.type === 'percentage' || [0, 5, 12, 18, 28].includes(t.value))
      );
      if (rateIdx !== -1) {
        consumeToken(rateIdx, 'rate', tokens[rateIdx].value);
      }

      // 2. Base / Final amount
      const remaining = tokens
        .map((t, idx) => ({ t, idx }))
        .filter(({ idx }) => !usedTokenIndices.has(idx));
      const amountMatch = remaining.find(({ t }) => t.type === 'currency_or_amount') || remaining[0];
      if (amountMatch) {
        const amountField = definition.id === 'business-gst-inclusive' ? 'finalAmount' : 'baseAmount';
        consumeToken(amountMatch.idx, amountField, amountMatch.t.value);
      }

      // 3. GST Type (if definition requires it)
      if (definition.fields.some(f => f.id === 'gstType')) {
        const isInter = queryLower.includes('inter') || queryLower.includes('igst') || queryLower.includes('outside state');
        inputs['gstType'] = isInter ? 'inter' : 'intra';
      }
      break;
    }

    case 'finance-lump-sum': {
      const rateIdx = tokens.findIndex((t, i) => !usedTokenIndices.has(i) && t.type === 'percentage');
      if (rateIdx !== -1) {
        consumeToken(rateIdx, 'rate', tokens[rateIdx].value);
      }
      const timeIdx = tokens.findIndex((t, i) => 
        !usedTokenIndices.has(i) && (t.type === 'duration_years' || t.type === 'duration_months')
      );
      if (timeIdx !== -1) {
        consumeToken(timeIdx, 'time', tokens[timeIdx].value);
      }
      const remaining = tokens
        .map((t, idx) => ({ t, idx }))
        .filter(({ idx }) => !usedTokenIndices.has(idx));
      const amountMatch = remaining.find(({ t }) => t.type === 'currency_or_amount') || remaining[0];
      if (amountMatch) {
        consumeToken(amountMatch.idx, 'investment', amountMatch.t.value);
      }
      if (!inputs['time']) {
        const fallbackTime = tokens
          .map((t, idx) => ({ t, idx }))
          .filter(({ idx, t }) => !usedTokenIndices.has(idx) && t.value >= 1 && t.value <= 50)[0];
        if (fallbackTime) {
          consumeToken(fallbackTime.idx, 'time', fallbackTime.t.value);
        }
      }
      break;
    }

    case 'finance-roi': {
      const remaining = tokens
        .map((t, idx) => ({ t, idx }))
        .filter(({ idx }) => !usedTokenIndices.has(idx));
      if (remaining.length >= 2) {
        consumeToken(remaining[0].idx, 'initial', remaining[0].t.value);
        consumeToken(remaining[1].idx, 'final', remaining[1].t.value);
      } else if (remaining[0]) {
        consumeToken(remaining[0].idx, 'initial', remaining[0].t.value);
      }
      break;
    }

    case 'finance-profit-loss':
    case 'finance-margin': {
      const remaining = tokens
        .map((t, idx) => ({ t, idx }))
        .filter(({ idx }) => !usedTokenIndices.has(idx));
      if (remaining.length >= 2) {
        consumeToken(remaining[0].idx, 'cost', remaining[0].t.value);
        consumeToken(remaining[1].idx, 'revenue', remaining[1].t.value);
      } else if (remaining[0]) {
        consumeToken(remaining[0].idx, 'cost', remaining[0].t.value);
      }
      break;
    }

    case 'finance-markup': {
      const rateIdx = tokens.findIndex((t, i) => !usedTokenIndices.has(i) && t.type === 'percentage');
      if (rateIdx !== -1) {
        consumeToken(rateIdx, 'markupPercent', tokens[rateIdx].value);
      }
      const remaining = tokens
        .map((t, idx) => ({ t, idx }))
        .filter(({ idx }) => !usedTokenIndices.has(idx));
      if (remaining[0]) {
        consumeToken(remaining[0].idx, 'cost', remaining[0].t.value);
      }
      break;
    }

    case 'business-commission': {
      const rateIdx = tokens.findIndex((t, i) => !usedTokenIndices.has(i) && t.type === 'percentage');
      if (rateIdx !== -1) {
        consumeToken(rateIdx, 'commissionRate', tokens[rateIdx].value);
      }
      const remaining = tokens
        .map((t, idx) => ({ t, idx }))
        .filter(({ idx }) => !usedTokenIndices.has(idx));
      if (remaining[0]) {
        consumeToken(remaining[0].idx, 'salesAmount', remaining[0].t.value);
      }
      inputs['commissionMode'] = 'deduct';
      break;
    }

    case 'business-break-even': {
      const remaining = tokens
        .map((t, idx) => ({ t, idx }))
        .filter(({ idx }) => !usedTokenIndices.has(idx));
      if (remaining[0]) consumeToken(remaining[0].idx, 'fixedCosts', remaining[0].t.value);
      if (remaining[1]) consumeToken(remaining[1].idx, 'variableCost', remaining[1].t.value);
      if (remaining[2]) consumeToken(remaining[2].idx, 'sellingPrice', remaining[2].t.value);
      break;
    }

    case 'daily-bill-splitter': {
      // 1. Tip percent if present
      const tipIdx = tokens.findIndex((t, i) => !usedTokenIndices.has(i) && t.type === 'percentage');
      if (tipIdx !== -1) {
        consumeToken(tipIdx, 'tipPercent', tokens[tipIdx].value);
      } else {
        inputs['tipPercent'] = 0;
      }

      // 2. People count: look for word before/after "people", "friends", "persons", "among", "with"
      const peopleMatch = tokens
        .map((t, idx) => ({ t, idx }))
        .filter(({ idx, t }) => !usedTokenIndices.has(idx) && t.value >= 1 && t.value <= 100 && Number.isInteger(t.value));
      
      if (peopleMatch.length > 0) {
        // Choose the one nearest keywords "people", "person", "friends", "among"
        let bestPeople = peopleMatch[0];
        for (const item of peopleMatch) {
          const surrounding = queryLower.substring(Math.max(0, item.t.startIndex - 15), Math.min(queryLower.length, item.t.endIndex + 15));
          if (/people|person|friends|among|divided|each|members/.test(surrounding)) {
            bestPeople = item;
            break;
          }
        }
        consumeToken(bestPeople.idx, 'people', bestPeople.t.value);
      }

      // 3. Total bill
      const remaining = tokens
        .map((t, idx) => ({ t, idx }))
        .filter(({ idx }) => !usedTokenIndices.has(idx));
      const billMatch = remaining.find(({ t }) => t.type === 'currency_or_amount') || remaining[0];
      if (billMatch) {
        consumeToken(billMatch.idx, 'totalBill', billMatch.t.value);
      }
      break;
    }

    case 'daily-fuel-cost': {
      // Distance, mileage, fuelPrice
      const remaining = tokens.map((t, idx) => ({ t, idx }));
      
      // Look for fuel price (often near "price", "petrol", "diesel", "per liter", "rs")
      for (const item of remaining) {
        const surrounding = queryLower.substring(Math.max(0, item.t.startIndex - 15), Math.min(queryLower.length, item.t.endIndex + 15));
        if (/price|rate|liter|litre|petrol|diesel/.test(surrounding) && !inputs['fuelPrice']) {
          consumeToken(item.idx, 'fuelPrice', item.t.value);
        } else if (/mileage|average|kmpl/.test(surrounding) && !inputs['mileage']) {
          consumeToken(item.idx, 'mileage', item.t.value);
        } else if (/km|distance|travel|trip/.test(surrounding) && !inputs['distance']) {
          consumeToken(item.idx, 'distance', item.t.value);
        }
      }

      // Fallback in sequential order for unassigned
      const unassigned = tokens
        .map((t, idx) => ({ t, idx }))
        .filter(({ idx }) => !usedTokenIndices.has(idx));
      if (!inputs['distance'] && unassigned[0]) consumeToken(unassigned[0].idx, 'distance', unassigned[0].t.value);
      if (!inputs['mileage'] && unassigned[1]) consumeToken(unassigned[1].idx, 'mileage', unassigned[1].t.value);
      if (!inputs['fuelPrice'] && unassigned[2]) consumeToken(unassigned[2].idx, 'fuelPrice', unassigned[2].t.value);
      break;
    }

    case 'health-bmi': {
      // weight (kg) and height (cm)
      for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        const surrounding = queryLower.substring(Math.max(0, token.startIndex - 10), Math.min(queryLower.length, token.endIndex + 10));
        if (/kg|weight|kilos|वजन/.test(surrounding) && !inputs['weight']) {
          consumeToken(i, 'weight', token.value);
        } else if (/cm|height|कद|लंबाई/.test(surrounding) && !inputs['height']) {
          consumeToken(i, 'height', token.value);
        }
      }

      // Fallback heuristics: weight is usually 30-150, height is usually 130-220 cm or 1.3-2.2 m
      const unassigned = tokens
        .map((t, idx) => ({ t, idx }))
        .filter(({ idx }) => !usedTokenIndices.has(idx));
      for (const item of unassigned) {
        if (!inputs['height'] && item.t.value > 120 && item.t.value < 250) {
          consumeToken(item.idx, 'height', item.t.value);
        } else if (!inputs['height'] && item.t.value >= 1.2 && item.t.value <= 2.5) {
          // Converted from meters to cm
          consumeToken(item.idx, 'height', Math.round(item.t.value * 100));
        } else if (!inputs['weight'] && item.t.value >= 25 && item.t.value <= 250) {
          consumeToken(item.idx, 'weight', item.t.value);
        }
      }
      break;
    }

    case 'daily-tip-calculator': {
      const tipIdx = tokens.findIndex((t, i) => !usedTokenIndices.has(i) && t.type === 'percentage');
      if (tipIdx !== -1) {
        consumeToken(tipIdx, 'tipPercent', tokens[tipIdx].value);
      }
      const peopleIdx = tokens.findIndex((t, i) => !usedTokenIndices.has(i) && t.value >= 1 && t.value <= 100 && Number.isInteger(t.value));
      if (peopleIdx !== -1 && tokens.length > 2) {
        consumeToken(peopleIdx, 'people', tokens[peopleIdx].value);
      } else {
        inputs['people'] = 1;
      }
      const remaining = tokens
        .map((t, idx) => ({ t, idx }))
        .filter(({ idx }) => !usedTokenIndices.has(idx));
      if (remaining[0]) {
        consumeToken(remaining[0].idx, 'totalBill', remaining[0].t.value);
      }
      break;
    }

    case 'daily-mileage': {
      const remaining = tokens.map((t, idx) => ({ t, idx }));
      if (remaining[0]) consumeToken(remaining[0].idx, 'distance', remaining[0].t.value);
      if (remaining[1]) consumeToken(remaining[1].idx, 'fuelConsumed', remaining[1].t.value);
      break;
    }

    case 'daily-trip-cost': {
      const remaining = tokens.map((t, idx) => ({ t, idx }));
      if (remaining[0]) consumeToken(remaining[0].idx, 'distance', remaining[0].t.value);
      if (remaining[1]) consumeToken(remaining[1].idx, 'mileage', remaining[1].t.value);
      if (remaining[2]) consumeToken(remaining[2].idx, 'fuelPrice', remaining[2].t.value);
      if (remaining[3]) consumeToken(remaining[3].idx, 'travelers', remaining[3].t.value);
      if (!inputs['travelers']) inputs['travelers'] = 1;
      break;
    }

    case 'health-bmr':
    case 'health-calorie': {
      for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        const surrounding = queryLower.substring(Math.max(0, token.startIndex - 10), Math.min(queryLower.length, token.endIndex + 10));
        if (/kg|weight|kilos|वजन/.test(surrounding) && !inputs['weight']) {
          consumeToken(i, 'weight', token.value);
        } else if (/cm|height|कद|लंबाई/.test(surrounding) && !inputs['height']) {
          consumeToken(i, 'height', token.value);
        } else if (/year|age|yr|उम्र|साल/.test(surrounding) && !inputs['age']) {
          consumeToken(i, 'age', token.value);
        }
      }
      inputs['gender'] = queryLower.includes('female') || queryLower.includes('woman') || queryLower.includes('महिला') ? 'female' : 'male';
      if (definition.id === 'health-calorie') {
        inputs['activity'] = 'moderate';
      }
      break;
    }

    case 'health-ideal-weight': {
      for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        const surrounding = queryLower.substring(Math.max(0, token.startIndex - 10), Math.min(queryLower.length, token.endIndex + 10));
        if (/cm|height|कद|लंबाई/.test(surrounding) && !inputs['height']) {
          consumeToken(i, 'height', token.value);
        }
      }
      inputs['gender'] = queryLower.includes('female') || queryLower.includes('woman') || queryLower.includes('महिला') ? 'female' : 'male';
      break;
    }

    case 'datetime-age': {
      const yearMatch = tokens.find(t => t.value >= 1920 && t.value <= new Date().getFullYear());
      if (yearMatch) {
        inputs['dob'] = `${yearMatch.value}-01-01`;
      }
      inputs['asOf'] = new Date().toISOString().split('T')[0];
      break;
    }

    case 'datetime-add-days':
    case 'datetime-sub-days': {
      const remaining = tokens.map((t, idx) => ({ t, idx }));
      if (remaining[0]) {
        consumeToken(remaining[0].idx, 'days', remaining[0].t.value);
      }
      inputs['startDate'] = new Date().toISOString().split('T')[0];
      break;
    }

    case 'datetime-working-days':
    case 'datetime-diff': {
      const now = new Date();
      const nextMonth = new Date();
      nextMonth.setDate(now.getDate() + 30);
      inputs['startDate'] = now.toISOString().split('T')[0];
      inputs['endDate'] = nextMonth.toISOString().split('T')[0];
      break;
    }

    case 'datetime-countdown': {
      const future = new Date();
      future.setDate(future.getDate() + 30);
      inputs['targetDate'] = future.toISOString().split('T')[0];
      break;
    }

    case 'converter-length':
    case 'converter-weight':
    case 'converter-area':
    case 'converter-volume':
    case 'converter-temperature':
    case 'converter-speed':
    case 'converter-time':
    case 'converter-data':
    case 'converter-pressure':
    case 'converter-energy': {
      const remaining = tokens.map((t, idx) => ({ t, idx }));
      if (remaining[0]) {
        consumeToken(remaining[0].idx, 'value', remaining[0].t.value);
      }
      break;
    }

    default: {
      // Generic sequential assignment for simple numeric fields
      const remainingTokens = tokens.map(t => t.value);
      let tokenIdx = 0;
      for (const field of definition.fields) {
        if (field.type === 'number' || field.type === 'currency' || field.type === 'percentage') {
          if (tokenIdx < remainingTokens.length) {
            inputs[field.id] = remainingTokens[tokenIdx++];
          }
        } else if (field.defaultValue !== undefined) {
          inputs[field.id] = field.defaultValue;
        }
      }
      break;
    }
  }

  // Check required fields
  const missingFields: string[] = [];
  for (const field of definition.fields) {
    if (field.required && (inputs[field.id] === undefined || inputs[field.id] === null || inputs[field.id] === '')) {
      if (field.defaultValue !== undefined) {
        inputs[field.id] = field.defaultValue;
      } else {
        missingFields.push(field.id);
      }
    }
  }

  return { inputs, missingFields };
};
