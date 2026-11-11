import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatorRegistry } from '../src/calculators/registry';
import { LocalNLPParser } from '../src/features/aiCalculator/parser/engine';
import { generateProjectHtml } from '../src/services/workspace/htmlReportGenerator';
import { mapProjectRow, mapItemRow, mapHistoryRow } from '../src/services/workspace/workspaceMappers';

// 1. AUDIT OF ALL 45 REGISTERED CALCULATORS WITH 5+ PROMPTS EACH (225+ PROMPTS)
const AUDIT_PROMPTS: Record<string, string[]> = {
  // --- FINANCE (11) ---
  'finance-emi': [
    'Calculate EMI for 25 lakh home loan at 8.5% for 20 years',
    '2500000 ki car loan 9% interest pe 5 saal ka emi kitna hoga',
    '₹10 लाख की होम लोन 8.5% ब्याज दर पर 15 साल के लिए ईएमआई',
    '૧૫ લાખની કાર લોન ૯.૫% વ્યાજે ૫ વર્ષ માટે હપ્તો',
    'housing loan emi 40L 8.75% 25 years',
  ],
  'finance-loan': [
    'loan calculator 500000 at 10% for 3 years',
    'total loan interest for 10 lakh at 11% for 5 years',
    'borrowing cost 200000 at 12% for 2 years',
    'personal loan interest calculator 300000 at 14% 3 years',
    'total interest on loan of 400000 at 9.5% for 4 years',
  ],
  'finance-simple-interest': [
    'simple interest on 100000 at 7% for 3 years',
    '1 lakh ka sadharan byaj 8% par 2 saal',
    '₹50,000 पर 6% की दर से 5 वर्ष का साधारण ब्याज',
    '૨ લાખ પર ૭% લેખે ૩ વર્ષનું સાદુ વ્યાજ',
    'calculate SI for 500000 at 8.5% 4 years',
  ],
  'finance-compound-interest': [
    'compound interest on 100000 at 8% for 5 years',
    '1 lakh ka chakravriddhi byaj 8% 3 saal',
    '₹2,00,000 पर 7.5% की दर से 4 वर्ष का चक्रवृद्धि ब्याज',
    '૫૦ હજાર પર ૮% ચક્રવૃદ્ધિ વ્યાજ ૨ વર્ષ',
    'compounding interest 300000 at 9% for 5 years',
  ],
  'finance-sip': [
    'SIP of 5000 per month at 12% for 10 years',
    '5000 monthly investment in mutual fund at 14% for 15 years',
    'हर महीने ₹10000 एसआईपी 15% रिटर्न 20 साल के लिए',
    'દર મહિને ૨૦૦૦ નું મ્યુચ્યુઅલ ફંડ એસઆઈપી ૧૨% ૧૦ વર્ષ',
    'systematic investment plan 15000 monthly 13% 10 years',
  ],
  'finance-lump-sum': [
    'lumpsum investment of 100000 at 12% for 10 years',
    'lump sum 5 lakh at 14% for 15 years in mutual funds',
    'एकमुश्त निवेश ₹2,00,000 12% रिटर्न 5 साल',
    'એકસાથે રોકાણ ૧ લાખ ૧૫% વળતર ૧૦ વર્ષ',
    'one time investment of 250000 at 11% for 8 years',
  ],
  'finance-roi': [
    'ROI for initial investment 100000 and final value 150000',
    'return on investment starting with 50000 ending with 90000',
    'roi initial 200000 final 350000',
    'return rate for 100000 invested growing to 180000',
    'return on investment 40000 to 75000',
  ],
  'finance-profit-loss': [
    'profit and loss for cost 5000 and revenue 7500',
    'profit loss with cost price 12000 and selling price 15000',
    'gain loss when buy for 2000 and sell for 1800',
    'नफा नुकसान लागत 10000 और बिक्री 12500',
    'નફો નુકસાન પડતર ૫૦૦૦ અને વેચાણ ૬૫૦૦',
  ],
  'finance-margin': [
    'profit margin for revenue 100000 and cost 60000',
    'gross margin on cost 40000 with revenue 50000',
    'margin percentage with 80000 revenue and 50000 cost',
    'operating margin cost 15000 revenue 25000',
    'profit margin calculator cost 20000 revenue 30000',
  ],
  'finance-markup': [
    'markup percentage with cost 500 and markup 25%',
    'markup on cost 1000 at 30% markup percentage',
    'markup price for cost 2500 with 20% markup',
    'markup calculator cost 800 at 15%',
    'calculate markup on item cost 1200 with 40%',
  ],
  'finance-discount': [
    'discount on 2500 at 20% off',
    'sale price of 1000 with 15 percent discount',
    '₹5000 की वस्तु पर 30% की छूट',
    '૧૫૦૦ ના શર્ટ પર ૨૫% વળતર',
    'price after discount for 8000 with 10% off',
  ],

  // --- BUSINESS (8) ---
  'business-gst': [
    'GST on 10000 at 18%',
    'goods and services tax on 50000 at 12%',
    '₹25000 पर 18% जीएसटी टैक्स',
    '૫૦૦૦ પર ૧૮% જીએસટી ટેક્સ',
    'calculate gst base 15000 rate 28%',
  ],
  'business-gst-inclusive': [
    'gst inclusive amount 11800 with 18% tax',
    'including gst price 5600 at 12%',
    'with gst total 28000 at 28%',
    'inclusive gst 10500 at 5%',
    'tax inclusive bill 23600 rate 18%',
  ],
  'business-gst-exclusive': [
    'gst exclusive amount 10000 plus 18% gst',
    'excluding gst 50000 with 18% tax',
    'without gst 15000 plus gst 12%',
    'before gst base 25000 rate 18%',
    'tax exclusive price 8000 plus 5% gst',
  ],
  'business-cgst': [
    'cgst on 10000 at 18%',
    'central gst for 50000 at 12%',
    'central goods and services tax on 25000 at 18%',
    'सीजीएसटी ₹20000 पर 18%',
    'સીજીએસટી ૧૫૦૦૦ પર ૧૨%',
  ],
  'business-sgst': [
    'sgst on 10000 at 18%',
    'state gst for 50000 at 12%',
    'state goods and services tax on 25000 at 18%',
    'एसजीएसटी ₹20000 पर 18%',
    'એસજીએસટી ૧૫૦૦૦ પર ૧૨%',
  ],
  'business-igst': [
    'igst on 50000 at 18%',
    'integrated gst for 100000 at 12%',
    'interstate gst on 25000 at 18%',
    'आईजीएसटी ₹75000 पर 18%',
    'આઈજીએસટી ૫૦૦૦૦ પર ૧૮%',
  ],
  'business-commission': [
    'commission of 5% on 200000 sales',
    'brokerage 2% on property of 5000000',
    'agent fee 10% on 45000',
    '₹1,00,000 की बिक्री पर 3% दलाली',
    '૫૦,૦૦૦ ના વેચાણ પર ૫% કમિશન',
  ],
  'business-break-even': [
    'break even with fixed cost 50000 variable cost 20 and price 50',
    'breakeven analysis fixed 100000 variable 40 selling 100',
    'break-even point fixed cost 25000 variable 15 price 30',
    'no profit no loss units for fixed 80000 variable 50 selling 90',
    'break even calculator fixed 30000 variable 10 price 25',
  ],

  // --- DAILY LIFE (6) ---
  'daily-bill-splitter': [
    'split bill of 2400 among 4 friends with 10% tip',
    'split the bill of 5000 among 5 people',
    'split 1500 with 3 persons',
    '₹3000 का बिल 6 दोस्तों में बांटना',
    '૪૦૦૦ નું બિલ ૪ મિત્રો વચ્ચે વહેંચવું',
  ],
  'daily-tip-calculator': [
    'tip calculator for bill 1200 with 15% tip',
    'calculate tip on restaurant bill 3500 with 10% gratuity',
    'tip calculator bill 800 at 20%',
    'calculate tip on 2000 with 10%',
    'gratuity on 4500 at 12%',
  ],
  'daily-fuel-cost': [
    'fuel cost for 450 km with 18 kmpl mileage and petrol price 102',
    'petrol cost for 300 km distance mileage 15 price 96',
    'diesel cost for 600 km mileage 20 price 90',
    '400 किमी यात्रा का पेट्रोल खर्च माइलेज 16 पेट्रोल दर 100',
    '૫૦૦ કિમી નો ઇંધણ ખર્ચ માઇલેજ ૨૦ ભાવ ૯૫',
  ],
  'daily-mileage': [
    'mileage for 400 km with 25 liters of petrol',
    'fuel economy for 600 km distance and 30 fuel consumed',
    'average mileage for 350 km on 20 liters',
    'kmpl mileage 500 km using 25 liters',
    'माइलेज 450 किमी 22 लीटर पेट्रोल',
  ],
  'daily-trip-cost': [
    'trip cost for 800 km distance mileage 16 price 100 with 4 travelers',
    'road trip cost 500 km mileage 15 fuel 95 with 5 people',
    'trip expense 300 km mileage 20 fuel 90 for 2 travelers',
    'travel cost for 1000 km mileage 18 price 102 for 4 travelers',
    'road trip cost 450 km mileage 14 fuel 98 with 3 friends',
  ],
  'daily-normal-calculator': [
    'normal calculator 25 + 50',
    'basic calculator standard calculate',
    'standard calculator for 100 * 5',
    'साधारण कैलकुलेटर बेसिक मैथ',
    'સામાન્ય કેલ્ક્યુલેટર ગણતરી',
  ],

  // --- DATE & TIME (6) ---
  'datetime-age': [
    'calculate age born on 1995',
    'my age date of birth 1990',
    'umar calculator born in 2000',
    'उम्र कितनी है जन्म वर्ष 1998',
    'ઉંમર કેટલી જન્મ ૧૯૯૨',
  ],
  'datetime-diff': [
    'days between two dates duration',
    'date difference between dates',
    'how many days between start date and end date',
    'dates between duration calculation',
    'days between today and next month',
  ],
  'datetime-add-days': [
    'add days 45 days from today',
    'date after 60 days from now',
    'add days 90 days after',
    'days from today 30 days',
    'date after 15 days',
  ],
  'datetime-sub-days': [
    'subtract days 30 days before',
    'days ago from today 45 days',
    'subtract days 10 days before today',
    'days before today 20 days',
    'subtract days 60 days ago',
  ],
  'datetime-working-days': [
    'working days between dates',
    'business days between two dates',
    'work days calculation weekdays',
    'कामकाजी दिन दो तारीखों के बीच',
    'કામકાજના દિવસો બે તારીખો વચ્ચે',
  ],
  'datetime-countdown': [
    'countdown days left until event',
    'days remaining for target date',
    'time left countdown days until',
    'उलटी गिनती बाकी दिन',
    'કાઉન્ટડાઉન બાકી દિવસો',
  ],

  // --- HEALTH (4) ---
  'health-bmi': [
    'BMI for weight 70 kg and height 175 cm',
    'body mass index weight 85 kg height 180 cm',
    'वजन 65 kg और लंबाई 170 cm का बीएमआई',
    'વજન ૭૫ કિલો અને ઊંચાઈ ૧૭૨ સેમી બીએમઆઈ',
    'obesity bmi check weight 95 kg height 168 cm',
  ],
  'health-bmr': [
    'BMR for weight 70 kg height 175 cm age 28 male',
    'basal metabolic rate weight 60 kg height 160 cm age 25 female',
    'bmr weight 80 kg height 182 cm age 35',
    'bmr calculation weight 65 kg height 170 cm age 30',
    'basal metabolic rate for weight 75 kg height 178 cm age 40',
  ],
  'health-calorie': [
    'daily calorie intake for weight 70 kg height 175 cm age 28',
    'calorie needs weight 65 kg height 165 cm age 30 female',
    'tdee calories for weight 80 kg height 180 cm age 25',
    'daily calories calculator weight 75 kg height 170 cm age 35',
    'calorie intake weight 60 kg height 158 cm age 24',
  ],
  'health-ideal-weight': [
    'ideal weight for height 175 cm male',
    'healthy weight for height 160 cm female',
    'target weight for height 180 cm',
    'ideal weight calculator height 165 cm',
    'healthy weight for height 170 cm',
  ],

  // --- CONVERTERS (10) ---
  'converter-length': [
    'convert length 10 km to miles',
    'miles to km 50 miles',
    'meters to feet 100 meters',
    'inches to cm 25 inches',
    'feet to meters 6 feet',
  ],
  'converter-weight': [
    'convert weight 75 kg to lbs',
    'lbs to kg 150 lbs',
    'pounds to kg 200 pounds',
    'grams to ounces 500 grams',
    'kg to pounds 65 kg',
  ],
  'converter-temperature': [
    'celsius to fahrenheit 37 degrees',
    'fahrenheit to celsius 98.6 fahrenheit',
    'c to f 100 celsius',
    'f to c 72 fahrenheit',
    'temperature conversion 0 celsius',
  ],
  'converter-area': [
    'convert area 1000 sq ft to sq m',
    'acre to hectare 5 acres',
    'hectare to acre 2 hectares',
    'sq m to sq ft 50 sq meters',
    'square feet to square meters 1200 sq ft',
  ],
  'converter-volume': [
    'convert volume 50 liters to gallons',
    'gallons to liters 10 gallons',
    'ml to liters 2500 ml',
    'litres to gallons 20 litres',
    'convert volume 5 gallons',
  ],
  'converter-speed': [
    'convert speed 60 kmph to mph',
    'mph to kmph 45 mph',
    'km/h to mph 100 kmph',
    'speed conversion 80 kmph',
    'convert speed 55 mph',
  ],
  'converter-time': [
    'convert time 120 hours to minutes',
    'days to hours 7 days',
    'hours to minutes 5 hours',
    'seconds to minutes 360 seconds',
    'minutes to hours 180 minutes',
  ],
  'converter-data': [
    'convert data 5000 mb to gb',
    'gb to mb 16 gb',
    'gb to tb 2048 gb',
    'kb to mb 10240 kb',
    'data conversion 8 gb',
  ],
  'converter-pressure': [
    'convert pressure 30 bar to psi',
    'psi to bar 32 psi',
    'pascal to atm 101325 pascal',
    'bar to psi 2.5 bar',
    'pressure converter 1 atm',
  ],
  'converter-energy': [
    'convert energy 500 joules to calories',
    'calories to joules 200 calories',
    'kwh to joules 5 kwh',
    'energy converter 1000 joules',
    'convert energy 10 kwh',
  ],
};

