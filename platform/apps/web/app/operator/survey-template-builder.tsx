"use client";
import { ExitPulseDefaultSetting } from "./exit-pulse-default-setting";
import { libraryLifecycleConfirmation } from "../_components/library/library-management";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import {
  ApiClientError,
  listSurveyDrafts,
  changeSurveyDraft,
  copySurveyDefinition,
  deleteSurveyDefinition,
  libraryArchiveSetTemplate,
  type SurveyDraft,
  type SurveyDraftCommand,
  type SurveyDraftContent,
  type SurveyDefinition,
  type SurveyDefinitionRequest,
} from "@classroom-tool/api-client";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { Button, ConfirmDialog, ErrorSummary, Notice } from "../_components/ui";
import { useI18n, type MessageKey } from "../_components/i18n";
import {
  clientOptions,
  listSurveyTemplates,
  loadSurveyDefinition,
} from "./operator-client";
import {
  LibraryArchiveGroupSelect,
  LibraryArchiveGroupError,
  useLibraryArchiveGroups,
} from "./library-archive-groups";
import {
  runStoredIdempotentCommand,
  readStoredIdempotentCommands,
  RecoveryStorageUnavailableError,
} from "../_components/auth/session-client";
import { ActivityTemplatePreview } from "./activity-template-picker";
import {
  originalSurveyLibraryOperation,
  retainSurveyRecovery,
  surveyLibraryOperationPayload,
  type SurveyLibraryOperation as LibraryOperation,
} from "./survey-template-recovery";
import { LibraryResultNotice } from "./library-workflow";
import {
  filterSurveyLibrary,
  type SurveyLibraryCategory,
} from "./survey-library-filter";
import libraryStyles from "./library-workflow.module.css";
import styles from "./operator.module.css";

type Question = SurveyDefinitionRequest["questions"][number];
type EditorOption = {
  readonly key: string;
  readonly label: string;
  readonly optionId?: string;
};
type EditorQuestion = Omit<Question, "options"> & {
  readonly key: string;
  readonly options?: readonly EditorOption[];
};
type EditorDefinition = {
  readonly teachingGroupId: string;
  readonly defaultParticipationMode:
    | "identified"
    | "pseudonymous"
    | "anonymous";
  readonly title: string;
  readonly questions: readonly EditorQuestion[];
};
type FieldError = { readonly fieldId: string; readonly key: MessageKey };
type DraftRecovery = { id: string; command: SurveyDraftCommand };

const questionTypes: readonly Question["type"][] = [
  "single_choice",
  "multiple_choice",
  "scale",
  "ranking",
  "free_text",
];

