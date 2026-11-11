import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams, Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../theme/useAppTheme';
import { LocalNLPParser } from '../features/aiCalculator/parser/engine';
import { ParseResult } from '../features/aiCalculator/types';
import { getCalculator } from '../calculators/registry';
import { CalculationResult } from '../types/calculator';
import { ResultCard } from '../components/cards/ResultCard';
import { SaveToWorkspaceModal } from '../components/workspace/SaveToWorkspaceModal';
import { CategoryIcon, getCategoryColor } from '../components/common/CategoryIcon';
import {
  ArrowLeft,
  Sparkles,
  Search,
  X,
  CheckCircle,
  HelpCircle,
  ExternalLink,
  BookmarkPlus,
  ShieldCheck,
  ChevronRight,
  RotateCcw,
} from 'lucide-react-native';

const EXAMPLE_QUERIES = [
  'EMI for 50 Lakh at 8.5% for 20 years',
  'Split ₹ 4500 among 4 friends with 10% tip',
  'GST on 50000 at 18%',
  'SIP 10000 per month for 15 years at 12%',
  'Fuel cost for 450 km at 18 kmpl petrol 102',
  'Discount 25% off on 4999',
  'BMI weight 72 kg height 175 cm',
];

export default function AiSmartCalculatorScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ targetProjectId?: string }>();
  const targetProjectId = params.targetProjectId;
  const insets = useSafeAreaInsets();
  const { colors, typography, shadows, isDarkMode } = useAppTheme();
  const { t } = useTranslation();

  const [query, setQuery] = useState('');
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [editableInputs, setEditableInputs] = useState<Record<string, any>>({});
  const [calculationResult, setCalculationResult] = useState<CalculationResult | null>(null);
  const [isWorkspaceModalVisible, setIsWorkspaceModalVisible] = useState(false);

  // Analyze query using the local deterministic NLP engine
  const handleAnalyze = (textToAnalyze?: string) => {
    const text = textToAnalyze !== undefined ? textToAnalyze : query;
    if (!text.trim()) {
      setParseResult(null);
      setCalculationResult(null);
      return;
    }

    const result = LocalNLPParser.parse(text);
    setParseResult(result);
    setEditableInputs({ ...result.inputs });

    // If completely matched with zero missing required fields, calculate automatically
    if (result.matched && result.calculatorId && result.missingRequiredFields.length === 0) {
      const entry = getCalculator(result.calculatorId);
      if (entry) {
        try {
          const calc = entry.calculate(result.inputs);
          setCalculationResult(calc);
        } catch {
          setCalculationResult(null);
        }
      }
    } else {
      setCalculationResult(null);
    }
  };

  const handleConfirmAndCalculate = () => {
    if (!parseResult?.calculatorId) return;
    const entry = getCalculator(parseResult.calculatorId);
    if (!entry) return;

    try {
      const calc = entry.calculate(editableInputs);
      setCalculationResult(calc);
    } catch {
      setCalculationResult(null);
    }
  };

  const handleInputChange = (fieldId: string, val: string) => {
    const numVal = Number(val);
    const updated = {
      ...editableInputs,
      [fieldId]: isNaN(numVal) || val === '' ? val : numVal,
    };
    setEditableInputs(updated);
  };

  const handleSelectExample = (example: string) => {
    setQuery(example);
    handleAnalyze(example);
  };

  const handleReset = () => {
    setQuery('');
    setParseResult(null);
    setCalculationResult(null);
    setEditableInputs({});
  };

  const detectedCalculatorEntry = parseResult?.calculatorId
    ? getCalculator(parseResult.calculatorId)
    : null;

  return (
    <View style={[styles.container, { backgroundColor: isDarkMode ? '#0A1826' : colors.background }]}>
      <Stack.Screen
        options={{
          title: t('aiCalculator.title', 'AI Smart Calculator'),
          headerShown: false,
        }}
      />
      {/* Top Header */}
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + 8,
            backgroundColor: isDarkMode ? '#0A2031' : colors.surface,
            borderBottomColor: colors.borderSubtle,
          },
        ]}
      >
        <TouchableOpacity onPress={() => router.back()} hitSlop={12} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.titleContainer}>
          <View style={styles.titleRow}>
            <Sparkles size={18} color="#FF7A1A" />
            <Text style={[styles.headerTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
              {t('aiCalculator.title', 'AI Smart Calculator')}
            </Text>
          </View>
          <Text style={[styles.headerSubtitle, { color: colors.textSecondary, fontFamily: typography.fontFamily.regular }]}>
            {t('aiCalculator.subtitle', 'Local-first Natural Language Math')}
          </Text>
        </View>
        {query.length > 0 && (
          <TouchableOpacity onPress={handleReset} hitSlop={12} style={styles.resetBtn}>
            <RotateCcw size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        )}
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardContainer}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 24 }]}
        >
          {/* Natural Language Input Card */}
          <View
            style={[
              styles.inputCard,
              {
                backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
                borderColor: colors.borderSubtle,
              },
              shadows.sm,
            ]}
          >
            <View style={styles.inputRow}>
              <Search size={20} color={colors.textSecondary} style={styles.searchIcon} />
              <TextInput
                style={[
                  styles.textInput,
                  {
                    color: colors.text,
                    fontFamily: typography.fontFamily.regular,
                  },
                ]}
                placeholder={t('aiCalculator.placeholder', 'Type in plain English, Hindi or Gujarati...')}
                placeholderTextColor={colors.textDisabled}
                value={query}
                onChangeText={(val) => {
                  setQuery(val);
                  if (val.trim().length > 3) {
                    handleAnalyze(val);
                  } else if (!val.trim()) {
                    handleReset();
                  }
                }}
                onSubmitEditing={() => handleAnalyze()}
                returnKeyType="search"
                multiline={false}
              />
              {query.length > 0 && (
                <TouchableOpacity onPress={handleReset} hitSlop={8} style={styles.clearBtn}>
                  <X size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              )}
            </View>

            {/* Quick Example Chips */}
            <View style={styles.examplesContainer}>
              <Text style={[styles.examplesLabel, { color: colors.textSecondary, fontFamily: typography.fontFamily.medium }]}>
                {t('aiCalculator.tryAsking', 'Try asking:')}
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.examplesScroll}>
                {EXAMPLE_QUERIES.map((example, idx) => (
                  <TouchableOpacity
                    key={idx}
                    onPress={() => handleSelectExample(example)}
                    style={[
                      styles.exampleChip,
                      {
                        backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated,
                        borderColor: colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.exampleChipText,
                        {
                          color: colors.text,
                          fontFamily: typography.fontFamily.regular,
                        },
                      ]}
                    >
                      {example}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          </View>

          {/* 1. Unrecognized Query / Fallback Screen */}
          {parseResult && !parseResult.matched && (
            <View
              style={[
                styles.fallbackCard,
                {
                  backgroundColor: isDarkMode ? '#172738' : colors.surface,
                  borderColor: colors.borderSubtle,
                },
                shadows.sm,
              ]}
            >
              <View style={[styles.fallbackIconBox, { backgroundColor: '#F59E0B20' }]}>
                <HelpCircle size={28} color="#F59E0B" />
              </View>
              <Text style={[styles.fallbackTitle, { color: colors.text, fontFamily: typography.fontFamily.semiBold }]}>
                {t('aiCalculator.unrecognizedTitle', "Couldn't match query")}
              </Text>
              <Text style={[styles.fallbackDesc, { color: colors.textSecondary, fontFamily: typography.fontFamily.regular }]}>
                {t(
                  'aiCalculator.unrecognizedDesc',
                  'We couldn\'t reliably identify the formula or amounts. You can pick from supported calculators below:'
                )}
              </Text>

              {parseResult.suggestedCalculators && parseResult.suggestedCalculators.length > 0 && (
                <View style={styles.suggestedList}>
                  {parseResult.suggestedCalculators.map((calcId) => {
                    const entry = getCalculator(calcId);
                    if (!entry) return null;
                    return (
                      <TouchableOpacity
                        key={calcId}
                        style={[
                          styles.suggestedItem,
                          {
                            backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated,
                            borderColor: colors.borderSubtle,
                          },
                        ]}
                        onPress={() => router.push(`/calculator/${calcId}` as any)}
                      >
                        <CategoryIcon category={entry.definition.category} size={16} />
                        <Text
                          style={[
                            styles.suggestedText,
                            {
                              color: colors.text,
                              fontFamily: typography.fontFamily.medium,
                            },
                          ]}
                        >
                          {t(entry.definition.titleKey)}
                        </Text>
                        <ChevronRight size={16} color={colors.textSecondary} />
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {/* 2. Matched Intent Card (Confirmation & In-Place Input Adjustment) */}
          {parseResult && parseResult.matched && detectedCalculatorEntry && (
            <View
              style={[
                styles.intentCard,
                {
                  backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
                  borderColor: colors.borderSubtle,
                },
                shadows.sm,
              ]}
            >
              {/* Intent Header */}
              <View style={styles.intentHeaderRow}>
                <View style={styles.intentTitleRow}>
                  <CategoryIcon category={detectedCalculatorEntry.definition.category} size={22} />
                  <View style={styles.intentTitleTextWrap}>
                    <Text
                      style={[
                        styles.intentTitle,
                        { color: colors.text, fontFamily: typography.fontFamily.semiBold },
                      ]}
                    >
                      {t(detectedCalculatorEntry.definition.titleKey)}
                    </Text>
                    <Text
                      style={[
                        styles.categoryBadge,
                        { color: getCategoryColor(detectedCalculatorEntry.definition.category, isDarkMode) },
                      ]}
                    >
                      {detectedCalculatorEntry.definition.category.toUpperCase()}
                    </Text>
                  </View>
                </View>

                {/* Confidence Badge */}
                <View
                  style={[
                    styles.confidenceBadge,
                    {
                      backgroundColor: parseResult.confidence > 0.8 ? colors.success + '20' : '#F59E0B20',
                    },
                  ]}
                >
                  <CheckCircle
                    size={12}
                    color={parseResult.confidence > 0.8 ? colors.success : '#F59E0B'}
                  />
                  <Text
                    style={[
                      styles.confidenceText,
                      {
                        color: parseResult.confidence > 0.8 ? colors.success : '#F59E0B',
                        fontFamily: typography.fontFamily.medium,
                      },
                    ]}
                  >
                    {Math.round(parseResult.confidence * 100)}% match
                  </Text>
                </View>
              </View>

              {/* Detected Inputs List */}
              <View style={styles.slotsSection}>
                <Text
                  style={[
                    styles.slotsHeading,
                    { color: colors.textSecondary, fontFamily: typography.fontFamily.semiBold },
                  ]}
                >
                  {t('aiCalculator.detectedParameters', 'Extracted Parameters:')}
                </Text>

                {detectedCalculatorEntry.definition.fields
                  .filter((f) => f.type !== 'segmented' && f.type !== 'select')
                  .map((field) => {
                    const isMissing = parseResult.missingRequiredFields.includes(field.id);
                    const val = editableInputs[field.id];

                    return (
                      <View key={field.id} style={styles.slotRow}>
                        <View style={styles.slotLabelWrap}>
                          <Text
                            style={[
                              styles.slotLabel,
                              {
                                color: isMissing ? colors.error : colors.text,
                                fontFamily: typography.fontFamily.medium,
                              },
                            ]}
                          >
                            {t(field.labelKey)}
                            {field.required && <Text style={{ color: colors.error }}> *</Text>}
                          </Text>
                          {isMissing && (
                            <Text style={[styles.missingHint, { color: colors.error }]}>
                              {t('common.required', 'Required')}
                            </Text>
                          )}
                        </View>
                        <TextInput
                          style={[
                            styles.slotInput,
                            {
                              backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated,
                              color: colors.text,
                              borderColor: isMissing ? colors.error : colors.borderSubtle,
                              fontFamily: typography.fontFamily.regular,
                            },
                          ]}
                          value={val !== undefined ? String(val) : ''}
                          onChangeText={(text) => handleInputChange(field.id, text)}
                          placeholder="Enter value"
                          placeholderTextColor={colors.textDisabled}
                          keyboardType="numeric"
                        />
                      </View>
                    );
                  })}
              </View>

              {/* Confirm / Recalculate Button */}
              <TouchableOpacity
                onPress={handleConfirmAndCalculate}
                style={[styles.confirmBtn, { backgroundColor: colors.primary }, shadows.sm]}
              >
                <Text
                  style={[
                    styles.confirmBtnText,
                    { color: colors.white, fontFamily: typography.fontFamily.semiBold },
                  ]}
                >
                  {t('aiCalculator.confirmAndCalculate', 'Calculate with Verified Formula')}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* 3. Output Results Card */}
          {calculationResult && detectedCalculatorEntry && (
            <View style={styles.resultsWrapper}>
              <ResultCard
                items={calculationResult.items}
                calculatorTitle={t(detectedCalculatorEntry.definition.titleKey)}
                calculatorId={detectedCalculatorEntry.definition.id}
                onSaveToWorkspace={() => setIsWorkspaceModalVisible(true)}
              />

              {/* Quick Actions after calculation */}
              <View style={styles.actionButtonsRow}>
                <TouchableOpacity
                  onPress={() => setIsWorkspaceModalVisible(true)}
                  style={[
                    styles.actionBtn,
                    {
                      backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
                      borderColor: colors.borderSubtle,
                    },
                    shadows.sm,
                  ]}
                >
                  <BookmarkPlus size={18} color={colors.primary} />
                  <Text
                    style={[
                      styles.actionBtnText,
                      { color: colors.text, fontFamily: typography.fontFamily.medium },
                    ]}
                  >
                    {t('workspace.saveToWorkspace', 'Save to Workspace')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => router.push(`/calculator/${detectedCalculatorEntry.definition.id}` as any)}
                  style={[
                    styles.actionBtn,
                    {
                      backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
                      borderColor: colors.borderSubtle,
                    },
                    shadows.sm,
                  ]}
                >
                  <ExternalLink size={18} color={colors.primary} />
                  <Text
                    style={[
                      styles.actionBtnText,
                      { color: colors.text, fontFamily: typography.fontFamily.medium },
                    ]}
                  >
                    {t('aiCalculator.openFullCalculator', 'Open Full Calculator')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Trust & Privacy Assurance Banner */}
          <View style={styles.trustBanner}>
            <ShieldCheck size={16} color={colors.success} />
            <Text
              style={[
                styles.trustText,
                { color: colors.textSecondary, fontFamily: typography.fontFamily.regular },
              ]}
            >
              {t(
                'aiCalculator.trustNotice',
                '100% On-device NLP. Math is calculated strictly by certified offline formulas.'
              )}
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Save to Workspace Modal */}
      {parseResult?.calculatorId && calculationResult && (
        <SaveToWorkspaceModal
          visible={isWorkspaceModalVisible}
          onClose={() => setIsWorkspaceModalVisible(false)}
          calculatorId={parseResult.calculatorId}
          calculatorTitle={t(detectedCalculatorEntry?.definition.titleKey || 'Calculation')}
          inputs={editableInputs}
          results={calculationResult}
          targetProjectId={targetProjectId}
          onReturnToProject={(projId) => {
            router.push(`/workspace/${projId}` as any);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  backBtn: {
    padding: 6,
    marginRight: 8,
  },
  titleContainer: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerTitle: {
    fontSize: 18,
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  resetBtn: {
    padding: 6,
  },
  keyboardContainer: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
  },
  inputCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchIcon: {
    marginRight: 10,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 8,
  },
  clearBtn: {
    padding: 4,
    marginLeft: 6,
  },
  examplesContainer: {
    marginTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(150, 150, 150, 0.1)',
    paddingTop: 10,
  },
  examplesLabel: {
    fontSize: 12,
    marginBottom: 8,
  },
  examplesScroll: {
    flexDirection: 'row',
  },
  exampleChip: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 8,
  },
  exampleChipText: {
    fontSize: 12,
  },
  fallbackCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
    marginBottom: 16,
  },
  fallbackIconBox: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  fallbackTitle: {
    fontSize: 16,
    marginBottom: 6,
  },
  fallbackDesc: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  suggestedList: {
    width: '100%',
    gap: 8,
  },
  suggestedItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    gap: 10,
  },
  suggestedText: {
    flex: 1,
    fontSize: 14,
  },
  intentCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
  },
  intentHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  intentTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  intentTitleTextWrap: {
    flexDirection: 'column',
  },
  intentTitle: {
    fontSize: 16,
  },
  categoryBadge: {
    fontSize: 10,
    letterSpacing: 0.5,
    marginTop: 2,
  },
  confidenceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  confidenceText: {
    fontSize: 11,
  },
  slotsSection: {
    marginBottom: 16,
  },
  slotsHeading: {
    fontSize: 13,
    marginBottom: 10,
  },
  slotRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  slotLabelWrap: {
    flex: 1,
    marginRight: 10,
  },
  slotLabel: {
    fontSize: 13,
  },
  missingHint: {
    fontSize: 11,
    marginTop: 2,
  },
  slotInput: {
    width: 140,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 14,
    textAlign: 'right',
  },
  confirmBtn: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: {
    fontSize: 14,
  },
  resultsWrapper: {
    marginBottom: 16,
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  actionBtnText: {
    fontSize: 13,
  },
  trustBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
  },
  trustText: {
    fontSize: 11,
  },
});
