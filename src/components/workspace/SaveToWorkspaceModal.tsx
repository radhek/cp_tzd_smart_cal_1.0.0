import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../theme/useAppTheme';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import { CalculationResult } from '../../types/calculator';
import { isValidCalculationResult, isValidCalculationInputs } from '../../utils/calculationValidator';
import {
  X,
  FolderPlus,
  Check,
  Briefcase,
  Search,
  Pin,
  Clock,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react-native';

interface SaveToWorkspaceModalProps {
  visible: boolean;
  onClose: () => void;
  calculatorId: string;
  calculatorTitle: string;
  inputs: Record<string, any>;
  results: CalculationResult;
  targetProjectId?: string;
  editWorkspaceItemId?: string;
  initialTitle?: string;
  initialNotes?: string;
  onReturnToProject?: (projectId: string) => void;
}

export const SaveToWorkspaceModal = ({
  visible,
  onClose,
  calculatorId,
  calculatorTitle,
  inputs,
  results,
  targetProjectId,
  editWorkspaceItemId,
  initialTitle,
  initialNotes,
  onReturnToProject,
}: SaveToWorkspaceModalProps) => {
  const { colors, typography, shadows, spacing, isDarkMode } = useAppTheme();
  const { t } = useTranslation();

  const { projects, loadProjects, createProject, addItem, updateItem } = useWorkspaceStore();
  const lastUsedProjectId = usePreferencesStore((state) => state.lastUsedProjectId);
  const setLastUsedProjectId = usePreferencesStore((state) => state.setLastUsedProjectId);

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [projectSearchQuery, setProjectSearchQuery] = useState('');
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [newProjectTitle, setNewProjectTitle] = useState('');
  const [itemTitle, setItemTitle] = useState(initialTitle || calculatorTitle);
  const [notes, setNotes] = useState(initialNotes || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [savedProjectName, setSavedProjectName] = useState('');
  const [finalTargetProjectId, setFinalTargetProjectId] = useState<string | null>(null);

  const isSubmittingRef = useRef(false);
  const lastSavedSignatureRef = useRef<string | null>(null);

  // Validate results and inputs integrity
  const isResultValid = useMemo(() => {
    return isValidCalculationResult(results) && isValidCalculationInputs(inputs);
  }, [results, inputs]);

  useEffect(() => {
    if (visible) {
      loadProjects();
      isSubmittingRef.current = false;
    }
  }, [visible, loadProjects]);

  // Filter projects by search query
  const filteredProjects = useMemo(() => {
    const active = projects.filter((p) => !p.isArchived);
    if (!projectSearchQuery.trim()) return active;
    const q = projectSearchQuery.trim().toLowerCase();
    return active.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        (p.description && p.description.toLowerCase().includes(q))
    );
  }, [projects, projectSearchQuery]);

  const pinnedProjects = useMemo(() => {
    return filteredProjects.filter((p) => p.isPinned);
  }, [filteredProjects]);

  const regularProjects = useMemo(() => {
    return filteredProjects.filter((p) => !p.isPinned);
  }, [filteredProjects]);

  const effectiveProjectId =
    selectedProjectId ||
    targetProjectId ||
    (lastUsedProjectId && projects.some((p) => p.id === lastUsedProjectId && !p.isArchived)
      ? lastUsedProjectId
      : projects[0]?.id ?? null);

  const handleClose = () => {
    if (isSubmittingRef.current) return;
    setItemTitle(calculatorTitle);
    setNotes('');
    setSavedSuccess(false);
    setIsCreatingNew(false);
    setNewProjectTitle('');
    setProjectSearchQuery('');
    setSelectedProjectId(null);
    onClose();
  };

  const handleSave = async () => {
    // 1. Guard against in-flight rapid double taps
    if (isSubmittingRef.current || isSubmitting) return;

    // 2. Guard against invalid calculation data
    if (!isResultValid) return;

    let targetId = effectiveProjectId;

    // Handle new project creation inline
    if (isCreatingNew || !targetId) {
      if (!newProjectTitle.trim()) return;
      isSubmittingRef.current = true;
      setIsSubmitting(true);
      try {
        const newProj = await createProject({
          title: newProjectTitle.trim(),
          description: '',
          category: 'general',
        });
        targetId = newProj.id;
        setSelectedProjectId(targetId);
      } catch {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
        return;
      }
    } else {
      isSubmittingRef.current = true;
      setIsSubmitting(true);
    }

    // 3. Idempotency Check: Prevent duplicate save of identical payload in rapid succession
    const currentSignature = `${targetId}_${calculatorId}_${JSON.stringify(inputs)}_${JSON.stringify(results)}_${itemTitle.trim()}_${notes.trim()}`;
    if (lastSavedSignatureRef.current === currentSignature && !editWorkspaceItemId) {
      // Already saved this exact snapshot
      setIsSubmitting(false);
      isSubmittingRef.current = false;
      setSavedSuccess(true);
      return;
    }

    try {
      const activeProj = projects.find((p) => p.id === targetId);
      const projName = activeProj ? activeProj.title : newProjectTitle.trim();
      setSavedProjectName(projName);
      setFinalTargetProjectId(targetId);

      if (editWorkspaceItemId) {
        // Universal Edit: update existing item without duplicate creation
        await updateItem(editWorkspaceItemId, {
          title: itemTitle.trim() || calculatorTitle,
          inputs,
          results,
          notes: notes.trim(),
        });
      } else {
        // Create new item in destination project
        await addItem({
          projectId: targetId,
          itemType: 'calculation',
          calculatorId,
          title: itemTitle.trim() || calculatorTitle,
          inputs,
          results,
          notes: notes.trim(),
        });
      }

      // Record idempotency signature & remember last used project
      lastSavedSignatureRef.current = currentSignature;
      setLastUsedProjectId(targetId);

      setSavedSuccess(true);
      setIsSubmitting(false);
      isSubmittingRef.current = false;

      // If no return handler is provided, auto-dismiss cleanly
      if (!onReturnToProject && !targetProjectId) {
        setTimeout(() => {
          handleClose();
        }, 1100);
      }
    } catch {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
  };

  const isEditMode = !!editWorkspaceItemId;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View
          style={[
            styles.container,
            {
              backgroundColor: isDarkMode ? '#132A3E' : colors.surface,
              borderColor: colors.borderSubtle,
            },
            shadows.md,
          ]}
        >
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerTitleRow}>
              <Briefcase size={20} color={colors.primary} />
              <Text
                style={[
                  styles.headerTitle,
                  { color: colors.text, fontFamily: typography.fontFamily.semiBold },
                ]}
              >
                {isEditMode
                  ? t('workspace.updateCalculation', 'Update in Workspace')
                  : t('workspace.saveToWorkspace', 'Save to Workspace')}
              </Text>
            </View>
            <TouchableOpacity onPress={handleClose} hitSlop={12} style={styles.closeBtn}>
              <X size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Validation Error Banner */}
          {!isResultValid && (
            <View
              style={[
                styles.invalidBanner,
                { backgroundColor: colors.error + '15', borderColor: colors.error + '40' },
              ]}
            >
              <AlertTriangle size={18} color={colors.error} />
              <Text
                style={[
                  styles.invalidBannerText,
                  { color: colors.error, fontFamily: typography.fontFamily.medium },
                ]}
              >
                {t(
                  'workspace.invalidResultError',
                  'Incomplete or invalid calculation result cannot be saved. Please calculate with valid inputs first.'
                )}
              </Text>
            </View>
          )}

          {savedSuccess ? (
            <View style={styles.successContainer}>
              <View style={[styles.checkCircle, { backgroundColor: colors.success + '20' }]}>
                <Check size={34} color={colors.success} />
              </View>
              <Text
                style={[
                  styles.successTitle,
                  { color: colors.text, fontFamily: typography.fontFamily.bold },
                ]}
              >
                {isEditMode
                  ? t('workspace.updatedSuccessfully', 'Calculation Updated!')
                  : t('workspace.savedSuccessfully', 'Saved to Workspace!')}
              </Text>
              {savedProjectName ? (
                <Text
                  style={[
                    styles.successSubtitle,
                    { color: colors.textSecondary, fontFamily: typography.fontFamily.regular },
                  ]}
                >
                  {t('workspace.savedInProject', 'Saved in:')}{' '}
                  <Text style={{ color: colors.primary, fontWeight: '700' }}>
                    {savedProjectName}
                  </Text>
                </Text>
              ) : null}

              {/* Navigation Actions when launched from a Workspace project */}
              {onReturnToProject && finalTargetProjectId ? (
                <View style={styles.successActionsRow}>
                  <TouchableOpacity
                    onPress={() => {
                      handleClose();
                      onReturnToProject(finalTargetProjectId);
                    }}
                    style={[styles.returnProjectBtn, { backgroundColor: colors.primary }]}
                  >
                    <Text
                      style={[
                        styles.returnProjectBtnText,
                        { color: colors.white, fontFamily: typography.fontFamily.semiBold },
                      ]}
                    >
                      {t('workspace.returnToProject', 'Return to Project')}
                    </Text>
                    <ArrowRight size={16} color={colors.white} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={handleClose}
                    style={[
                      styles.stayOnCalcBtn,
                      {
                        backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated,
                        borderColor: colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.stayOnCalcBtnText,
                        { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
                      ]}
                    >
                      {t('workspace.stayOnCalculator', 'Stay on Calculator')}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          ) : (
            <>
              <ScrollView showsVerticalScrollIndicator={false} style={styles.formScroll}>
              {/* Item Title Input */}
              <Text
                style={[
                  styles.label,
                  { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
                ]}
              >
                {t('workspace.calculationTitle', 'Calculation Label')}
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated,
                    color: colors.text,
                    borderColor: colors.borderSubtle,
                    fontFamily: typography.fontFamily.regular,
                  },
                ]}
                value={itemTitle}
                onChangeText={setItemTitle}
                placeholder={calculatorTitle}
                placeholderTextColor={colors.textDisabled}
              />

              {/* Destination Project Selection */}
              {!isEditMode && (
                <>
                  <View style={styles.sectionHeaderRow}>
                    <Text
                      style={[
                        styles.label,
                        { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
                      ]}
                    >
                      {t('workspace.selectProject', 'Select Destination Project')}
                    </Text>
                    <TouchableOpacity
                      onPress={() => setIsCreatingNew(!isCreatingNew)}
                      style={styles.toggleNewBtn}
                    >
                      <Text
                        style={[
                          styles.toggleNewText,
                          { color: colors.primary, fontFamily: typography.fontFamily.medium },
                        ]}
                      >
                        {isCreatingNew
                          ? t('common.cancel', 'Cancel')
                          : `+ ${t('workspace.newProject', 'New Project')}`}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {isCreatingNew ? (
                    <View style={styles.newProjectBox}>
                      <TextInput
                        style={[
                          styles.input,
                          {
                            backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated,
                            color: colors.text,
                            borderColor: colors.borderSubtle,
                            fontFamily: typography.fontFamily.regular,
                          },
                        ]}
                        value={newProjectTitle}
                        onChangeText={setNewProjectTitle}
                        placeholder={t(
                          'workspace.projectNamePlaceholder',
                          'Project Name (e.g. Home Renovation)'
                        )}
                        placeholderTextColor={colors.textDisabled}
                        autoFocus
                      />
                    </View>
                  ) : projects.length === 0 ? (
                    <View style={[styles.emptyBox, { borderColor: colors.borderSubtle }]}>
                      <Text
                        style={[
                          styles.emptyText,
                          { color: colors.textSecondary, fontFamily: typography.fontFamily.regular },
                        ]}
                      >
                        {t('workspace.noProjectsYet', 'No projects created yet.')}
                      </Text>
                      <TouchableOpacity
                        style={[styles.createFirstBtn, { backgroundColor: colors.primary }]}
                        onPress={() => setIsCreatingNew(true)}
                      >
                        <FolderPlus size={16} color={colors.white} />
                        <Text
                          style={[
                            styles.createFirstBtnText,
                            { fontFamily: typography.fontFamily.semiBold, color: colors.white },
                          ]}
                        >
                          {t('workspace.createFirstProject', 'Create First Project')}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <>
                      {/* Project Search Bar if > 3 projects */}
                      {projects.length > 3 && (
                        <View
                          style={[
                            styles.searchBox,
                            {
                              backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated,
                              borderColor: colors.borderSubtle,
                            },
                          ]}
                        >
                          <Search size={15} color={colors.textSecondary} style={{ marginRight: 8 }} />
                          <TextInput
                            style={[
                              styles.searchInput,
                              { color: colors.text, fontFamily: typography.fontFamily.regular },
                            ]}
                            value={projectSearchQuery}
                            onChangeText={setProjectSearchQuery}
                            placeholder={t('workspace.searchProjects', 'Search projects...')}
                            placeholderTextColor={colors.textDisabled}
                          />
                          {projectSearchQuery.length > 0 && (
                            <TouchableOpacity onPress={() => setProjectSearchQuery('')}>
                              <X size={14} color={colors.textSecondary} />
                            </TouchableOpacity>
                          )}
                        </View>
                      )}

                      {/* Pinned Projects Section */}
                      {pinnedProjects.length > 0 && (
                        <View style={styles.projectSection}>
                          <View style={styles.sectionSubheader}>
                            <Pin size={12} color={colors.primary} />
                            <Text
                              style={[
                                styles.sectionSubheaderText,
                                { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
                              ]}
                            >
                              {t('workspace.pinnedProjects', 'Pinned Projects')}
                            </Text>
                          </View>
                          <View style={styles.projectChipsWrap}>
                            {pinnedProjects.map((proj) => {
                              const isSelected = effectiveProjectId === proj.id;
                              return (
                                <TouchableOpacity
                                  key={proj.id}
                                  onPress={() => setSelectedProjectId(proj.id)}
                                  style={[
                                    styles.projectChip,
                                    {
                                      backgroundColor: isSelected
                                        ? colors.primary + '18'
                                        : isDarkMode
                                        ? '#0A2031'
                                        : colors.surfaceElevated,
                                      borderColor: isSelected ? colors.primary : colors.borderSubtle,
                                    },
                                  ]}
                                >
                                  <Pin size={11} color={isSelected ? colors.primary : colors.textSecondary} />
                                  <Text
                                    style={[
                                      styles.projectChipText,
                                      {
                                        color: isSelected ? colors.primary : colors.text,
                                        fontFamily: isSelected
                                          ? typography.fontFamily.semiBold
                                          : typography.fontFamily.regular,
                                      },
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {proj.title}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        </View>
                      )}

                      {/* Recent Projects Section */}
                      <View style={styles.projectSection}>
                        {pinnedProjects.length > 0 && (
                          <View style={styles.sectionSubheader}>
                            <Clock size={12} color={colors.textSecondary} />
                            <Text
                              style={[
                                styles.sectionSubheaderText,
                                { color: colors.textSecondary, fontFamily: typography.fontFamily.medium },
                              ]}
                            >
                              {t('workspace.recentProjects', 'Recent Projects')}
                            </Text>
                          </View>
                        )}
                        <View style={styles.projectChipsWrap}>
                          {regularProjects.map((proj) => {
                            const isSelected = effectiveProjectId === proj.id;
                            const isLastUsed = lastUsedProjectId === proj.id;
                            return (
                              <TouchableOpacity
                                key={proj.id}
                                onPress={() => setSelectedProjectId(proj.id)}
                                style={[
                                  styles.projectChip,
                                  {
                                    backgroundColor: isSelected
                                      ? colors.primary + '18'
                                      : isDarkMode
                                      ? '#0A2031'
                                      : colors.surfaceElevated,
                                    borderColor: isSelected ? colors.primary : colors.borderSubtle,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.projectChipText,
                                    {
                                      color: isSelected ? colors.primary : colors.text,
                                      fontFamily: isSelected
                                        ? typography.fontFamily.semiBold
                                        : typography.fontFamily.regular,
                                    },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {proj.title}
                                  {isLastUsed && !isSelected && ' (Recent)'}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </View>
                    </>
                  )}
                </>
              )}

              {/* Optional Notes */}
              <Text
                style={[
                  styles.label,
                  {
                    color: colors.textSecondary,
                    fontFamily: typography.fontFamily.medium,
                    marginTop: spacing.sm,
                  },
                ]}
              >
                {t('workspace.notes', 'Notes & Reminders (Optional)')}
              </Text>
              <TextInput
                style={[
                  styles.textArea,
                  {
                    backgroundColor: isDarkMode ? '#0A2031' : colors.surfaceElevated,
                    color: colors.text,
                    borderColor: colors.borderSubtle,
                    fontFamily: typography.fontFamily.regular,
                  },
                ]}
                value={notes}
                onChangeText={setNotes}
                placeholder={t(
                  'workspace.notesPlaceholder',
                  'e.g. Compare quotes, interest terms, or assumptions'
                )}
                placeholderTextColor={colors.textDisabled}
                multiline
                numberOfLines={3}
              />
            </ScrollView>

            {/* Sticky Save / Update Action Button */}
            <View style={[styles.stickyFooter, { borderTopColor: colors.borderSubtle }]}>
              <TouchableOpacity
                onPress={handleSave}
                disabled={
                  isSubmitting ||
                  !isResultValid ||
                  (!isEditMode && !isCreatingNew && projects.length === 0)
                }
                style={[
                  styles.saveBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity:
                      isSubmitting ||
                      !isResultValid ||
                      (!isEditMode && !isCreatingNew && projects.length === 0)
                        ? 0.5
                        : 1,
                  },
                  shadows.sm,
                ]}
              >
                <Text
                  style={[
                    styles.saveBtnText,
                    { color: colors.white, fontFamily: typography.fontFamily.semiBold },
                  ]}
                >
                  {isSubmitting
                    ? t('common.saving', 'Saving...')
                    : isEditMode
                    ? t('workspace.updateItemAction', 'Update Calculation')
                    : t('common.save', 'Save to Project')}
                </Text>
              </TouchableOpacity>
            </View>
          </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  container: {
    width: '100%',
    maxHeight: '88%',
    borderRadius: 18,
    borderWidth: 1,
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 17,
  },
  closeBtn: {
    padding: 4,
  },
  invalidBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 12,
  },
  invalidBannerText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
  },
  formScroll: {
    maxHeight: 500,
  },
  label: {
    fontSize: 13,
    marginBottom: 6,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 6,
  },
  toggleNewBtn: {
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  toggleNewText: {
    fontSize: 13,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 12,
  },
  newProjectBox: {
    marginBottom: 4,
  },
  emptyBox: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 10,
    padding: 16,
    alignItems: 'center',
    marginBottom: 12,
  },
  emptyText: {
    fontSize: 13,
    marginBottom: 10,
  },
  createFirstBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  createFirstBtnText: {
    fontSize: 13,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    padding: 0,
  },
  projectSection: {
    marginBottom: 10,
  },
  sectionSubheader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 6,
  },
  sectionSubheaderText: {
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  projectChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  projectChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxWidth: '100%',
  },
  projectChipText: {
    fontSize: 13,
  },
  textArea: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    height: 68,
    textAlignVertical: 'top',
    marginBottom: 18,
  },
  stickyFooter: {
    paddingTop: 12,
    borderTopWidth: 1,
    marginTop: 8,
  },
  saveBtn: {
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  saveBtnText: {
    fontSize: 15,
  },
  successContainer: {
    paddingVertical: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  successTitle: {
    fontSize: 18,
    marginBottom: 4,
  },
  successSubtitle: {
    fontSize: 13,
    marginBottom: 20,
  },
  successActionsRow: {
    width: '100%',
    gap: 10,
  },
  returnProjectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 10,
    paddingVertical: 12,
  },
  returnProjectBtnText: {
    fontSize: 14,
  },
  stayOnCalcBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
  },
  stayOnCalcBtnText: {
    fontSize: 13,
  },
});