export function SurveyTemplateBuilder({
  courseId,
  accountId,
  refreshVersion = 0,
  appliedTemplateIds = [],
  onLibraryChange,
  exitPulseMode = false,
  replacingExitPulse = false,
  onSelectionChange,
  onApply,
  onRetryApplication,
  applyScope = courseId,
  needsRecovery = false,
  applyBlockedReason,
  currentClassTitle,
  currentClassSessionId,
  onViewClass,
  onDirty,
  onTargetLockChange,
  targetSelector,
}: {
  readonly exitPulseMode?: boolean;
  readonly replacingExitPulse?: boolean;
  readonly accountId: string;
  readonly refreshVersion?: number;
  readonly appliedTemplateIds?: readonly string[];
  readonly targetSelector?: ReactNode;
  readonly onApply?: (definition: SurveyDefinition) => Promise<unknown>;
  readonly onRetryApplication?: (() => Promise<string | undefined>) | undefined;
  readonly applyScope?: string;
  readonly needsRecovery?: boolean;
  readonly applyBlockedReason?: string | undefined;
  readonly currentClassTitle?: string | undefined;
  readonly currentClassSessionId?: string | undefined;
  readonly onViewClass?: ((classSessionId: string) => void) | undefined;
  readonly onDirty?: ((dirty: boolean) => void) | undefined;
  readonly onTargetLockChange?: ((locked: boolean) => void) | undefined;
  readonly courseId: string;
  readonly onLibraryChange: () => void;
  readonly onSelectionChange: (
    definition: SurveyDefinition | undefined,
  ) => void;
}) {
  const writeLease = useSessionWriteLease();

  const { t, locale, formatDateTime } = useI18n();
  const [defaultLocked, setDefaultLocked] = useState(false);
  const [pulseSelectionError, setPulseSelectionError] = useState(false);
  const [category, setCategory] = useState<SurveyLibraryCategory>("unused");
  const archived = category === "archived";
  const [referencesFresh, setReferencesFresh] = useState(false);
  const [listFailed, setListFailed] = useState(false);
  const [groupFilter, setGroupFilter] = useState("all");
  const grouping = useLibraryArchiveGroups(courseId);
  const [templates, setTemplates] = useState<readonly SurveyDefinition[]>([]);
  const [selected, setSelected] = useState<SurveyDefinition>();
  const initialQuestionKey = useId();
  const [editor, setEditor] = useState<EditorDefinition>(() =>
    blankEditor(initialQuestionKey),
  );
  const zh = locale === "zh-CN";
  const [editorOpen, setEditorOpen] = useState(false);
  const [search, setSearch] = useState("");
  // Preview never replaces the editor or its backup: an unfinished draft can
  // be resumed after inspecting another library resource.
  const [previewDefinition, setPreviewDefinition] =
    useState<SurveyDefinition>();
  const previewTrigger = useRef<HTMLButtonElement | null>(null);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const [drafts, setDrafts] = useState<readonly SurveyDraft[]>([]);
  const [savedDraft, setSavedDraft] = useState<SurveyDraft>();
  const draftId = useRef<string>(crypto.randomUUID());
  const [draftNotice, setDraftNotice] = useState("");
  const [draftError, setDraftError] = useState(false);
  const [draftRecovery, setDraftRecovery] = useState<{
    id: string;
    command: SurveyDraftCommand;
  }>();
  const draftLock = useRef(false);
  const draftScope = `survey-draft:v1:${accountId}:${courseId}:`;
  const backupKey = `survey-editor:v1:${accountId}:${courseId}`;
  const [editorRestored, setEditorRestored] = useState(false);
  const [duplicateRequest, setDuplicateRequest] =
    useState<readonly SurveyDefinition[]>();
  const [pendingSelection, setPendingSelection] = useState<string | null>(null);
  const editingArchived = Boolean(selected?.archived_at);
  const dirty =
    comparableContent(requestFromEditor(editor)) !==
    comparableContent(
      savedDraft?.content ??
        requestFromEditor(
          selected ? editorFromDefinition(selected) : blankEditor(),
        ),
    );
  useEffect(() => {
    if (previewDefinition)
      detailHeading.current?.focus({ preventScroll: true });
    else if (editorOpen)
      document.getElementById("template-title")?.focus({ preventScroll: true });
  }, [editorOpen, previewDefinition]);
  const refreshDrafts = useCallback(async () => {
    try {
      const result = await listSurveyDrafts(courseId, clientOptions);
      if (batchMounted.current) setDrafts(result.drafts);
    } catch {
      if (batchMounted.current) {
        setDraftError(true);
        setDraftNotice(
          zh ? "无法读取草稿，请重试。" : "Could not load drafts. Retry.",
        );
      }
    }
  }, [courseId, zh]);
  function loadDraft(id: string) {
    const draft = drafts.find((item) => item.draft_id === id);
    if (!draft) return;
    selectionGeneration.current++;
    draftId.current = id;
    setSavedDraft(draft);
    setSelected(undefined);
    setEditor(editorFromRequest(draft.content));
    setEditorOpen(true);
    setMessage(undefined);
    setDraftNotice("");
    onSelectionChange(undefined);
  }
  function switchEditor(id: string) {
    if (id.startsWith("draft:")) loadDraft(id.slice(6));
    else if (id) void selectTemplate(id);
    else newTemplate();
  }
  function requestSelection(id: string) {
    if (busy || draftRecovery || libraryRecovery || needsRecovery) return;
    setPreviewDefinition(undefined);
    if (id === selected?.survey_definition_id) {
      setEditorOpen(true);
      return;
    }
    if (dirty) {
      setPendingSelection(id);
      return;
    }
    switchEditor(id);
  }
  const [copyTitle, setCopyTitle] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<SurveyDefinition>();
  const [localBusy, setBusy] = useState(false);
  const busy = localBusy || defaultLocked;
  const [storageUnavailable, setStorageUnavailable] = useState(false);
  const [libraryRecovery, setLibraryRecovery] = useState<LibraryOperation>();
  const libraryRecoveryKey = `survey-library-recovery:v1:${accountId}:${courseId}`;
  function operationKey(operation: LibraryOperation) {
    return `ct-s05.operator.v1:${accountId}:${operation.kind === "archive" ? `libraryArchive:template:${operation.id}` : `survey-definition:${operation.id}:${operation.kind}`}`;
  }
  useEffect(() => {
    try {
      const operation = JSON.parse(
        sessionStorage.getItem(libraryRecoveryKey) ?? "null",
      ) as LibraryOperation | null;
      if (
        !operation ||
        typeof operation.id !== "string" ||
        !["archive", "copy", "delete"].includes(operation.kind)
      )
        return;
      const hasStoredRecord = readStoredIdempotentCommands(
        operationKey(operation),
      ).some(
        (item) =>
          item.storageKey === operationKey(operation) &&
          item.ownerAccount === accountId,
      );
      // Metadata survives an unavailable/missing command record. It cannot
      // authorize a replacement: the actual retry requires the original key.
      setLibraryRecovery(operation);
      if (!hasStoredRecord) setStorageUnavailable(true);
    } catch {
      /* Keep malformed metadata from creating a replacement command. */
    }
  }, [libraryRecoveryKey, accountId]);
  const [listLoading, setListLoading] = useState(true);
  const [selectionLoading, setSelectionLoading] = useState(false);
  const [message, setMessage] = useState<MessageKey>();
  const [errors, setErrors] = useState<readonly FieldError[]>([]);
  const listGeneration = useRef(0);
  const selectionGeneration = useRef(0);
  const errorSummary = useRef<HTMLElement>(null);
  const applying = useRef(false);
  const [batchSelection, setBatchSelection] = useState<string[]>([]);
  const [batchResults, setBatchResults] = useState<
    Record<string, "added" | "failed">
  >({});
  const [applicationReceipt, setApplicationReceipt] = useState<{
    classSessionId: string;
    title: string;
    resources: string[];
  }>();
  useEffect(() => {
    onDirty?.(
      dirty || busy || defaultLocked || !!draftRecovery || !!libraryRecovery,
    );
  }, [dirty, busy, defaultLocked, draftRecovery, libraryRecovery, onDirty]);
  useEffect(() => {
    onTargetLockChange?.(
      busy ||
        defaultLocked ||
        needsRecovery ||
        !!draftRecovery ||
        !!libraryRecovery,
    );
    return () => onTargetLockChange?.(false);
  }, [
    busy,
    defaultLocked,
    needsRecovery,
    draftRecovery,
    libraryRecovery,
    onTargetLockChange,
  ]);
  const batchContext = useRef({ scope: applyScope, onApply });
  batchContext.current = { scope: applyScope, onApply };
  const batchMounted = useRef(true);
  const batchGeneration = useRef(0);
  useEffect(() => {
    batchMounted.current = true;
    return () => {
      batchMounted.current = false;
    };
  }, []);
  useEffect(() => {
    batchGeneration.current++;
    setBatchSelection([]);
    setBatchResults({});
    setDuplicateRequest(undefined);
    setApplicationReceipt(undefined);
    return () => {
      batchGeneration.current++;
    };
  }, [applyScope]);
  const [focusLibraryAfterChange, setFocusLibraryAfterChange] = useState(false);
  useEffect(() => {
    if (!focusLibraryAfterChange || busy || listLoading || selectionLoading)
      return;
    const frame = requestAnimationFrame(() => {
      document.getElementById("template-search")?.focus();
      setFocusLibraryAfterChange(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [focusLibraryAfterChange, busy, listLoading, selectionLoading]);

  useEffect(() => {
    setGroupFilter("all");
    setCategory("unused");
  }, [courseId]);

  useEffect(() => {
    if (errors.length) errorSummary.current?.focus();
  }, [errors]);

  const refreshList = useCallback(async () => {
    const generation = ++listGeneration.current;
    setListLoading(true);
    setBatchSelection([]);
    setReferencesFresh(false);
    setListFailed(false);
    try {
      const [current, archivedResult] = await Promise.all([
        listSurveyTemplates(courseId),
        listSurveyTemplates(courseId, true),
      ]);
      if (generation !== listGeneration.current) return;
      const byId = new Map<string, SurveyDefinition>();
      for (const definition of [
        ...current.surveys,
        ...archivedResult.surveys,
      ]) {
        if (definition.preset_kind !== null) continue;
        const previous = byId.get(definition.survey_definition_id);
        // Separate reads may straddle an archive change. Do not double-count
        // the resource or publish a contradictory usage snapshot.
        if (
          previous &&
          (previous.version !== definition.version ||
            previous.archived_at !== definition.archived_at ||
            JSON.stringify(previous.used_in_sessions) !==
              JSON.stringify(definition.used_in_sessions))
        )
          throw new Error("Questionnaire library changed during refresh");
        byId.set(definition.survey_definition_id, definition);
      }
      setTemplates([...byId.values()]);
      setReferencesFresh(true);
      setMessage((current) =>
        current === "operator.template.loadFailure" ? undefined : current,
      );
    } catch {
      if (generation !== listGeneration.current) return;
      setListFailed(true);
      setMessage("operator.template.loadFailure");
    } finally {
      if (generation === listGeneration.current) setListLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    listGeneration.current += 1;
    selectionGeneration.current += 1;
    setBusy(false);
    setListLoading(false);
    setSelectionLoading(false);
    onSelectionChange(undefined);
    setTemplates([]);
    setSelected(undefined);
    setEditor(blankEditor());
    setCopyTitle("");
    setDeleteTarget(undefined);
    setMessage(undefined);
    setErrors([]);
    setEditorOpen(false);
    setPreviewDefinition(undefined);
    setReferencesFresh(false);
    setListFailed(false);
    try {
      const backup = JSON.parse(
        sessionStorage.getItem(backupKey) ?? "null",
      ) as {
        editor?: EditorDefinition;
        selected?: SurveyDefinition;
        draft?: SurveyDraft;
        draftId?: string;
        recovery?: DraftRecovery;
      } | null;
      if (
        backup?.editor &&
        Array.isArray(backup.editor.questions) &&
        typeof backup.editor.title === "string"
      ) {
        setEditor(backup.editor);
        setEditorOpen(
          comparableContent(requestFromEditor(backup.editor)) !==
            comparableContent(requestFromEditor(blankEditor())) ||
            !!backup.selected ||
            !!backup.draft,
        );
        setSelected(
          backup.selected?.course_id === courseId ? backup.selected : undefined,
        );
        setSavedDraft(
          backup.draft?.course_id === courseId ? backup.draft : undefined,
        );
        if (backup.draftId) draftId.current = backup.draftId;
      }
      const restored = backup?.recovery;
      if (
        restored &&
        typeof restored.id === "string" &&
        (restored.command?.action === "save" ||
          restored.command?.action === "complete") &&
        typeof restored.command.content?.title === "string" &&
        Array.isArray(restored.command.content.questions)
      ) {
        draftId.current = restored.id;
        setDraftRecovery(restored);
        setEditor(editorFromRequest(restored.command.content));
        setEditorOpen(true);
      }
      const pending = readStoredIdempotentCommands(draftScope)[0];
      if (pending) {
        const command = pending.payload as SurveyDraftCommand;
        const id = pending.storageKey.slice(draftScope.length);
        if (
          (command.action === "save" || command.action === "complete") &&
          command.content
        ) {
          draftId.current = id;
          setEditor(editorFromRequest(command.content));
          setDraftRecovery({ id, command });
          setEditorOpen(true);
        }
      }
    } catch {
      /* A corrupt browser backup does not replace a server draft. */
    }
    setEditorRestored(true);
  }, [courseId, onSelectionChange, backupKey, draftScope]);

  useEffect(() => {
    void refreshDrafts();
  }, [refreshDrafts, editorOpen]);
  useEffect(() => {
    if (!editorRestored) return;
    try {
      sessionStorage.setItem(
        backupKey,
        JSON.stringify({
          editor,
          selected,
          draft: savedDraft,
          draftId: draftId.current,
          recovery: draftRecovery,
        }),
      );
    } catch {}
  }, [backupKey, editorRestored, editor, selected, savedDraft, draftRecovery]);
  useEffect(() => {
    if (!dirty && !draftRecovery) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, draftRecovery]);

  const appliedReferenceKey = [...appliedTemplateIds].sort().join(",");
  useEffect(() => {
    // Classroom-copy removal and target changes invalidate usage information.
    void refreshList();
  }, [refreshList, appliedReferenceKey, currentClassSessionId, refreshVersion]);
  const libraryView = filterSurveyLibrary(templates, {
    search,
    group: groupFilter,
    category,
    referencesFresh,
  });
  function changeCategory(next: SurveyLibraryCategory) {
    setCategory(next);
    setBatchSelection([]);
  }
  function openPreview(
    definition: SurveyDefinition,
    trigger: HTMLButtonElement,
  ) {
    if (busy || draftRecovery || libraryRecovery || needsRecovery) return;
    previewTrigger.current = trigger;
    setEditorOpen(false);
    setPreviewDefinition(definition);
  }
  function returnToLibrary() {
    setEditorOpen(false);
    setPreviewDefinition(undefined);
    requestAnimationFrame(() => {
      if (previewTrigger.current?.isConnected) previewTrigger.current.focus();
      else document.getElementById("template-search")?.focus();
      previewTrigger.current = null;
    });
  }

  async function selectTemplate(surveyDefinitionId: string) {
    const generation = ++selectionGeneration.current;
    setEditorOpen(true);
    setSelectionLoading(true);
    setMessage(undefined);
    setErrors([]);
    try {
      const definition = await loadSurveyDefinition(
        courseId,
        surveyDefinitionId,
      );
      if (generation !== selectionGeneration.current) return;
      applyCanonical(definition);
    } catch {
      if (generation !== selectionGeneration.current) return;
      setMessage("operator.template.loadFailure");
    } finally {
      if (generation === selectionGeneration.current)
        setSelectionLoading(false);
    }
  }

  function newTemplate() {
    draftId.current = crypto.randomUUID();
    setSavedDraft(undefined);
    setDraftNotice("");
    setEditorOpen(true);
    selectionGeneration.current += 1;
    setSelectionLoading(false);
    onSelectionChange(undefined);
    setSelected(undefined);
    setEditor(blankEditor());
    setCopyTitle("");
    setMessage(undefined);
    setErrors([]);
    requestAnimationFrame(() =>
      document.getElementById("template-title")?.focus(),
    );
  }

  function applyCanonical(definition: SurveyDefinition) {
    if (definition.course_id !== courseId) {
      onSelectionChange(undefined);
      setMessage("operator.template.loadFailure");
      return;
    }
    draftId.current = crypto.randomUUID();
    setSavedDraft(undefined);
    setDraftNotice("");
    setSelected(definition);
    setEditor(editorFromDefinition(definition));
    setCopyTitle("");
    onSelectionChange(definition.archived_at === null ? definition : undefined);
  }

  function validate(copy = false): readonly FieldError[] {
    const next: FieldError[] = [];
    const title = copy ? copyTitle.trim() : editor.title.trim();
    if (!title || title.length > 256)
      next.push({
        fieldId: copy ? "template-copy-title" : "template-title",
        key: "operator.template.titleRequired",
      });
    if (!copy && editor.questions.length === 0)
      next.push({
        fieldId: "template-add-question",
        key: "operator.template.questionRequired",
      });
    if (!copy) {
      editor.questions.forEach((question, questionIndex) => {
        if (!question.prompt.trim())
          next.push({
            fieldId: `template-question-${question.key}-prompt`,
            key: "operator.template.promptRequired",
          });
        question.options?.forEach((option) => {
          if (!option.label.trim())
            next.push({
              fieldId: `template-question-${question.key}-option-${option.key}`,
              key: "operator.template.optionRequired",
            });
        });
        void questionIndex;
      });
    }
    return next;
  }

  async function save(complete = true, recovery = draftRecovery) {
    if (draftLock.current || busy || selectionLoading || libraryRecovery)
      return;
    if (complete && !recovery) {
      const validation = validate();
      if (validation.length) {
        setErrors(validation);
        return;
      }
    }
    const command: SurveyDraftCommand = recovery?.command ?? {
      action: complete ? "complete" : "save",
      expected_version: savedDraft?.version ?? 0,
      content: {
        ...requestFromEditor(editor),
        teaching_group_id: editor.teachingGroupId || null,
        default_participation_mode: editor.defaultParticipationMode,
      } as SurveyDraftContent,
      source_definition_id:
        savedDraft?.source_definition_id ??
        selected?.survey_definition_id ??
        null,
      source_version: savedDraft?.source_version ?? selected?.version ?? null,
    };
    const id = recovery?.id ?? draftId.current;
    draftLock.current = true;
    setStorageUnavailable(false);
    setBusy(true);
    setMessage(undefined);
    setDraftNotice("");
    setErrors([]);
    const generation = ++selectionGeneration.current;
    let dispatched = false;
    try {
      const result = await runStoredIdempotentCommand(
        writeLease,
        `${draftScope}${id}`,
        command,
        (csrf, key) => {
          dispatched = true;
          return changeSurveyDraft(
            courseId,
            id,
            command,
            csrf,
            key,
            clientOptions,
          );
        },
        () => listSurveyDrafts(courseId, clientOptions),
        { requireRecoveryStorage: true, requireExistingRecord: !!recovery },
      );
      if (generation !== selectionGeneration.current) return;
      setDraftRecovery(undefined);
      setDraftError(false);
      if (result.completed_definition) {
        const canonical = result.completed_definition;
        applyCanonical(canonical);
        setTemplates((current) => replaceTemplate(current, canonical));
        setDrafts((current) => current.filter((item) => item.draft_id !== id));
        onLibraryChange();
        setMessage("operator.template.saved");
        await refreshList();
      } else {
        setSavedDraft(result);
        setDrafts((current) => [
          result,
          ...current.filter((item) => item.draft_id !== id),
        ]);
        setDraftNotice(
          zh
            ? "草稿已保存。完成问卷后可在问卷库中使用。"
            : "Draft saved. Complete the questionnaire to use it from the library.",
        );
      }
    } catch (error) {
      if (generation !== selectionGeneration.current) return;
      const pending = readStoredIdempotentCommands(`${draftScope}${id}`).find(
        (item) =>
          item.storageKey === `${draftScope}${id}` &&
          item.ownerAccount === accountId,
      );
      const retained = retainSurveyRecovery({
        error,
        hasStoredRecord: !!pending,
        recovering: !!recovery,
        dispatched,
      });
      setStorageUnavailable(
        error instanceof RecoveryStorageUnavailableError ||
          (retained && !pending),
      );
      setDraftRecovery(
        retained
          ? {
              id,
              command:
                (pending?.payload as SurveyDraftCommand | undefined) ?? command,
            }
          : undefined,
      );
      setDraftError(true);
      setDraftNotice(
        error instanceof ApiClientError && error.code === "stale_version"
          ? zh
            ? "服务器版本已变化，输入已保留。可先保存为另一份草稿，再重新打开最新版本。"
            : "The server version changed. Your input is preserved. Save a separate draft before opening the latest version."
          : zh
            ? "未能确认保存，请重试。编辑内容已保留。"
            : "Save could not be confirmed. Retry; your input is preserved.",
      );
      if (
        error instanceof ApiClientError &&
        error.code === "survey_definition_title_conflict"
      )
        setErrors([
          { fieldId: "template-title", key: "operator.template.titleConflict" },
        ]);
    } finally {
      draftLock.current = false;
      if (generation === selectionGeneration.current) setBusy(false);
    }
  }

  async function applyBatch(
    definitions: readonly SurveyDefinition[],
    allowDuplicate = false,
  ) {
    if (
      !batchMounted.current ||
      !onApply ||
      busy ||
      applying.current ||
      applyBlockedReason ||
      needsRecovery ||
      libraryRecovery
    )
      return;
    setPulseSelectionError(false);
    if (exitPulseMode && definitions.length !== 1) {
      setPulseSelectionError(true);
      return;
    }
    if (exitPulseMode && replacingExitPulse && !allowDuplicate) {
      setDuplicateRequest(definitions);
      return;
    }
    if (
      !allowDuplicate &&
      definitions.some(
        (item) =>
          appliedTemplateIds.includes(item.survey_definition_id) ||
          batchResults[item.survey_definition_id] === "added",
      )
    ) {
      setDuplicateRequest(definitions);
      return;
    }
    const scope = applyScope;
    const targetId = currentClassSessionId;
    const targetTitle = currentClassTitle;
    const apply = onApply;
    const added: string[] = [];
    const generation = batchGeneration.current;
    const current = () =>
      batchMounted.current &&
      batchContext.current.scope === scope &&
      batchGeneration.current === generation;
    applying.current = true;
    setStorageUnavailable(false);
    setBusy(true);
    setMessage(undefined);
    try {
      for (const definition of definitions) {
        if (!current()) break;
        if (definition.archived_at !== null) break;
        const id = definition.survey_definition_id;
        if (!allowDuplicate && batchResults[id] === "added") continue;
        try {
          await apply(definition);
          if (!current()) break;
          added.push(definition.title);
          if (targetId && targetTitle)
            setApplicationReceipt({
              classSessionId: targetId,
              title: targetTitle,
              resources: [...added],
            });
          setBatchResults((previous) => ({ ...previous, [id]: "added" }));
          setBatchSelection((previous) =>
            previous.filter((item) => item !== id),
          );
        } catch (error) {
          if (!current()) break;
          setStorageUnavailable(
            error instanceof RecoveryStorageUnavailableError,
          );
          setBatchResults((previous) => ({ ...previous, [id]: "failed" }));
          setMessage("operator.template.applyFailure");
          break;
        }
      }
    } finally {
      if (current()) await refreshList();
      applying.current = false;
      if (batchMounted.current) setBusy(false);
    }
  }
  async function retryApplication() {
    if (
      !onRetryApplication ||
      busy ||
      applying.current ||
      !batchMounted.current
    )
      return;
    const scope = applyScope;
    const generation = batchGeneration.current;
    const current = () =>
      batchMounted.current &&
      batchContext.current.scope === scope &&
      batchGeneration.current === generation;
    applying.current = true;
    setStorageUnavailable(false);
    setBusy(true);
    setMessage(undefined);
    try {
      const id = await onRetryApplication();
      if (!current()) return;
      if (id) {
        const template = templates.find(
          (item) => item.survey_definition_id === id,
        );
        if (currentClassSessionId && currentClassTitle)
          setApplicationReceipt({
            classSessionId: currentClassSessionId,
            title: currentClassTitle,
            resources: [template?.title ?? (zh ? "问卷" : "Questionnaire")],
          });
        setBatchResults((previous) => ({ ...previous, [id]: "added" }));
        setBatchSelection((previous) => previous.filter((item) => item !== id));
      }
    } catch {
      if (current()) setMessage("operator.template.applyFailure");
    } finally {
      if (current()) await refreshList();
      applying.current = false;
      if (batchMounted.current) setBusy(false);
    }
  }
  async function applyToClassroom(definition = selected) {
    if (definition) await applyBatch([definition]);
  }

  async function executeLibraryOperation(operation: LibraryOperation) {
    if (
      busy ||
      draftRecovery ||
      needsRecovery ||
      (libraryRecovery &&
        JSON.stringify(libraryRecovery) !== JSON.stringify(operation))
    )
      return;
    const recovering = !!libraryRecovery;
    let dispatched = false;
    setBusy(true);
    setStorageUnavailable(false);
    onTargetLockChange?.(true);
    setMessage(undefined);
    setErrors([]);
    try {
      sessionStorage.setItem(libraryRecoveryKey, JSON.stringify(operation));
    } catch {
      /* The authoritative stored command still protects retry. */
    }
    try {
      const result = await runStoredIdempotentCommand<unknown>(
        writeLease,
        operationKey(operation),
        surveyLibraryOperationPayload(operation),
        (csrf, key) => {
          dispatched = true;
          if (operation.kind === "copy")
            return copySurveyDefinition(
              courseId,
              operation.id,
              {
                destination_title: operation.title,
                source_expected_version: operation.version,
              },
              csrf,
              key,
              clientOptions,
            );
          if (operation.kind === "archive")
            return libraryArchiveSetTemplate(
              courseId,
              operation.id,
              operation.archived,
              csrf,
              key,
              clientOptions,
            );
          return deleteSurveyDefinition(
            courseId,
            operation.id,
            {
              confirmed: true,
              expected_version: operation.version,
            },
            csrf,
            key,
            clientOptions,
          );
        },
        () =>
          operation.kind === "archive"
            ? Promise.all([
                listSurveyTemplates(courseId),
                listSurveyTemplates(courseId, true),
              ])
            : listSurveyTemplates(courseId),
        { requireRecoveryStorage: true, requireExistingRecord: recovering },
      );
      if (operation.kind === "copy") {
        const canonical = result as SurveyDefinition;
        applyCanonical(canonical);
        setTemplates((current) => replaceTemplate(current, canonical));
        setMessage("operator.template.copied");
      } else if (operation.kind === "archive") {
        const canonical = result as SurveyDefinition;
        if (selected?.survey_definition_id === operation.id) {
          setSelected(canonical);
          setEditorOpen(false);
        }
        setMessage(
          operation.archived
            ? "libraryArchive.archivedSuccess"
            : "libraryArchive.restored",
        );
      } else {
        setTemplates((current) =>
          current.filter((item) => item.survey_definition_id !== operation.id),
        );
        if (selected?.survey_definition_id === operation.id) {
          setSelected(undefined);
          setEditor(blankEditor());
          setCopyTitle("");
          setEditorOpen(false);
          onSelectionChange(undefined);
        }
        setPreviewDefinition((current) =>
          current?.survey_definition_id === operation.id ? undefined : current,
        );
        setMessage("operator.template.deleted");
      }
      setLibraryRecovery(undefined);
      try {
        sessionStorage.removeItem(libraryRecoveryKey);
      } catch {}
      setDeleteTarget(undefined);
      onLibraryChange();
      await refreshList();
      if (operation.kind !== "copy") setFocusLibraryAfterChange(true);
    } catch (error) {
      const pending = readStoredIdempotentCommands(
        operationKey(operation),
      ).find(
        (item) =>
          item.storageKey === operationKey(operation) &&
          item.ownerAccount === accountId,
      );
      const unresolved = retainSurveyRecovery({
        error,
        hasStoredRecord: !!pending,
        recovering,
        dispatched,
      });
      setStorageUnavailable(
        error instanceof RecoveryStorageUnavailableError ||
          (unresolved && !pending),
      );
      const original = pending
        ? (originalSurveyLibraryOperation(operation, pending.payload) ??
          operation)
        : operation;
      setLibraryRecovery(unresolved ? original : undefined);
      if (unresolved) {
        try {
          sessionStorage.setItem(libraryRecoveryKey, JSON.stringify(original));
        } catch {}
      } else {
        try {
          sessionStorage.removeItem(libraryRecoveryKey);
        } catch {}
      }
      setDeleteTarget(undefined);
      if (operation.kind === "copy")
        await recoverFromCommandError(error, operation.id, true);
      else
        setMessage(
          error instanceof ApiClientError &&
            error.code === "survey_definition_in_use"
            ? "operator.template.inUse"
            : error instanceof ApiClientError && error.code === "stale_version"
              ? "operator.template.stale"
              : "libraryArchive.failed",
        );
    } finally {
      if (batchMounted.current) setBusy(false);
    }
  }
  async function copy() {
    if (!selected || dirty || libraryRecovery) return;
    const validation = validate(true);
    if (validation.length) {
      setErrors(validation);
      return;
    }
    await executeLibraryOperation({
      kind: "copy",
      id: selected.survey_definition_id,
      title: copyTitle.trim(),
      version: selected.version,
    });
  }
  async function archiveFromLibrary(template: SurveyDefinition) {
    if (
      busy ||
      libraryRecovery ||
      (dirty &&
        selected?.survey_definition_id === template.survey_definition_id)
    )
      return;
    if (
      !libraryLifecycleConfirmation(
        template.archived_at ? "restore" : "archive",
        template.title,
        zh,
      )
    )
      return;
    await executeLibraryOperation({
      kind: "archive",
      id: template.survey_definition_id,
      archived: !template.archived_at,
    });
  }
  async function changeArchive() {
    if (selected && !dirty) await archiveFromLibrary(selected);
  }
  async function remove() {
    if (deleteTarget && !libraryRecovery)
      await executeLibraryOperation({
        kind: "delete",
        id: deleteTarget.survey_definition_id,
        version: deleteTarget.version,
      });
  }

  async function recoverFromCommandError(
    error: unknown,
    selectedId?: string,
    copying = false,
  ) {
    if (
      error instanceof ApiClientError &&
      error.code === "survey_definition_title_conflict"
    ) {
      setErrors([
        {
          fieldId: copying ? "template-copy-title" : "template-title",
          key: "operator.template.titleConflict",
        },
      ]);
      return;
    }
    if (
      error instanceof ApiClientError &&
      error.code === "stale_version" &&
      selectedId
    ) {
      setMessage("operator.template.stale");
      setBusy(false);
      // Preserve current input; explicit selection handles replacing it.
      return;
    }
    setMessage("operator.template.loadFailure");
  }

  function updateQuestion(key: string, next: EditorQuestion) {
    setEditor((current) => ({
      ...current,
      questions: current.questions.map((question) =>
        question.key === key ? next : question,
      ),
    }));
  }

  const successfulMessage =
    message === "operator.template.saved" ||
    message === "operator.template.copied" ||
    message === "operator.template.deleted" ||
    message === "libraryArchive.archivedSuccess" ||
    message === "libraryArchive.restored";

  return (
    <section
      className={libraryStyles.library}
      aria-labelledby="operator-template-heading"
    >
      <ExitPulseDefaultSetting
        courseId={courseId}
        accountId={accountId}
        refreshVersion={refreshVersion}
        disabled={
          localBusy || needsRecovery || !!draftRecovery || !!libraryRecovery
        }
        onLock={setDefaultLocked}
      />
      {pulseSelectionError ? (
        <Notice tone="warning" announce>
          {zh
            ? "Exit Pulse 每堂只有一份，请每次选择一份问卷。"
            : "Each class has one Exit Pulse. Select one questionnaire at a time."}
        </Notice>
      ) : null}
      <header className={libraryStyles.heading}>
        <div>
          <h2 id="operator-template-heading" tabIndex={-1}>
            {zh ? "问卷库" : "Questionnaire library"}
          </h2>
          <p className={libraryStyles.introduction}>
            {zh
              ? "管理问卷模板，添加独立副本到当前课堂。"
              : "Manage questionnaire templates and add independent copies to the current classroom."}
          </p>
        </div>
        {editorOpen || previewDefinition ? (
          <Button
            variant="secondary"
            disabled={busy || !!draftRecovery || !!libraryRecovery}
            onClick={returnToLibrary}
          >
            {zh ? "返回问卷库" : "Back to questionnaire library"}
          </Button>
        ) : (
          <div className={libraryStyles.headingActions}>
            {dirty || selected || savedDraft ? (
              <Button
                variant="secondary"
                disabled={busy || !!draftRecovery || !!libraryRecovery}
                onClick={() => {
                  setPreviewDefinition(undefined);
                  setEditorOpen(true);
                }}
              >
                {zh ? "继续编辑" : "Continue editing"}
              </Button>
            ) : null}
            <Button
              variant="secondary"
              disabled={busy || listLoading}
              onClick={() => void refreshList()}
            >
              {zh ? "刷新" : "Refresh"}
            </Button>
            <Button
              disabled={
                busy || !!draftRecovery || needsRecovery || !!libraryRecovery
              }
              onClick={() => requestSelection("")}
            >
              {zh ? "新建问卷" : "New questionnaire"}
            </Button>
          </div>
        )}
      </header>
      <div
        className={`${styles.templateEditor} ${styles.templateLibraryWorkspace}`}
        aria-busy={busy || listLoading || selectionLoading}
      >
        {storageUnavailable ? (
          <Notice tone="error" announce>
            {zh
              ? draftRecovery || libraryRecovery
                ? "原操作结果仍未确认，恢复记录暂不可用。请恢复浏览器会话存储后重试原操作；不会创建新请求。"
                : "无法保存恢复记录，本次操作尚未发送。请允许浏览器会话存储后重试。"
              : draftRecovery || libraryRecovery
                ? "The original result is unconfirmed and its recovery record is unavailable. Restore session storage and retry the original action; no replacement request will be created."
                : "The recovery record could not be saved. Nothing was sent. Allow browser session storage and retry."}
          </Notice>
        ) : null}
        {libraryRecovery ? (
          <Notice tone="warning" announce>
            <p>
              {zh
                ? "有一次库操作尚未确认，请先恢复原请求。"
                : "A library operation is unconfirmed. Recover the original request first."}
            </p>
            <Button
              disabled={busy}
              onClick={() => void executeLibraryOperation(libraryRecovery)}
            >
              {zh ? "重试原操作" : "Retry original operation"}
            </Button>
          </Notice>
        ) : null}
        {message && successfulMessage ? (
          <Notice transient announce tone="success">
            {t(message)}
          </Notice>
        ) : null}
        {message && !successfulMessage && !editorOpen && !previewDefinition ? (
          <Notice
            announce
            tone={message === "operator.template.stale" ? "warning" : "error"}
          >
            {message === "operator.template.inUse"
              ? zh
                ? "无法删除：历史课堂仍直接依赖这份模板。保留归档即可；不会删除课堂活动、答卷或结果。"
                : "Cannot delete: a historical classroom still directly depends on this template. Keep it archived; classroom activities, responses and results are preserved."
              : t(message)}
          </Notice>
        ) : null}
        <section
          hidden={editorOpen || !!previewDefinition}
          aria-label={zh ? "问卷库" : "Questionnaire library"}
          className={styles.surveyWorkspace}
        >
          {targetSelector}
          {applicationReceipt ? (
            <LibraryResultNotice
              message={
                zh
                  ? `已将「${applicationReceipt.resources.join("」、「")}」加入「${applicationReceipt.title}」。`
                  : `Added “${applicationReceipt.resources.join("”, “")}” to “${applicationReceipt.title}”.`
              }
              onView={
                onViewClass
                  ? () => onViewClass(applicationReceipt.classSessionId)
                  : undefined
              }
            />
          ) : null}
          <div className={libraryStyles.toolbar}>
            <div className={libraryStyles.search}>
              <label htmlFor="template-search">
                {zh ? "搜索问卷" : "Search questionnaires"}
              </label>
              <input
                id="template-search"
                type="search"
                placeholder={
                  zh ? "搜索问卷名称" : "Search questionnaire titles"
                }
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setBatchSelection([]);
                }}
              />
            </div>
            <nav
              className={styles.surveyUsageTabs}
              aria-label={zh ? "问卷分类" : "Questionnaire categories"}
            >
              {(["unused", "used", "archived"] as const).map((value) => (
                <Button
                  key={value}
                  variant="secondary"
                  aria-pressed={category === value}
                  disabled={
                    busy ||
                    !!draftRecovery ||
                    !!libraryRecovery ||
                    needsRecovery
                  }
                  onClick={() => changeCategory(value)}
                >
                  {value === "unused"
                    ? zh
                      ? "未被课堂使用"
                      : "Not used in class"
                    : value === "used"
                      ? zh
                        ? "已被课堂使用"
                        : "Used in class"
                      : zh
                        ? "已归档"
                        : "Archived"}{" "}
                  {!referencesFresh && value !== "archived"
                    ? "…"
                    : libraryView.counts[value]}
                </Button>
              ))}
            </nav>
            <div className={libraryStyles.group}>
              <LibraryArchiveGroupSelect
                id="library-archive-template-filter"
                filter
                groups={grouping.groups}
                disabled={busy || grouping.state !== "ready"}
                value={groupFilter}
                onChange={(value) => {
                  setGroupFilter(value);
                  setBatchSelection([]);
                }}
              />
            </div>
            {onApply && !archived ? (
              <div className={libraryStyles.selection}>
                <span>
                  {zh
                    ? `已选 ${batchSelection.length} 份`
                    : `${batchSelection.length} selected`}
                </span>
                <Button
                  disabled={
                    busy ||
                    selectionLoading ||
                    listLoading ||
                    !!applyBlockedReason ||
                    needsRecovery ||
                    batchSelection.length === 0
                  }
                  onClick={() =>
                    void applyBatch(
                      libraryView.visible.filter((item) =>
                        batchSelection.includes(item.survey_definition_id),
                      ),
                    )
                  }
                >
                  {zh
                    ? `加入已选问卷（${batchSelection.length}）`
                    : `Add selected questionnaires (${batchSelection.length})`}
                </Button>
                <Button
                  variant="quiet"
                  disabled={busy || !batchSelection.length}
                  onClick={() => setBatchSelection([])}
                >
                  {zh ? "清除选择" : "Clear selection"}
                </Button>
              </div>
            ) : null}
            <span className={libraryStyles.spacer} />
            <span className={libraryStyles.count}>
              {!referencesFresh && !archived
                ? zh
                  ? "数量待确认"
                  : "Count pending"
                : zh
                  ? `共 ${libraryView.visible.length} 份问卷`
                  : `${libraryView.visible.length} questionnaires`}
            </span>
          </div>
          {grouping.state === "error" ? (
            <LibraryArchiveGroupError retry={grouping.retry} />
          ) : null}
          {listLoading ? (
            <p role="status">{t("operator.template.loading")}</p>
          ) : null}
          {!listLoading && (listFailed || libraryView.counts.unknown > 0) ? (
            <Notice tone="warning" announce>
              <p>
                {zh
                  ? listFailed
                    ? "课堂引用信息刷新失败，暂不判断未归档问卷是否已使用。请刷新后继续。"
                    : `${libraryView.counts.unknown} 份问卷的课堂引用尚未确认，暂不列入已使用或未使用分类。`
                  : listFailed
                    ? "Classroom references could not be refreshed. Usage categories are unavailable until you refresh."
                    : `Classroom references for ${libraryView.counts.unknown} questionnaires are unconfirmed. They are excluded from usage categories.`}
              </p>
              <Button
                variant="secondary"
                disabled={busy || listLoading}
                onClick={() => void refreshList()}
              >
                {zh ? "重新读取课堂引用" : "Reload classroom references"}
              </Button>
            </Notice>
          ) : null}
          {!listLoading && !listFailed && libraryView.visible.length === 0 ? (
            <p>
              {zh
                ? "当前分类和筛选条件下没有问卷。"
                : "No questionnaires match this category and its filters."}
            </p>
          ) : null}

          {onApply && needsRecovery ? (
            <Notice tone="warning" announce>
              <p>
                {zh
                  ? "有一次添加尚未确认。请先恢复原请求，再添加其他问卷。"
                  : "An application is unconfirmed. Recover the original request before adding another questionnaire."}
              </p>
              {onRetryApplication ? (
                <Button disabled={busy} onClick={() => void retryApplication()}>
                  {zh ? "重试原请求" : "Retry original request"}
                </Button>
              ) : (
                <p>
                  {zh
                    ? "无法识别保存的请求。请返回原活动检查未完成操作。"
                    : "The saved request cannot be identified. Return to the original activity to review the pending operation."}
                </p>
              )}
            </Notice>
          ) : null}
          <ul className={libraryStyles.list}>
            {libraryView.visible.map((template) => (
              <li
                className={libraryStyles.row}
                key={template.survey_definition_id}
              >
                {!archived && onApply ? (
                  <label className={libraryStyles.resourceChoice}>
                    <input
                      type="checkbox"
                      aria-label={
                        zh
                          ? `选择 ${template.title}`
                          : `Select ${template.title}`
                      }
                      checked={batchSelection.includes(
                        template.survey_definition_id,
                      )}
                      disabled={
                        busy ||
                        needsRecovery ||
                        !!libraryRecovery ||
                        !!applyBlockedReason
                      }
                      onChange={(event) =>
                        setBatchSelection((previous) =>
                          event.target.checked
                            ? [...previous, template.survey_definition_id]
                            : previous.filter(
                                (id) => id !== template.survey_definition_id,
                              ),
                        )
                      }
                    />
                    <span className={styles.srStatus}>
                      {zh ? "选择" : "Select"}
                    </span>
                  </label>
                ) : null}
                <div className={libraryStyles.info}>
                  <h3 className={libraryStyles.resourceTitle}>
                    {template.title}
                  </h3>
                  {template.used_in_sessions?.length ? (
                    <p className={libraryStyles.references}>
                      {zh ? "引用课堂：" : "Referenced by: "}
                      {template.used_in_sessions.map((r) => r.title).join("、")}
                    </p>
                  ) : null}
                  {template.historical_used_in_sessions?.length ? (
                    <p className={libraryStyles.references}>
                      {zh
                        ? "历史使用（已归档）："
                        : "Historical use (archived): "}
                      {template.historical_used_in_sessions
                        .map((r) => r.title)
                        .join("、")}
                    </p>
                  ) : null}
                  {batchResults[template.survey_definition_id] ? (
                    <p role="status">
                      {batchResults[template.survey_definition_id] === "added"
                        ? zh
                          ? "已加入"
                          : "Added"
                        : zh
                          ? "未完成，请检查提示后重试"
                          : "Incomplete; review the message before retrying"}
                    </p>
                  ) : null}
                  <p className={libraryStyles.meta}>
                    {template.questions.length} {zh ? "道题" : "questions"} ·{" "}
                    {t(
                      template.default_participation_mode === "identified"
                        ? "operator.survey.identified"
                        : template.default_participation_mode === "pseudonymous"
                          ? "operator.survey.pseudonymous"
                          : "operator.survey.anonymous",
                    )}
                  </p>
                </div>
                <div className={libraryStyles.actions}>
                  <Button
                    variant="quiet"
                    disabled={
                      busy ||
                      !!draftRecovery ||
                      !!libraryRecovery ||
                      needsRecovery
                    }
                    onClick={(event) =>
                      openPreview(template, event.currentTarget)
                    }
                  >
                    {zh ? "预览" : "Preview"}
                  </Button>
                  {!archived ? (
                    <Button
                      variant="quiet"
                      disabled={
                        busy ||
                        selectionLoading ||
                        !!draftRecovery ||
                        !!libraryRecovery ||
                        needsRecovery
                      }
                      onClick={() =>
                        requestSelection(template.survey_definition_id)
                      }
                    >
                      {zh ? "编辑" : "Edit"}
                    </Button>
                  ) : null}
                  {!archived && onApply ? (
                    <Button
                      disabled={
                        busy ||
                        selectionLoading ||
                        listLoading ||
                        !!applyBlockedReason ||
                        needsRecovery ||
                        !!libraryRecovery
                      }
                      onClick={() => void applyToClassroom(template)}
                    >
                      {exitPulseMode
                        ? zh
                          ? "选择为 Exit Pulse"
                          : "Use for Exit Pulse"
                        : appliedTemplateIds.includes(
                              template.survey_definition_id,
                            ) ||
                            batchResults[template.survey_definition_id] ===
                              "added"
                          ? zh
                            ? "再添加一份"
                            : "Add another copy"
                          : zh
                            ? "添加到课堂"
                            : "Add to class"}
                    </Button>
                  ) : null}
                  <Button
                    variant="secondary"
                    disabled={
                      busy ||
                      selectionLoading ||
                      !!draftRecovery ||
                      !!libraryRecovery ||
                      needsRecovery ||
                      (dirty &&
                        selected?.survey_definition_id ===
                          template.survey_definition_id)
                    }
                    title={
                      dirty &&
                      selected?.survey_definition_id ===
                        template.survey_definition_id
                        ? zh
                          ? "请先保存当前问卷的修改"
                          : "Save this questionnaire’s changes first"
                        : undefined
                    }
                    onClick={() => void archiveFromLibrary(template)}
                  >
                    {archived
                      ? zh
                        ? "恢复未归档"
                        : "Restore to unarchived"
                      : zh
                        ? "归档"
                        : "Archive"}
                  </Button>{" "}
                  {archived ? (
                    <Button
                      variant="destructive"
                      disabled={
                        busy ||
                        selectionLoading ||
                        !!draftRecovery ||
                        !!libraryRecovery ||
                        needsRecovery
                      }
                      onClick={() => setDeleteTarget(template)}
                      aria-label={
                        zh
                          ? `删除问卷：${template.title}`
                          : `Delete questionnaire: ${template.title}`
                      }
                    >
                      {zh ? "删除" : "Delete"}
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
        {previewDefinition ? (
          <section
            className={styles.surveyWorkspace}
            aria-labelledby="survey-detail-heading"
          >
            <div className={libraryStyles.editorHeading}>
              <h3 id="survey-detail-heading" ref={detailHeading} tabIndex={-1}>
                {previewDefinition.title}
              </h3>
              <span>
                {zh ? "只读预览" : "Read-only preview"}
                {previewDefinition.archived_at
                  ? zh
                    ? " · 已归档"
                    : " · Archived"
                  : ""}
              </span>
            </div>
            <ActivityTemplatePreview template={previewDefinition} />
          </section>
        ) : null}
        <section
          hidden={!editorOpen || !!previewDefinition}
          className={styles.surveyWorkspace}
          aria-labelledby="template-dialog-heading"
          aria-busy={selectionLoading}
        >
          {selectionLoading ? (
            <Notice announce>
              {zh ? "正在加载问卷…" : "Loading questionnaire…"}
            </Notice>
          ) : null}
          {draftNotice ? (
            <Notice tone={draftError ? "error" : "success"} announce>
              {draftNotice}
            </Notice>
          ) : null}
          {draftError && !draftRecovery ? (
            <Button
              variant="secondary"
              disabled={busy || selectionLoading}
              onClick={() => {
                draftId.current = crypto.randomUUID();
                setSavedDraft(undefined);
                setSelected(undefined);
                setDraftError(false);
                setDraftNotice(
                  zh
                    ? "已转为另一份草稿，修改名称后保存。"
                    : "Now editing a separate draft. Change its title and save.",
                );
              }}
            >
              {zh ? "保留为另一份草稿" : "Keep as a separate draft"}
            </Button>
          ) : null}
          {draftRecovery ? (
            <Notice tone="warning" announce>
              <p>
                {zh
                  ? "上次保存尚未确认，请先恢复原请求。"
                  : "The previous save is unconfirmed. Recover the original request first."}
              </p>
              <Button
                disabled={busy || selectionLoading}
                onClick={() => void save(false, draftRecovery)}
              >
                {zh ? "重试保存" : "Retry save"}
              </Button>
            </Notice>
          ) : null}
          <div className={libraryStyles.editorHeading}>
            <h3 id="template-dialog-heading">
              {editor.title || (zh ? "未命名问卷" : "Untitled questionnaire")}
            </h3>
            <span>
              {editingArchived
                ? zh
                  ? "已归档 · 只读"
                  : "Archived · Read only"
                : dirty
                  ? zh
                    ? "有未保存修改"
                    : "Unsaved changes"
                  : selected
                    ? zh
                      ? `编辑版本 ${selected.version}`
                      : `Editing version ${selected.version}`
                    : zh
                      ? "草稿"
                      : "Draft"}
            </span>
          </div>
          <header className={styles.templateEditorHeader}>
            <div className={styles.templateEditorFields}>
              <Button
                variant="secondary"
                disabled={busy || selectionLoading || !!draftRecovery}
                onClick={() => requestSelection("")}
              >
                {zh ? "新建问卷" : "New questionnaire"}
              </Button>
              <select
                id="survey-saved-draft"
                aria-label={zh ? "打开草稿" : "Open draft"}
                disabled={busy || selectionLoading || !!draftRecovery}
                value={savedDraft?.draft_id ?? ""}
                onChange={(event) =>
                  event.target.value &&
                  requestSelection(`draft:${event.target.value}`)
                }
              >
                <option value="">{zh ? "选择草稿" : "Choose a draft"}</option>
                {drafts.map((draft) => (
                  <option key={draft.draft_id} value={draft.draft_id}>
                    {draft.content.title ||
                      (zh ? "未命名草稿" : "Untitled draft")}{" "}
                    ·{" "}
                    {formatDateTime(draft.updated_at, {
                      dateStyle: "short",
                      timeStyle: "medium",
                    })}
                  </option>
                ))}
              </select>
              {!editingArchived ? (
                <>
                  <div>
                    <label htmlFor="template-title">
                      {t("operator.template.title")}
                    </label>
                    <input
                      disabled={busy || selectionLoading || !!draftRecovery}
                      id="template-title"
                      maxLength={256}
                      onChange={(event) =>
                        setEditor((current) => ({
                          ...current,
                          title: event.target.value,
                        }))
                      }
                      value={editor.title}
                    />
                  </div>
                  <div>
                    <LibraryArchiveGroupSelect
                      id="library-archive-template-group"
                      groups={grouping.groups}
                      disabled={
                        busy ||
                        selectionLoading ||
                        !!draftRecovery ||
                        grouping.state !== "ready"
                      }
                      value={editor.teachingGroupId}
                      onChange={(teachingGroupId) =>
                        setEditor((current) => ({
                          ...current,
                          teachingGroupId,
                        }))
                      }
                    />
                  </div>
                </>
              ) : null}
            </div>
            <div className={styles.templateEditorFooter}>
              <p role="status">
                {dirty
                  ? zh
                    ? "有未保存修改 · 切换工作区会保留输入"
                    : "Unsaved changes · Switching workspaces preserves your input"
                  : zh
                    ? "保存草稿以便继续；完成问卷后加入问卷库"
                    : "Save a draft to continue later; complete it to add it to the library"}
              </p>
              {!editingArchived ? (
                <div className={styles.templateEditorActions}>
                  <Button
                    variant="secondary"
                    disabled={busy || selectionLoading || !!draftRecovery}
                    onClick={() => void save(false)}
                  >
                    {zh ? "保存草稿" : "Save draft"}
                  </Button>
                  <button
                    className={styles.templateSave}
                    disabled={busy || selectionLoading || !!draftRecovery}
                    onClick={() => void save()}
                    type="button"
                  >
                    {busy
                      ? t("operator.template.saving")
                      : zh
                        ? "完成问卷"
                        : "Complete questionnaire"}
                  </button>
                </div>
              ) : null}
            </div>
          </header>
          <div className={styles.templateEditor}>
            {errors.length ? (
              <div id="template-editor-error-summary">
                <ErrorSummary
                  heading={t("operator.template.errors")}
                  items={errors.map((error) => ({
                    fieldId: error.fieldId,
                    label: t(error.key),
                    onActivate: () =>
                      document.getElementById(error.fieldId)?.focus(),
                  }))}
                  ref={errorSummary}
                />
              </div>
            ) : null}
            {editorOpen && message && !successfulMessage ? (
              <Notice
                announce
                tone={
                  message === "operator.template.stale" ? "warning" : "error"
                }
              >
                {t(message)}
              </Notice>
            ) : null}
            {!editingArchived ? (
              <>
                <fieldset
                  className={styles.templateParticipation}
                  disabled={busy || selectionLoading || !!draftRecovery}
                >
                  <legend>{t("operator.template.defaultParticipation")}</legend>
                  <p>{t("operator.template.defaultParticipationHelp")}</p>
                  <label>
                    <input
                      checked={editor.defaultParticipationMode === "identified"}
                      name="template-default-participation"
                      onChange={() =>
                        setEditor((current) => ({
                          ...current,
                          defaultParticipationMode: "identified",
                        }))
                      }
                      type="radio"
                    />
                    {t("operator.survey.identified")}
                  </label>
                  <label>
                    <input
                      checked={
                        editor.defaultParticipationMode === "pseudonymous"
                      }
                      name="template-default-participation"
                      onChange={() =>
                        setEditor((current) => ({
                          ...current,
                          defaultParticipationMode: "pseudonymous",
                        }))
                      }
                      type="radio"
                    />
                    {t("operator.survey.pseudonymous")}
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="template-default-participation"
                      checked={editor.defaultParticipationMode === "anonymous"}
                      onChange={() =>
                        setEditor((current) => ({
                          ...current,
                          defaultParticipationMode: "anonymous",
                        }))
                      }
                    />
                    {t("operator.survey.anonymous")}
                  </label>
                </fieldset>
                <section
                  aria-labelledby="template-questions"
                  className={styles.templateQuestions}
                >
                  <h3 id="template-questions">
                    {t("operator.survey.questions")}
                  </h3>
                  {editor.questions.map((question, index) => (
                    <QuestionEditor
                      disabled={busy || selectionLoading || !!draftRecovery}
                      index={index}
                      last={index === editor.questions.length - 1}
                      key={question.key}
                      onChange={(next) => updateQuestion(question.key, next)}
                      onDelete={() => {
                        const next =
                          editor.questions[index + 1] ??
                          editor.questions[index - 1];
                        setEditor((current) => ({
                          ...current,
                          questions: current.questions.filter(
                            (item) => item.key !== question.key,
                          ),
                        }));
                        requestAnimationFrame(() =>
                          document
                            .getElementById(
                              next
                                ? `template-question-${next.key}-prompt`
                                : "template-add-question",
                            )
                            ?.focus(),
                        );
                      }}
                      onMove={(offset) =>
                        setEditor((current) => ({
                          ...current,
                          questions: move(current.questions, index, offset),
                        }))
                      }
                      question={question}
                    />
                  ))}
                  <button
                    disabled={busy || selectionLoading || !!draftRecovery}
                    id="template-add-question"
                    onClick={() => {
                      const question = editorQuestion("free_text");
                      setEditor((current) => ({
                        ...current,
                        questions: [...current.questions, question],
                      }));
                      requestAnimationFrame(() =>
                        document
                          .getElementById(
                            `template-question-${question.key}-prompt`,
                          )
                          ?.focus(),
                      );
                    }}
                    type="button"
                  >
                    {t("operator.template.addQuestion")}
                  </button>
                </section>
              </>
            ) : selected ? (
              <ActivityTemplatePreview template={selected} />
            ) : null}
            {selected && !editingArchived ? (
              <section
                className={styles.surveyLifecycle}
                aria-labelledby="survey-lifecycle-heading"
              >
                <h3 id="survey-lifecycle-heading">
                  {zh ? "复制与归档" : "Copy and archive"}
                </h3>
                {dirty ? (
                  <p>
                    {zh
                      ? "请先保存修改，再复制或归档当前模板。"
                      : "Save changes before copying or archiving this template."}
                  </p>
                ) : null}
                {!editingArchived ? (
                  <fieldset
                    className={styles.templateCopy}
                    disabled={busy || selectionLoading || dirty}
                  >
                    <legend>{t("operator.template.copy")}</legend>
                    <label htmlFor="template-copy-title">
                      {t("operator.template.copyTitle")}
                    </label>
                    <input
                      id="template-copy-title"
                      maxLength={256}
                      onChange={(event) => setCopyTitle(event.target.value)}
                      value={copyTitle}
                    />
                    <button onClick={() => void copy()} type="button">
                      {t("operator.template.copy")}
                    </button>
                  </fieldset>
                ) : null}
                <Button
                  disabled={busy || selectionLoading || dirty}
                  onClick={() => void changeArchive()}
                  variant="secondary"
                >
                  {t(
                    editingArchived
                      ? "libraryArchive.restore"
                      : "libraryArchive.archive",
                  )}
                </Button>
              </section>
            ) : null}
          </div>
        </section>
        <ConfirmDialog
          cancelLabel={t("common.cancel")}
          confirmLabel={t("libraryArchive.confirmDelete")}
          description={
            zh
              ? `永久删除问卷库中的「${deleteTarget?.title ?? ""}」？已生成的课堂副本、答卷和结果会保留；若历史课堂仍直接依赖模板，服务器会拒绝删除。此操作无法撤销。`
              : `Permanently delete “${deleteTarget?.title ?? ""}” from the library? Existing classroom copies, responses and results are preserved. The server rejects deletion if a historical classroom still directly depends on the template. This cannot be undone.`
          }
          onCancel={() => setDeleteTarget(undefined)}
          onConfirm={() => void remove()}
          open={!!deleteTarget}
          pending={busy}
          pendingLabel={t("common.working")}
          title={t("operator.template.deleteTitle", {
            title: deleteTarget?.title ?? "",
          })}
        />
        <ConfirmDialog
          open={!!duplicateRequest}
          title={
            exitPulseMode
              ? zh
                ? "替换课堂的 Exit Pulse 模板？"
                : "Replace this class's Exit Pulse template?"
              : zh
                ? "课堂已包含所选问卷"
                : "This class already contains a selected questionnaire"
          }
          description={
            exitPulseMode
              ? zh
                ? "将替换本课堂的题目和配置，需要重新确认备课。默认设置及其他课堂保持原样。"
                : "Replace this class's questions and settings and review preparation again. The default and other classes stay unchanged."
              : zh
                ? "继续会在当前目标课堂新增独立副本。已有副本保持原样。"
                : "Continue to create another independent copy in the selected class. Existing copies keep their content."
          }
          cancelLabel={t("common.cancel")}
          confirmLabel={
            exitPulseMode
              ? zh
                ? "替换模板"
                : "Replace template"
              : zh
                ? "再添加一份"
                : "Add another copy"
          }
          onCancel={() => setDuplicateRequest(undefined)}
          onConfirm={() => {
            const definitions = duplicateRequest;
            setDuplicateRequest(undefined);
            if (definitions) void applyBatch(definitions, true);
          }}
        />
        <ConfirmDialog
          open={pendingSelection !== null}
          title={zh ? "放弃未保存的修改？" : "Discard unsaved changes?"}
          description={
            zh
              ? "切换模板会替换当前草稿。返回可继续编辑并保存。"
              : "Switching templates replaces your current draft. Go back to edit and save it."
          }
          cancelLabel={zh ? "继续编辑" : "Keep editing"}
          confirmLabel={zh ? "放弃并切换" : "Discard and switch"}
          onCancel={() => {
            setPendingSelection(null);
            setEditorOpen(true);
          }}
          onConfirm={() => {
            const id = pendingSelection;
            setPendingSelection(null);
            if (id !== null) switchEditor(id);
          }}
        />
      </div>
    </section>
  );
}

/** The same question controls edit a classroom copy without modifying its source template. */
export function SurveyQuestionFields({
  initialQuestions,
  onChange,
  disabled,
}: {
  initialQuestions: SurveyDefinitionRequest["questions"];
  onChange: (questions: SurveyDefinitionRequest["questions"]) => void;
  disabled: boolean;
}) {
  const { t } = useI18n();
  const [questions, setQuestions] = useState<readonly EditorQuestion[]>(() =>
    initialQuestions.map(({ options, ...question }) => ({
      ...question,
      key: crypto.randomUUID(),
      ...(options
        ? {
            options: options.map((option) => ({
              ...option,
              key: crypto.randomUUID(),
            })),
          }
        : {}),
    })),
  );
  const change = (next: readonly EditorQuestion[]) => {
    setQuestions(next);
    onChange(
      requestFromEditor({ ...blankEditor(), questions: next }).questions,
    );
  };
  return (
    <div className={styles.templateQuestions}>
      {questions.map((question, index) => (
        <QuestionEditor
          key={question.key}
          question={question}
          index={index}
          last={index === questions.length - 1}
          disabled={disabled}
          onChange={(next) =>
            change(questions.map((q) => (q.key === question.key ? next : q)))
          }
          onDelete={() =>
            change(questions.filter((q) => q.key !== question.key))
          }
          onMove={(offset) => change(move(questions, index, offset))}
        />
      ))}
      <Button
        variant="secondary"
        disabled={disabled || questions.length >= 50}
        onClick={() => change([...questions, editorQuestion("free_text")])}
      >
        {t("operator.template.addQuestion")}
      </Button>
    </div>
  );
}

function QuestionEditor({
  disabled,
  index,
  last,
  onChange,
  onDelete,
  onMove,
  question,
}: {
  readonly disabled: boolean;
  readonly index: number;
  readonly last: boolean;
  readonly onChange: (value: EditorQuestion) => void;
  readonly onDelete: () => void;
  readonly onMove: (offset: number) => void;
  readonly question: EditorQuestion;
}) {
  const { t } = useI18n();
  const hasOptions = question.options !== undefined;
  return (
    <fieldset className={styles.templateQuestion} disabled={disabled}>
      <legend>
        {t("operator.template.question", { number: String(index + 1) })}
      </legend>
      <label htmlFor={`template-question-${question.key}-prompt`}>
        {t("operator.survey.prompt")}
      </label>
      <input
        id={`template-question-${question.key}-prompt`}
        onChange={(event) =>
          onChange({ ...question, prompt: event.target.value })
        }
        value={question.prompt}
      />
      <div className={styles.questionMetadata}>
        {" "}
        <label>
          {t("operator.survey.type")}
          <select
            onChange={(event) =>
              onChange(
                changeQuestionType(
                  question,
                  event.target.value as Question["type"],
                ),
              )
            }
            value={question.type}
          >
            {questionTypes.map((type) => (
              <option key={type} value={type}>
                {t(questionLabel(type))}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            checked={question.required}
            onChange={(event) =>
              onChange({ ...question, required: event.target.checked })
            }
            type="checkbox"
          />{" "}
          {t("operator.survey.required")}
        </label>
        <div className={styles.templateActions}>
          <button
            aria-label={t("operator.template.moveQuestionUp", {
              number: String(index + 1),
            })}
            disabled={index === 0}
            onClick={() => onMove(-1)}
            type="button"
          >
            ↑
          </button>
          <button
            aria-label={t("operator.template.moveQuestionDown", {
              number: String(index + 1),
            })}
            disabled={last}
            onClick={() => onMove(1)}
            type="button"
          >
            ↓
          </button>
          <button onClick={onDelete} type="button">
            {t("operator.template.deleteQuestion", {
              number: String(index + 1),
            })}
          </button>
        </div>
      </div>
      {hasOptions ? (
        <OptionEditor question={question} onChange={onChange} />
      ) : null}
      {question.type === "multiple_choice" ? (
        <NumberFields question={question} onChange={onChange} />
      ) : null}
      {question.type === "scale" ? (
        <ScaleFields question={question} onChange={onChange} />
      ) : null}
      {question.type === "free_text" ? (
        <NumberField
          label={t("operator.survey.maximumCharacters")}
          onChange={(freeTextMax) => onChange({ ...question, freeTextMax })}
          value={question.freeTextMax ?? 500}
        />
      ) : null}
    </fieldset>
  );
}

function OptionEditor({
  question,
  onChange,
}: {
  readonly question: EditorQuestion;
  readonly onChange: (value: EditorQuestion) => void;
}) {
  const { t } = useI18n();
  const options = question.options ?? [];
  return (
    <section className={styles.templateOptions}>
      <h4>{t("operator.template.options")}</h4>
      {options.map((option, index) => (
        <div className={styles.templateOption} key={option.key}>
          <label
            htmlFor={`template-question-${question.key}-option-${option.key}`}
          >
            {t("operator.template.option", { number: String(index + 1) })}
          </label>
          <input
            id={`template-question-${question.key}-option-${option.key}`}
            onChange={(event) =>
              onChange({
                ...question,
                options: options.map((item) =>
                  item.key === option.key
                    ? { ...item, label: event.target.value }
                    : item,
                ),
              })
            }
            value={option.label}
          />
          <button
            aria-label={t("operator.template.moveOptionUp", {
              number: String(index + 1),
            })}
            disabled={index === 0}
            onClick={() =>
              onChange({ ...question, options: move(options, index, -1) })
            }
            type="button"
          >
            ↑
          </button>
          <button
            aria-label={t("operator.template.moveOptionDown", {
              number: String(index + 1),
            })}
            disabled={index === options.length - 1}
            onClick={() =>
              onChange({ ...question, options: move(options, index, 1) })
            }
            type="button"
          >
            ↓
          </button>
          <button
            onClick={() => {
              const next = options[index + 1] ?? options[index - 1];
              onChange({
                ...question,
                options: options.filter((item) => item.key !== option.key),
              });
              requestAnimationFrame(() =>
                document
                  .getElementById(
                    next
                      ? `template-question-${question.key}-option-${next.key}`
                      : `template-question-${question.key}-add-option`,
                  )
                  ?.focus(),
              );
            }}
            type="button"
          >
            {t("operator.template.deleteOption", { number: String(index + 1) })}
          </button>
        </div>
      ))}
      <button
        id={`template-question-${question.key}-add-option`}
        onClick={() => {
          const option = { key: crypto.randomUUID(), label: "" };
          onChange({ ...question, options: [...options, option] });
          requestAnimationFrame(() =>
            document
              .getElementById(
                `template-question-${question.key}-option-${option.key}`,
              )
              ?.focus(),
          );
        }}
        type="button"
      >
        {t("operator.template.addOption")}
      </button>
    </section>
  );
}

function NumberFields({
  question,
  onChange,
}: {
  readonly question: EditorQuestion;
  readonly onChange: (value: EditorQuestion) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <NumberField
        label={t("operator.survey.minimumSelections")}
        onChange={(multipleMin) => onChange({ ...question, multipleMin })}
        value={question.multipleMin ?? 1}
      />
      <NumberField
        label={t("operator.survey.maximumSelections")}
        onChange={(multipleMax) => onChange({ ...question, multipleMax })}
        value={question.multipleMax ?? 2}
      />
    </>
  );
}
function ScaleFields({
  question,
  onChange,
}: {
  readonly question: EditorQuestion;
  readonly onChange: (value: EditorQuestion) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <NumberField
        label={t("operator.survey.scaleMinimum")}
        onChange={(scaleMin) => onChange({ ...question, scaleMin })}
        value={question.scaleMin ?? 1}
      />
      <NumberField
        label={t("operator.survey.scaleMaximum")}
        onChange={(scaleMax) => onChange({ ...question, scaleMax })}
        value={question.scaleMax ?? 5}
      />
      <NumberField
        label={t("operator.survey.scaleStep")}
        onChange={(scaleStep) => onChange({ ...question, scaleStep })}
        value={question.scaleStep ?? 1}
      />
    </>
  );
}
function NumberField({
  label,
  onChange,
  value,
}: {
  readonly label: string;
  readonly onChange: (value: number) => void;
  readonly value: number;
}) {
  return (
    <label>
      {label}
      <input
        min={1}
        onChange={(event) => onChange(Number(event.target.value))}
        type="number"
        value={value}
      />
    </label>
  );
}

function blankEditor(initialQuestionKey?: string): EditorDefinition {
  return {
    teachingGroupId: "",
    defaultParticipationMode: "identified",
    title: "",
    questions: [
      {
        ...editorQuestion("free_text"),
        ...(initialQuestionKey ? { key: initialQuestionKey } : {}),
      },
    ],
  };
}
function editorQuestion(
  type: Question["type"],
  prompt = "",
  required = false,
  questionId?: string,
): EditorQuestion {
  const base = {
    key: crypto.randomUUID(),
    type,
    prompt,
    required,
    ...(questionId ? { questionId } : {}),
  } as EditorQuestion;
  const options = [
    { key: crypto.randomUUID(), label: "Option 1" },
    { key: crypto.randomUUID(), label: "Option 2" },
  ];
  if (type === "single_choice" || type === "ranking")
    return { ...base, options };
  if (type === "multiple_choice")
    return { ...base, options, multipleMin: 1, multipleMax: 2 };
  if (type === "scale")
    return { ...base, scaleMin: 1, scaleMax: 5, scaleStep: 1 };
  return { ...base, freeTextMax: 500 };
}
function changeQuestionType(
  question: EditorQuestion,
  type: Question["type"],
): EditorQuestion {
  const next = editorQuestion(
    type,
    question.prompt,
    question.required,
    question.questionId,
  );
  return {
    ...next,
    key: question.key,
    ...(next.options && question.options
      ? {
          options: question.options,
          ...(type === "multiple_choice"
            ? { multipleMax: question.options.length }
            : {}),
        }
      : {}),
  };
}
function editorFromRequest(definition: SurveyDraftContent): EditorDefinition {
  return {
    title: definition.title,
    teachingGroupId: definition.teaching_group_id ?? "",
    defaultParticipationMode: definition.default_participation_mode,
    questions: definition.questions.map(({ options, ...question }) => ({
      ...question,
      key: crypto.randomUUID(),
      ...(options
        ? {
            options: options.map((option) => ({
              ...option,
              key: crypto.randomUUID(),
            })),
          }
        : {}),
    })),
  };
}
function editorFromDefinition(definition: SurveyDefinition): EditorDefinition {
  return {
    teachingGroupId: definition.teaching_group_id ?? "",
    defaultParticipationMode: definition.default_participation_mode,
    title: definition.title,
    questions: definition.questions.map((question) => ({
      ...editorQuestion(
        question.type,
        question.prompt,
        question.required,
        question.question_id,
      ),
      ...(question.options.length
        ? {
            options: question.options.map((option) => ({
              key: crypto.randomUUID(),
              label: option.label,
              optionId: option.option_id,
            })),
          }
        : {}),
      ...(question.multiple_min === null
        ? {}
        : { multipleMin: question.multiple_min }),
      ...(question.multiple_max === null
        ? {}
        : { multipleMax: question.multiple_max }),
      ...(question.scale_min === null ? {} : { scaleMin: question.scale_min }),
      ...(question.scale_max === null ? {} : { scaleMax: question.scale_max }),
      ...(question.scale_step === null
        ? {}
        : { scaleStep: question.scale_step }),
      ...(question.free_text_max === null
        ? {}
        : { freeTextMax: question.free_text_max }),
    })),
  };
}
function requestFromEditor(editor: EditorDefinition): SurveyDefinitionRequest {
  return {
    teaching_group_id: editor.teachingGroupId || null,
    default_participation_mode: editor.defaultParticipationMode,
    title: editor.title.trim(),
    questions: editor.questions.map(
      ({ key: _key, options, ...question }) =>
        ({
          ...question,
          prompt: question.prompt.trim(),
          ...(options === undefined
            ? {}
            : {
                options: options.map(({ key: _optionKey, ...option }) => ({
                  ...option,
                  label: option.label.trim(),
                })),
              }),
        }) as Question,
    ),
  };
}
function move<T>(
  items: readonly T[],
  index: number,
  offset: number,
): readonly T[] {
  const nextIndex = index + offset;
  if (nextIndex < 0 || nextIndex >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(index, 1);
  next.splice(nextIndex, 0, item!);
  return next;
}
function replaceTemplate(
  current: readonly SurveyDefinition[],
  canonical: SurveyDefinition,
): readonly SurveyDefinition[] {
  const withoutCurrent = current.filter(
    (item) => item.survey_definition_id !== canonical.survey_definition_id,
  );
  return [...withoutCurrent, canonical].sort((left, right) =>
    left.title.localeCompare(right.title),
  );
}
function questionLabel(type: Question["type"]): MessageKey {
  return (
    {
      single_choice: "operator.survey.singleChoice",
      multiple_choice: "operator.survey.multipleChoice",
      scale: "operator.survey.scale",
      ranking: "operator.survey.ranking",
      free_text: "operator.survey.freeText",
    } as const
  )[type];
}

function comparableContent(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (item && typeof item === "object" && !Array.isArray(item))
      return Object.fromEntries(
        Object.entries(item).sort(([left], [right]) =>
          left.localeCompare(right),
        ),
      );
    return item;
  });
}