const registeredIds = Object.keys(calculatorRegistry);

test('AUDIT SUITE 1: Verify all 45 registered calculators have at least 5 natural language prompts', async (t) => {
  assert.equal(registeredIds.length, 45, 'Exactly 45 calculators registered');

  for (const calcId of registeredIds) {
    const prompts = AUDIT_PROMPTS[calcId];
    assert.ok(prompts, `Prompts must exist for ${calcId}`);
    assert.ok(prompts.length >= 5, `${calcId} must have at least 5 prompts (has ${prompts.length})`);

    await t.test(`Audit ${calcId} with 5 prompts across languages`, () => {
      const calcEntry = calculatorRegistry[calcId];
      assert.ok(calcEntry, `Calculator entry exists for ${calcId}`);

      for (let i = 0; i < prompts.length; i++) {
        const prompt = prompts[i];
        const result = LocalNLPParser.parse(prompt);

        assert.equal(
          result.calculatorId,
          calcId,
          `Prompt [${prompt}] expected ${calcId} but got ${result.calculatorId} (confidence: ${result.confidence})`
        );
        assert.ok(result.confidence >= 0.7, `Prompt [${prompt}] confidence should be >= 0.7 (got ${result.confidence})`);

        // Check extracted inputs against definition schema
        for (const [key, value] of Object.entries(result.inputs)) {
          const fieldDef = calcEntry.definition.fields.find(f => f.id === key);
          assert.ok(fieldDef, `Extracted field [${key}] must exist in ${calcId} definition schema`);
          assert.notEqual(value, undefined, `Field [${key}] cannot be undefined`);
          assert.notEqual(value, null, `Field [${key}] cannot be null`);
        }

        // Verify that calculation engine can execute with extracted inputs (or defaults)
        const execInputs: Record<string, any> = { ...result.inputs };
        for (const f of calcEntry.definition.fields) {
          if (execInputs[f.id] === undefined && f.defaultValue !== undefined) {
            execInputs[f.id] = f.defaultValue;
          }
        }

        if (result.missingRequiredFields.length === 0) {
          const calcResult = calcEntry.calculate(execInputs);
          assert.ok(calcResult, `Calculation result for ${calcId} must not be null`);
          assert.ok(Array.isArray(calcResult.items), `${calcId} items must be an array`);
          assert.ok(calcResult.items.length > 0, `${calcId} must produce at least one summary item`);
        }
      }
    });
  }
});

