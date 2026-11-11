// Word to digit mapping for common English and Hindi/Gujarati transliterated numbers
export const normalizeIndicNumerals = (text: string): string => {
  const indicDigits: Record<string, string> = {
    // Devanagari
    '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
    '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
    // Gujarati
    '૦': '0', '૧': '1', '૨': '2', '૩': '3', '૪': '4',
    '૫': '5', '૬': '6', '૭': '7', '૮': '8', '૯': '9',
  };

  return text.replace(/[०-९૦-૯]/g, (ch) => indicDigits[ch] || ch);
};

export interface ParsedNumberToken {
  originalText: string;
  value: number;
  type: 'currency_or_amount' | 'percentage' | 'duration_years' | 'duration_months' | 'general_number';
  unit?: string;
  startIndex: number;
  endIndex: number;
}

export const parseScaleSuffix = (num: number, suffix: string): number => {
  const s = suffix.toLowerCase().trim();
  if (['cr', 'crore', 'crores', 'करोड़', 'કરોડ'].includes(s)) {
    return num * 10000000;
  }
  if (['l', 'lac', 'lacs', 'lakh', 'lakhs', 'लाख', 'લાખ'].includes(s)) {
    return num * 100000;
  }
  if (['k', 'thousand', 'hazar', 'hazaar', 'हजार', 'હજાર'].includes(s)) {
    return num * 1000;
  }
  if (['m', 'million', 'millions'].includes(s)) {
    return num * 1000000;
  }
  if (['b', 'billion', 'billions'].includes(s)) {
    return num * 1000000000;
  }
  return num;
};

export const extractNumericEntities = (rawText: string): ParsedNumberToken[] => {
  const text = normalizeIndicNumerals(rawText);
  const tokens: ParsedNumberToken[] = [];

  // Helper to test if a slice is already claimed
  const isRangeClaimed = (start: number, end: number) => {
    return tokens.some(t => 
      (start >= t.startIndex && start < t.endIndex) ||
      (end > t.startIndex && end <= t.endIndex) ||
      (t.startIndex >= start && t.endIndex <= end)
    );
  };

  // 1. Percentage patterns: "8.5%", "8.5 %", "8.5 percent", "8.5 प्रतिशत", "8.5 ટકા"
  const percentRegex = /(\d+(?:\.\d+)?)\s*(%|percent\b|percentage\b|प्रतिशत|ટકા|taka\b)/gi;
  let match: RegExpExecArray | null;
  while ((match = percentRegex.exec(text)) !== null) {
    const val = parseFloat(match[1]);
    const start = match.index;
    const end = start + match[0].length;
    if (!isNaN(val) && !isRangeClaimed(start, end)) {
      tokens.push({
        originalText: match[0],
        value: val,
        type: 'percentage',
        unit: '%',
        startIndex: start,
        endIndex: end,
      });
    }
  }

  // 2. Duration patterns - Years: "20 years", "20 yrs", "20 yr", "20 saal", "20 वर्ष", "20 વર્ષ"
  const yearsRegex = /(\d+(?:\.\d+)?)\s*(years\b|year\b|yrs\b|yr\b|saal\b|sal\b|varsh\b|वर्ष|વર્ષ)/gi;
  while ((match = yearsRegex.exec(text)) !== null) {
    const val = parseFloat(match[1]);
    const start = match.index;
    const end = start + match[0].length;
    if (!isNaN(val) && !isRangeClaimed(start, end)) {
      tokens.push({
        originalText: match[0],
        value: val,
        type: 'duration_years',
        unit: 'years',
        startIndex: start,
        endIndex: end,
      });
    }
  }

  // 3. Duration patterns - Months: "240 months", "240 mahine", "240 महीने", "240 મહિના"
  const monthsRegex = /(\d+(?:\.\d+)?)\s*(months\b|month\b|mahine\b|mahina\b|महीने|મહિના)/gi;
  while ((match = monthsRegex.exec(text)) !== null) {
    const val = parseFloat(match[1]);
    const start = match.index;
    const end = start + match[0].length;
    if (!isNaN(val) && !isRangeClaimed(start, end)) {
      tokens.push({
        originalText: match[0],
        value: val,
        type: 'duration_months',
        unit: 'months',
        startIndex: start,
        endIndex: end,
      });
    }
  }

  // 4. Scaled amounts: e.g. "50 lakh", "50L", "1.5 crore", "1.5cr", "10k", "2M", "५० लाख"
  const scaleKeywords = 'cr|crore|crores|करोड़|કરોડ|l|lac|lacs|lakh|lakhs|लाख|લાખ|k|thousand|hazar|हजार|હજાર|m|million|b|billion';
  const scaledAmountRegex = new RegExp(`(?:[₹$€£]|rs\\.?|inr)?\\s*(\\d+(?:,\\d+)*(?:\\.\\d+)?)\\s*(${scaleKeywords})(?=[\\s.,!?;:]|$)`, 'gi');
  while ((match = scaledAmountRegex.exec(text)) !== null) {
    const cleanNumStr = match[1].replace(/,/g, '');
    const baseVal = parseFloat(cleanNumStr);
    const suffix = match[2];
    const start = match.index;
    const end = start + match[0].length;
    if (!isNaN(baseVal) && !isRangeClaimed(start, end)) {
      const scaledVal = parseScaleSuffix(baseVal, suffix);
      tokens.push({
        originalText: match[0],
        value: scaledVal,
        type: 'currency_or_amount',
        unit: suffix,
        startIndex: start,
        endIndex: end,
      });
    }
  }

  // 5. Explicit currency prefixed numbers: "₹50000", "Rs. 25000", "$1000", "INR 75000"
  const currencyPrefixedRegex = /(?:[₹$€£]|rs\.?|inr)\s*(\d+(?:,\d+)*(?:\.\d+)?)/gi;
  while ((match = currencyPrefixedRegex.exec(text)) !== null) {
    const cleanNumStr = match[1].replace(/,/g, '');
    const baseVal = parseFloat(cleanNumStr);
    const start = match.index;
    const end = start + match[0].length;
    if (!isNaN(baseVal) && !isRangeClaimed(start, end)) {
      tokens.push({
        originalText: match[0],
        value: baseVal,
        type: 'currency_or_amount',
        startIndex: start,
        endIndex: end,
      });
    }
  }

  // 6. Generic numbers (fallback for standalone numbers)
  const genericNumberRegex = /\b(\d+(?:,\d+)*(?:\.\d+)?)\b/g;
  while ((match = genericNumberRegex.exec(text)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    if (!isRangeClaimed(start, end)) {
      const cleanNumStr = match[1].replace(/,/g, '');
      const val = parseFloat(cleanNumStr);
      if (!isNaN(val)) {
        tokens.push({
          originalText: match[0],
          value: val,
          type: 'general_number',
          startIndex: start,
          endIndex: end,
        });
      }
    }
  }

  // Sort tokens by their position in original text
  tokens.sort((a, b) => a.startIndex - b.startIndex);
  return tokens;
};
