import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../theme/useAppTheme';
import { useFinanceStore } from '../../store/useFinanceStore';
import {
  FinancePerson,
  FinanceLedgerEntry,
  PersonLedgerSummary,
  CurrencyCode,
} from '../../types/finance';
import { formatCurrency } from '../../utils/currencyUtils';
import {
  X,
  Phone,
  Mail,
  MapPin,
  Edit3,
  Trash2,
  TrendingUp,
  ArrowDownLeft,
  ArrowUpRight,
  HandCoins,
  Paperclip,
} from 'lucide-react-native';
import { AttachmentService } from '../../services/storage/attachmentService';
import { GiveReceiveMoneyModal, MoneyActionType } from './GiveReceiveMoneyModal';
import { AddEditPersonModal } from './AddEditPersonModal';

interface PersonLedgerModalProps {
  visible: boolean;
  onClose: () => void;
  person: FinancePerson | null;
  projectId?: string | null;
  onRefresh?: () => void;
}

const SUPPORTED_CURRENCIES: CurrencyCode[] = ['INR', 'USD', 'EUR', 'GBP', 'CAD', 'AUD'];

interface ContentProps {
  person: FinancePerson;
  projectId?: string | null;
  onClose: () => void;
  onRefresh?: () => void;
}

const PersonLedgerContent: React.FC<ContentProps> = ({
  person,
  projectId,
  onClose,
  onRefresh,
}) => {
  const { colors, typography, isDarkMode, shadows } = useAppTheme();
  const { t, i18n } = useTranslation();
  const {
    transactions,
    payments,
    getPersonLedgerSummary,
    getPersonLedgerEntries,
    deletePerson,
  } = useFinanceStore();

  const [activeCurrency, setActiveCurrency] = useState<CurrencyCode>(
    person.currencyPreference || 'INR'
  );
  const [ledgerSummaries, setLedgerSummaries] = useState<PersonLedgerSummary[]>([]);
  const [entries, setEntries] = useState<FinanceLedgerEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filter for ledger entries
  const [entryFilter, setEntryFilter] = useState<'all' | 'debit' | 'credit'>('all');

  // Modals inside ledger
  const [isMoneyModalVisible, setIsMoneyModalVisible] = useState(false);
  const [moneyModalMode, setMoneyModalMode] = useState<MoneyActionType>('give');
  const [isEditPersonModalVisible, setIsEditPersonModalVisible] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const [summaries, allEntries] = await Promise.all([
          getPersonLedgerSummary(person.id),
          getPersonLedgerEntries(person.id),
        ]);
        if (isMounted) {
          setLedgerSummaries(summaries);
          setEntries(allEntries);
          setIsLoading(false);
        }
      } catch {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [person.id, dataVersion, getPersonLedgerSummary, getPersonLedgerEntries]);

  const activeSummary = useMemo(() => {
    return (
      ledgerSummaries.find((s) => s.currencyCode === activeCurrency) || {
        personId: person.id,
        personName: person.name,
        role: person.role,
        currencyCode: activeCurrency,
        totalReceivable: 0,
        totalPayable: 0,
        netBalance: 0,
        totalMoneyGiven: 0,
        totalMoneyReceived: 0,
        totalMoneyBorrowed: 0,
        totalMoneyRepaid: 0,
        totalPurchases: 0,
        totalPayments: 0,
        entryCount: 0,
      }
    );
  }, [ledgerSummaries, activeCurrency, person.id, person.name, person.role]);

  const filteredEntries = useMemo(() => {
    let list = entries.filter((e) => e.currencyCode === activeCurrency);
    if (entryFilter === 'debit') {
      list = list.filter((e) => e.direction === 'debit');
    } else if (entryFilter === 'credit') {
      list = list.filter((e) => e.direction === 'credit');
    }
    return list;
  }, [entries, activeCurrency, entryFilter]);

  const handleDeactivate = () => {
    Alert.alert(
      t('finance.people.archiveTitle', 'Archive Contact?'),
      t(
        'finance.people.deactivateConfirm',
        'Are you sure you want to deactivate this contact? All past transactions will remain preserved.'
      ),
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('finance.people.archive', 'Archive'),
          style: 'destructive',
          onPress: async () => {
            await deletePerson(person.id, true);
            onRefresh?.();
            onClose();
          },
        },
      ]
    );
  };

  const handleCall = () => {
    if (person.phone) {
      Linking.openURL(`tel:${person.phone}`);
    }
  };

  const handleEmail = () => {
    if (person.email) {
      Linking.openURL(`mailto:${person.email}`);
    }
  };

  const formatDate = (timestamp: number) => {
    return new Intl.DateTimeFormat(i18n.language, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  };

  // Net Balance interpretation:
  // Positive (> 0): Person owes you (Receivable) -> Green
  // Negative (< 0): You owe person (Payable) -> Coral/Red
  // Zero (= 0): Settled -> Neutral
  const netBalance = activeSummary.netBalance;
  const isReceivable = netBalance > 0;
  const isPayable = netBalance < 0;

  const netBalanceColor = isReceivable ? '#00D09C' : isPayable ? '#FF6B6B' : colors.textSecondary;

  return (
    <View style={styles.modalOverlay}>
      <View
        style={[
          styles.modalSheet,
          {
            backgroundColor: isDarkMode ? '#0E1F2E' : colors.surface,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        {/* Header */}
        <View style={[styles.headerRow, { borderBottomColor: colors.borderSubtle }]}>
          <View style={styles.headerTitleWrap}>
            <Text
              style={[
                styles.modalTitle,
                { color: colors.text, fontFamily: typography.fontFamily.semiBold },
              ]}
              numberOfLines={1}
            >
              {person.name}
            </Text>
            <View
              style={[
                styles.roleBadge,
                {
                  backgroundColor: isDarkMode ? '#1E3A5F' : '#EBF4FF',
                  borderColor: colors.primary,
                },
              ]}
            >
              <Text style={[styles.roleBadgeText, { color: colors.primary }]}>
                {person.role.replace(/_/g, ' ')}
              </Text>
            </View>
            {!person.isActive && (
              <View style={[styles.inactiveBadge, { backgroundColor: '#FF6B6B20' }]}>
                <Text style={{ color: '#FF6B6B', fontSize: 10, fontWeight: '700' }}>
                  {t('finance.people.inactive', 'INACTIVE')}
                </Text>
              </View>
            )}
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              onPress={() => setIsEditPersonModalVisible(true)}
              hitSlop={8}
              style={styles.iconBtn}
            >
              <Edit3 size={18} color={colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={handleDeactivate} hitSlop={8} style={styles.iconBtn}>
              <Trash2 size={18} color="#FF6B6B" />
            </TouchableOpacity>
            <TouchableOpacity onPress={onClose} hitSlop={8} style={styles.iconBtn}>
              <X size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          style={styles.contentScroll}
          contentContainerStyle={styles.contentScrollContainer}
          showsVerticalScrollIndicator={false}
        >
          {/* Contact Details Bar (Phone, Email, Address) */}
          {(person.phone || person.email || person.address) && (
            <View
              style={[
                styles.contactInfoCard,
                {
                  backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated,
                  borderColor: colors.borderSubtle,
                },
              ]}
            >
              {person.phone && (
                <TouchableOpacity onPress={handleCall} style={styles.contactItem}>
                  <Phone size={14} color={colors.primary} />
                  <Text style={[styles.contactText, { color: colors.primary }]}>{person.phone}</Text>
                </TouchableOpacity>
              )}
              {person.email && (
                <TouchableOpacity onPress={handleEmail} style={styles.contactItem}>
                  <Mail size={14} color={colors.primary} />
                  <Text style={[styles.contactText, { color: colors.primary }]}>{person.email}</Text>
                </TouchableOpacity>
              )}
              {person.address && (
                <View style={styles.contactItem}>
                  <MapPin size={14} color={colors.textSecondary} />
                  <Text style={[styles.contactText, { color: colors.textSecondary }]}>
                    {person.address}
                  </Text>
                </View>
              )}
            </View>
          )}

          {/* Currency Selector Row */}
          <View style={styles.currencyRow}>
            <Text style={[styles.currencyLabel, { color: colors.textSecondary }]}>
              {t('finance.people.currency', 'Currency:')}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.currPillsWrap}>
                {SUPPORTED_CURRENCIES.map((c) => {
                  const isSelected = activeCurrency === c;
                  return (
                    <TouchableOpacity
                      key={c}
                      onPress={() => setActiveCurrency(c)}
                      style={[
                        styles.currPill,
                        {
                          backgroundColor: isSelected
                            ? colors.primary
                            : isDarkMode
                            ? '#132A3E'
                            : colors.surfaceElevated,
                          borderColor: isSelected ? colors.primary : colors.borderSubtle,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.currPillText,
                          {
                            color: isSelected ? '#FFFFFF' : colors.textSecondary,
                            fontFamily: isSelected
                              ? typography.fontFamily.semiBold
                              : typography.fontFamily.regular,
                          },
                        ]}
                      >
                        {c}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          </View>

          {/* Main Net Balance KPI Banner */}
          <View
            style={[
              styles.netBalanceBanner,
              {
                backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
                borderColor: netBalanceColor,
              },
              shadows.sm,
            ]}
          >
            <Text
              style={[
                styles.netBalanceLabel,
                { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
              ]}
            >
              {isReceivable
                ? `${person.name} owes you`
                : isPayable
                ? `You owe ${person.name}`
                : t('finance.people.settled', 'Fully Settled')}
            </Text>
            <Text
              style={[
                styles.netBalanceValue,
                { color: netBalanceColor, fontFamily: typography.fontFamily.bold },
              ]}
            >
              {formatCurrency(Math.abs(netBalance), activeCurrency)}
            </Text>

            <View style={styles.balanceSubRow}>
              <View style={styles.balanceSubCol}>
                <Text style={[styles.subColLabel, { color: colors.textSecondary }]}>
                  {t('finance.kpis.receivables', 'To Receive')}
                </Text>
                <Text style={[styles.subColValue, { color: '#00D09C' }]}>
                  {formatCurrency(activeSummary.totalReceivable, activeCurrency)}
                </Text>
              </View>
              <View style={[styles.subColDivider, { backgroundColor: colors.borderSubtle }]} />
              <View style={styles.balanceSubCol}>
                <Text style={[styles.subColLabel, { color: colors.textSecondary }]}>
                  {t('finance.kpis.payables', 'To Pay')}
                </Text>
                <Text style={[styles.subColValue, { color: '#FF6B6B' }]}>
                  {formatCurrency(activeSummary.totalPayable, activeCurrency)}
                </Text>
              </View>
            </View>
          </View>

          {/* Quick Action Buttons Row */}
          <View style={styles.quickActionsRow}>
            <TouchableOpacity
              onPress={() => {
                setMoneyModalMode('give');
                setIsMoneyModalVisible(true);
              }}
              style={[styles.actionBtn, { backgroundColor: '#00D09C20', borderColor: '#00D09C' }]}
            >
              <ArrowUpRight size={16} color="#00D09C" />
              <Text style={[styles.actionBtnText, { color: '#00D09C' }]}>
                {t('finance.people.giveMoney', 'Give Money')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setMoneyModalMode('receive');
                setIsMoneyModalVisible(true);
              }}
              style={[styles.actionBtn, { backgroundColor: '#2563EB20', borderColor: '#2563EB' }]}
            >
              <ArrowDownLeft size={16} color="#2563EB" />
              <Text style={[styles.actionBtnText, { color: '#2563EB' }]}>
                {t('finance.people.receiveMoney', 'Receive')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setMoneyModalMode('borrow');
                setIsMoneyModalVisible(true);
              }}
              style={[styles.actionBtn, { backgroundColor: '#FF6B6B20', borderColor: '#FF6B6B' }]}
            >
              <HandCoins size={16} color="#FF6B6B" />
              <Text style={[styles.actionBtnText, { color: '#FF6B6B' }]}>
                {t('finance.people.borrowMoney', 'Borrow')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setMoneyModalMode('repay');
                setIsMoneyModalVisible(true);
              }}
              style={[styles.actionBtn, { backgroundColor: '#F59E0B20', borderColor: '#F59E0B' }]}
            >
              <TrendingUp size={16} color="#F59E0B" />
              <Text style={[styles.actionBtnText, { color: '#F59E0B' }]}>
                {t('finance.people.repayLoan', 'Repay')}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Detailed Metric Tiles Grid */}
          <View style={styles.metricsGrid}>
            <View
              style={[
                styles.metricTile,
                { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated },
              ]}
            >
              <Text style={[styles.metricTileLabel, { color: colors.textSecondary }]}>
                {t('finance.ledger.moneyGiven', 'Given / Lent')}
              </Text>
              <Text style={[styles.metricTileValue, { color: colors.text }]}>
                {formatCurrency(activeSummary.totalMoneyGiven, activeCurrency)}
              </Text>
            </View>

            <View
              style={[
                styles.metricTile,
                { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated },
              ]}
            >
              <Text style={[styles.metricTileLabel, { color: colors.textSecondary }]}>
                {t('finance.ledger.moneyReceived', 'Received')}
              </Text>
              <Text style={[styles.metricTileValue, { color: colors.text }]}>
                {formatCurrency(activeSummary.totalMoneyReceived, activeCurrency)}
              </Text>
            </View>

            <View
              style={[
                styles.metricTile,
                { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated },
              ]}
            >
              <Text style={[styles.metricTileLabel, { color: colors.textSecondary }]}>
                {t('finance.ledger.borrowed', 'Borrowed')}
              </Text>
              <Text style={[styles.metricTileValue, { color: colors.text }]}>
                {formatCurrency(activeSummary.totalMoneyBorrowed, activeCurrency)}
              </Text>
            </View>

            <View
              style={[
                styles.metricTile,
                { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated },
              ]}
            >
              <Text style={[styles.metricTileLabel, { color: colors.textSecondary }]}>
                {t('finance.ledger.repaid', 'Repaid')}
              </Text>
              <Text style={[styles.metricTileValue, { color: colors.text }]}>
                {formatCurrency(activeSummary.totalMoneyRepaid, activeCurrency)}
              </Text>
            </View>
          </View>

          {/* Ledger Entries Section */}
          <View style={styles.entriesSection}>
            <View style={styles.entriesSectionHeader}>
              <Text
                style={[
                  styles.entriesSectionTitle,
                  { color: colors.text, fontFamily: typography.fontFamily.semiBold },
                ]}
              >
                {t('finance.ledger.entries', 'Ledger History')} ({filteredEntries.length})
              </Text>

              {/* Filter Pills */}
              <View style={styles.filterPills}>
                {(['all', 'debit', 'credit'] as const).map((f) => {
                  const isSelected = entryFilter === f;
                  return (
                    <TouchableOpacity
                      key={f}
                      onPress={() => setEntryFilter(f)}
                      style={[
                        styles.filterPill,
                        {
                          backgroundColor: isSelected
                            ? colors.primary
                            : isDarkMode
                            ? '#132A3E'
                            : colors.surfaceElevated,
                          borderColor: isSelected ? colors.primary : colors.borderSubtle,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterPillText,
                          {
                            color: isSelected ? '#FFFFFF' : colors.textSecondary,
                            fontFamily: isSelected
                              ? typography.fontFamily.semiBold
                              : typography.fontFamily.regular,
                          },
                        ]}
                      >
                        {f === 'all'
                          ? t('common.all', 'All')
                          : f === 'debit'
                          ? t('finance.ledger.debit', 'Debit (+)')
                          : t('finance.ledger.credit', 'Credit (-)')}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {isLoading ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            ) : filteredEntries.length === 0 ? (
              <View
                style={[
                  styles.emptyEntriesBox,
                  { backgroundColor: isDarkMode ? '#132A3E' : colors.surfaceElevated },
                ]}
              >
                <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                  {t('finance.ledger.noEntries', 'No ledger entries recorded yet.')}
                </Text>
              </View>
            ) : (
              <View style={styles.entriesList}>
                {filteredEntries.map((entry) => {
                  const isDebit = entry.direction === 'debit';
                  const linkedTx = entry.transactionId ? transactions.find((t) => t.id === entry.transactionId) : null;
                  const linkedPay = entry.paymentId ? payments.find((p) => p.id === entry.paymentId) : null;
                  const entryReceiptUri = linkedTx?.receiptUri || linkedPay?.receiptUri;

                  return (
                    <View
                      key={entry.id}
                      style={[
                        styles.entryCard,
                        {
                          backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
                          borderColor: colors.borderSubtle,
                        },
                      ]}
                    >
                      <View style={styles.entryMainRow}>
                        <View style={styles.entryLeft}>
                          <View
                            style={[
                              styles.entryTypeBadge,
                              {
                                backgroundColor: isDebit ? '#00D09C15' : '#FF6B6B15',
                                borderColor: isDebit ? '#00D09C' : '#FF6B6B',
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.entryTypeBadgeText,
                                { color: isDebit ? '#00D09C' : '#FF6B6B' },
                              ]}
                            >
                              {isDebit
                                ? t('finance.ledger.debit', 'DEBIT (+)')
                                : t('finance.ledger.credit', 'CREDIT (-)')}
                            </Text>
                          </View>
                          <Text
                            style={[
                              styles.entryDate,
                              { color: colors.textSecondary, fontFamily: typography.fontFamily.regular },
                            ]}
                          >
                            {formatDate(entry.entryDate)}
                          </Text>
                          {entryReceiptUri ? (
                            <TouchableOpacity
                              onPress={() => AttachmentService.viewOrShareAttachment(entryReceiptUri, 'Transaction Receipt')}
                              style={styles.ledgerReceiptBadge}
                            >
                              <Paperclip size={10} color={colors.primary} />
                              <Text style={[styles.ledgerReceiptBadgeText, { color: colors.primary }]}>
                                Receipt
                              </Text>
                            </TouchableOpacity>
                          ) : null}
                        </View>

                        <View style={styles.entryRight}>
                          <Text
                            style={[
                              styles.entryAmount,
                              {
                                color: isDebit ? '#00D09C' : '#FF6B6B',
                                fontFamily: typography.fontFamily.semiBold,
                              },
                            ]}
                          >
                            {isDebit ? '+' : '-'}
                            {formatCurrency(entry.amount, entry.currencyCode)}
                          </Text>
                          <Text style={[styles.directionLabel, { color: colors.textDisabled }]}>
                            {isDebit ? 'DEBIT' : 'CREDIT'}
                          </Text>
                        </View>
                      </View>

                      {entry.description && (
                        <Text style={[styles.entryNotes, { color: colors.textSecondary }]}>
                          {entry.description}
                        </Text>
                      )}
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </ScrollView>

        {/* Give/Receive Modal */}
        <GiveReceiveMoneyModal
          visible={isMoneyModalVisible}
          onClose={() => setIsMoneyModalVisible(false)}
          defaultPersonId={person.id}
          defaultMode={moneyModalMode}
          projectId={projectId}
          onSuccess={() => {
            setDataVersion((v) => v + 1);
            onRefresh?.();
          }}
        />

        {/* Edit Person Modal */}
        <AddEditPersonModal
          visible={isEditPersonModalVisible}
          onClose={() => setIsEditPersonModalVisible(false)}
          personToEdit={person}
          onSuccess={() => {
            setDataVersion((v) => v + 1);
            onRefresh?.();
          }}
        />
      </View>
    </View>
  );
};

export const PersonLedgerModal: React.FC<PersonLedgerModalProps> = ({
  visible,
  onClose,
  person,
  projectId,
  onRefresh,
}) => {
  if (!visible || !person) return null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <PersonLedgerContent
        key={person.id}
        person={person}
        projectId={projectId}
        onClose={onClose}
        onRefresh={onRefresh}
      />
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    height: '92%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderBottomWidth: 0,
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  modalTitle: {
    fontSize: 18,
    maxWidth: '50%',
  },
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
  },
  roleBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  inactiveBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    padding: 6,
  },
  contentScroll: {
    flex: 1,
  },
  contentScrollContainer: {
    padding: 16,
    gap: 14,
    paddingBottom: 40,
  },
  contactInfoCard: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  contactItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  contactText: {
    fontSize: 12,
  },
  currencyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  currencyLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  currPillsWrap: {
    flexDirection: 'row',
    gap: 6,
  },
  currPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  currPillText: {
    fontSize: 12,
  },
  netBalanceBanner: {
    padding: 18,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
  },
  netBalanceLabel: {
    fontSize: 13,
    marginBottom: 4,
  },
  netBalanceValue: {
    fontSize: 28,
  },
  balanceSubRow: {
    flexDirection: 'row',
    width: '100%',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    justifyContent: 'space-around',
  },
  balanceSubCol: {
    alignItems: 'center',
  },
  subColLabel: {
    fontSize: 11,
    marginBottom: 2,
  },
  subColValue: {
    fontSize: 15,
    fontWeight: '700',
  },
  subColDivider: {
    width: 1,
    height: '100%',
  },
  quickActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metricTile: {
    flex: 1,
    minWidth: '46%',
    padding: 10,
    borderRadius: 12,
  },
  metricTileLabel: {
    fontSize: 11,
    marginBottom: 4,
  },
  metricTileValue: {
    fontSize: 14,
    fontWeight: '700',
  },
  entriesSection: {
    marginTop: 6,
    gap: 10,
  },
  entriesSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  entriesSectionTitle: {
    fontSize: 15,
  },
  filterPills: {
    flexDirection: 'row',
    gap: 6,
  },
  filterPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
  },
  filterPillText: {
    fontSize: 11,
  },
  loadingBox: {
    padding: 24,
    alignItems: 'center',
  },
  emptyEntriesBox: {
    padding: 20,
    borderRadius: 12,
    alignItems: 'center',
  },
  entriesList: {
    gap: 8,
  },
  entryCard: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 6,
  },
  entryMainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  entryLeft: {
    gap: 4,
  },
  entryTypeBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
  },
  entryTypeBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  entryDate: {
    fontSize: 11,
  },
  entryRight: {
    alignItems: 'flex-end',
  },
  entryAmount: {
    fontSize: 15,
  },
  directionLabel: {
    fontSize: 9,
    fontWeight: '700',
    marginTop: 2,
  },
  entryNotes: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  ledgerReceiptBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#3B82F618',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    alignSelf: 'flex-start',
    marginTop: 2,
  },
  ledgerReceiptBadgeText: {
    fontSize: 10,
    fontWeight: '600',
  },
});