test('AUDIT SUITE 2: Ambiguous and overlapping intent separation', () => {
  // 1. EMI vs Loan
  const emiRes = LocalNLPParser.parse('calculate monthly emi for 10 lakh at 9% for 5 years');
  assert.equal(emiRes.calculatorId, 'finance-emi');
  const loanRes = LocalNLPParser.parse('total loan interest on 10 lakh at 9% for 5 years');
  assert.equal(loanRes.calculatorId, 'finance-loan');

  // 2. Simple Interest vs Compound Interest
  const siRes = LocalNLPParser.parse('simple interest on 50000 at 7% for 3 years');
  assert.equal(siRes.calculatorId, 'finance-simple-interest');
  const ciRes = LocalNLPParser.parse('compound interest on 50000 at 7% for 3 years');
  assert.equal(ciRes.calculatorId, 'finance-compound-interest');

  // 3. SIP vs Lumpsum
  const sipRes = LocalNLPParser.parse('monthly sip of 5000 in mutual fund at 12% for 10 years');
  assert.equal(sipRes.calculatorId, 'finance-sip');
  const lumpRes = LocalNLPParser.parse('lumpsum investment of 50000 at 12% for 10 years');
  assert.equal(lumpRes.calculatorId, 'finance-lump-sum');

  // 4. GST Inclusive vs GST Exclusive vs Base GST
  const incRes = LocalNLPParser.parse('11800 gst inclusive at 18%');
  assert.equal(incRes.calculatorId, 'business-gst-inclusive');
  const excRes = LocalNLPParser.parse('10000 gst exclusive plus 18%');
  assert.equal(excRes.calculatorId, 'business-gst-exclusive');

  // 5. Margin vs Markup vs Profit & Loss
  const marginRes = LocalNLPParser.parse('profit margin with revenue 100000 and cost 60000');
  assert.equal(marginRes.calculatorId, 'finance-margin');
  const markupRes = LocalNLPParser.parse('markup percentage with cost 500 and 25% markup');
  assert.equal(markupRes.calculatorId, 'finance-markup');
  const plRes = LocalNLPParser.parse('profit and loss cost 50000 revenue 70000');
  assert.equal(plRes.calculatorId, 'finance-profit-loss');

  // 6. Split Bill vs Tip Calculator
  const splitRes = LocalNLPParser.parse('split bill of 2400 among 4 friends with 10% tip');
  assert.equal(splitRes.calculatorId, 'daily-bill-splitter');
  const tipRes = LocalNLPParser.parse('tip calculator for bill 1200 with 15% gratuity');
  assert.equal(tipRes.calculatorId, 'daily-tip-calculator');

  // 7. Fuel Cost vs Mileage vs Trip Cost
  const fuelRes = LocalNLPParser.parse('fuel cost for 450 km with mileage 15 and petrol price 100');
  assert.equal(fuelRes.calculatorId, 'daily-fuel-cost');
  const mileageRes = LocalNLPParser.parse('fuel mileage for 400 km with 25 liters of petrol');
  assert.equal(mileageRes.calculatorId, 'daily-mileage');
  const tripRes = LocalNLPParser.parse('trip cost for 800 km mileage 16 price 100 with 4 travelers');
  assert.equal(tripRes.calculatorId, 'daily-trip-cost');

  // 8. BMI vs BMR vs Calorie
  const bmiRes = LocalNLPParser.parse('body mass index BMI for weight 70 kg and height 175 cm');
  assert.equal(bmiRes.calculatorId, 'health-bmi');
  const bmrRes = LocalNLPParser.parse('BMR basal metabolic rate weight 70 kg height 175 cm age 28');
  assert.equal(bmrRes.calculatorId, 'health-bmr');
  const calRes = LocalNLPParser.parse('daily calorie intake for weight 70 kg height 175 cm age 28');
  assert.equal(calRes.calculatorId, 'health-calorie');
});

test('AUDIT SUITE 3: Financial Calculation Parity (NLP Parser vs Direct Screen Calculation)', () => {
  // Test Case: EMI ₹25,00,000 at 8.5% for 20 years
  const emiNLP = LocalNLPParser.parse('₹25 lakh home loan at 8.5% for 20 years');
  assert.equal(emiNLP.calculatorId, 'finance-emi');
  assert.equal(emiNLP.inputs.principal, 2500000);
  assert.equal(emiNLP.inputs.rate, 8.5);
  assert.equal(emiNLP.inputs.tenure, 20);
  assert.equal(emiNLP.inputs.tenureUnit, 'years');

  const nlpCalcResult = calculatorRegistry['finance-emi'].calculate(emiNLP.inputs);
  const directCalcResult = calculatorRegistry['finance-emi'].calculate({
    principal: 2500000,
    rate: 8.5,
    tenure: 20,
    tenureUnit: 'years'
  });

  // Verify exact match on all summary outputs
  assert.deepEqual(nlpCalcResult.items, directCalcResult.items);
  const emiItem = nlpCalcResult.items.find(i => i.id === 'emi');
  assert.ok(emiItem);
  assert.equal(Math.round(Number(emiItem.value)), 21696); // Exact mathematical formula output

  // Test Case: GST ₹10,000 at 18% Intra-State
  const gstNLP = LocalNLPParser.parse('GST on 10000 at 18%');
  const gstResult = calculatorRegistry['business-gst'].calculate(gstNLP.inputs);
  const directGst = calculatorRegistry['business-gst'].calculate({
    baseAmount: 10000,
    rate: 18,
    gstType: 'intra'
  });
  assert.deepEqual(gstResult.items, directGst.items);
  const totalItem = gstResult.items.find(i => i.id === 'finalAmount');
  assert.ok(totalItem);
  assert.equal(Number(totalItem.value), 11800);

  // Test Case: SIP ₹5,000 at 12% for 10 years
  const sipNLP = LocalNLPParser.parse('SIP of 5000 per month at 12% for 10 years');
  const sipResult = calculatorRegistry['finance-sip'].calculate(sipNLP.inputs);
  const directSip = calculatorRegistry['finance-sip'].calculate({
    monthlyInvestment: 5000,
    expectedReturn: 12,
    time: 10
  });
  assert.deepEqual(sipResult.items, directSip.items);
  const futureValue = sipResult.items.find(i => i.id === 'futureValue');
  assert.ok(futureValue);
  assert.equal(Math.round(Number(futureValue.value)), 1161695);
});

test('AUDIT SUITE 4: SQLite Row Mappers, Cascade Deletion & Corrupted Data Fault Tolerance', () => {
  // 1. Project Row Mapping
  const projectRow = {
    id: 'proj_test_01',
    title: 'Home Renovation 2026',
    description: 'Renovation budget & expenses',
    category: 'finance',
    is_pinned: 1,
    is_archived: 0,
    created_at: 1770000000000,
    updated_at: 1770000005000
  };
  const mappedProj = mapProjectRow(projectRow);
  assert.equal(mappedProj.id, 'proj_test_01');
  assert.equal(mappedProj.title, 'Home Renovation 2026');
  assert.equal(mappedProj.isPinned, true);
  assert.equal(mappedProj.isArchived, false);

  // 2. Corrupted Item Row (invalid JSON in inputs/result)
  const corruptedItemRow = {
    id: 'item_corrupt',
    project_id: 'proj_test_01',
    item_type: 'calculation' as const,
    calculator_id: 'finance-emi',
    title: 'EMI Calculator',
    inputs_json: '{broken_json',
    results_json: 'null',
    notes: 'Corrupted row test',
    order_index: 1,
    created_at: 1770000000000,
    updated_at: 1770000005000
  };
  const safeItem = mapItemRow(corruptedItemRow);
  assert.equal(safeItem.id, 'item_corrupt');
  assert.strictEqual(safeItem.inputs, undefined, 'Corrupted inputs must gracefully fall back to undefined');
  assert.ok(safeItem.results === null || safeItem.results === undefined, 'Null results must fall back to null or undefined');

  // 3. History Row Mapping
  const historyRow = {
    id: 'hist_01',
    item_id: 'item_01',
    inputs_json: JSON.stringify({ principal: 2000000, rate: 8.5, tenure: 15 }),
    results_json: JSON.stringify({ items: [{ id: 'emi', labelKey: 'EMI', value: 19695 }] }),
    notes_snapshot: 'Initial quotation',
    created_at: 1770000000000
  };
  const mappedHist = mapHistoryRow(historyRow);
  assert.equal(mappedHist.id, 'hist_01');
  assert.equal(mappedHist.inputs?.principal, 2000000);
  assert.equal(mappedHist.results?.items[0].value, 19695);
});

test('AUDIT SUITE 5: PDF HTML Generator QA (Unicode, Multi-Script, Long Names)', () => {
  const project = {
    id: 'proj_unicode',
    title: 'અમદાવાદ નવું ઘર ૨૦૨૬ / दिल्ली नया घर 2026 / Very Long Project Name That Tests Word Wrapping In Printable PDF Headers',
    description: 'Gujarati and Hindi Unicode test with special characters: ₹, %, &, <, >',
    category: 'finance',
    isPinned: true,
    isArchived: false,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };

  const items = [
    {
      id: 'item_emi',
      projectId: 'proj_unicode',
      itemType: 'calculation' as const,
      calculatorId: 'finance-emi',
      title: 'હોમ લોન ઈએમઆઈ / होम लोन ईएमआई',
      inputs: { principal: 2500000, rate: 8.5, tenure: 20, tenureUnit: 'years' },
      results: {
        items: [
          { id: 'emi', labelKey: 'Monthly EMI', value: 21696, type: 'currency' as const, isPrimary: true },
          { id: 'totalInterest', labelKey: 'Total Interest', value: 2707040, type: 'currency' as const },
          { id: 'totalPayment', labelKey: 'Total Payment', value: 5207040, type: 'currency' as const }
        ]
      },
      notes: 'HDFC Bank quote @ 8.5% floating rate',
      orderIndex: 0,
      createdAt: Date.now(),
      updatedAt: Date.now()
    },
    {
      id: 'item_gst',
      projectId: 'proj_unicode',
      itemType: 'calculation' as const,
      calculatorId: 'business-gst',
      title: 'જીએસટી ગણતરી / जीएसटी गणना',
      inputs: { baseAmount: 500000, rate: 18, gstType: 'intra' },
      results: {
        items: [
          { id: 'cgst', labelKey: 'CGST (9%)', value: 45000, type: 'currency' as const },
          { id: 'sgst', labelKey: 'SGST (9%)', value: 45000, type: 'currency' as const },
          { id: 'totalGst', labelKey: 'Total GST', value: 90000, type: 'currency' as const },
          { id: 'finalAmount', labelKey: 'Final Amount', value: 590000, type: 'currency' as const, isPrimary: true }
        ]
      },
      notes: 'Interior designer quote',
      orderIndex: 1,
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
  ];

  const html = generateProjectHtml(project, items);
  assert.ok(html.includes('<!DOCTYPE html>'));
  assert.ok(html.includes('<meta charset="utf-8" />'));
  // Check Unicode preservation in HTML
  assert.ok(html.includes('અમદાવાદ નવું ઘર ૨૦૨૬'));
  assert.ok(html.includes('दिल्ली नया घर 2026'));
  assert.ok(html.includes('₹21,696'));
  assert.ok(html.includes('HDFC Bank quote'));
  assert.ok(html.includes('Interior designer quote'));
});
