"use client";
import { SimAttendance, SimTimer } from "../../../../../src/demo/simulation";
import { showsCoursePermission } from "../../lib/course-permissions";
import { AssistantPolicyControl } from "./assistant-policy-control";
import { isFormalAuthenticationMethod } from "../_components/auth/school-auth";
import { discussionMaterialSlots } from "../_components/after-class-discussion/material-integration";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";
import { readClassroomPreparation } from "@classroom-tool/api-client";

import { requestSessionRecheck } from "../_components/auth/session-boundary";

import {
  CurrentActivitySummary,
  type ActivitySummary,
} from "./activity-summary";

import { HistoryLibrary } from "./history-library";
import { TeacherHistoryManagement } from "./teacher-history-management";
import { PreparationImportCenter } from "./preparation-import/import-center";
import { QuizLibrary } from "./quiz-library";
import {
  DiscussionWorkspace,
  useDiscussionLocation,
} from "../_components/after-class-discussion/discussion-workspace";
import { navigateDiscussion } from "../_components/after-class-discussion/routes";
import { ModeratorManagement } from "./moderator-management/moderator-management";
import { NetworkingWorkspace } from "./networking/networking-workspace";
import { networkingTab, networkingHref } from "./networking/routes";
import { LongTermActivities } from "./long-term-activities";
import { CourseDeckLibrary } from "./course-deck-library";
import { ClassDeckBinding } from "./class-deck-binding";
import { bindCourseDeck, readPendingBinding } from "./course-deck-client";
import { DiscussionPanel } from "../_components/discussion/discussion-panel";
import { TeachingConsole } from "./teaching-console";
import { ClassroomClock } from "./classroom-clock";
import { ToolDisclosure, ToolIcon } from "./teacher-tools";
import { checkInIsOpen } from "../_components/check-in-state";
import {
  useClassroomPreparation,
  PreparationSummary,
} from "./classroom-preparation";
import { LibraryClassTarget } from "./library-workflow";
import {
  readStoredIdempotentCommands,
  RecoveryStorageUnavailableError,
  runStoredIdempotentCommand,
  StoredCommandConflictError,
} from "../_components/auth/session-client";

import {
  ApiClientError,
  changeClassroomPreparation,
  type AttendanceSummary,
  type TeachingConsoleSnapshot,
  type ClassSessionView,
  type DisplayGrant,
  type LaunchPackage,
  type OperatorCourseSummary,
  type OperatorRosterMember,
  listTeachingGroups,
  type TeachingGroup,
  type SurveyDefinition,
  type PreparationCommand,
} from "@classroom-tool/api-client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import {
  useI18n,
  type MessageKey,
  type MessageVariables,
} from "../_components/i18n";
import {
  SessionStatus,
  useSignedInSession,
  useAuthenticationMethod,
} from "../_components/auth";
import {
  Button,
  ConfirmDialog,
  Metric,
  Notice,
  PhaseRail,
  RoleHeader,
  StatusBadge,
  TaskCard,
  type ClassroomPhase,
  type NoticeTone,
  type StatusTone,
} from "../_components/ui";
import { StudentEntryQr } from "../_components/student-entry-qr";
import { normalizeStudentEntry } from "../display/display-entry";
import { ClassSessionLibrary } from "./class-session-library";
import { ClassSessionCreateForm } from "./class-session-create-form";
import {
  readWorkspaceSelection,
  saveWorkspaceSelection,
  clearWorkspaceSelection,
} from "./workspace-selection";
import { ProjectGroups } from "../_components/project-groups/project-groups";
import { StudentManagementPanel } from "./student-management-panel";
import { TeacherConfiguration } from "./teacher-configuration";
import { ExportPanel } from "./export-panel";
import { RosterReportsPanel } from "./roster-reports-panel";
import {
  clientOptions,
  activate,
  complete,
  createSession,
  createSurveyPulse,
  createLivePollActivity,
  readPendingTemplateApplication,
  deleteSession,
  issueDisplayGrant,
  loadAttendance,
  loadClassSession,
  loadClassSessions,
  loadLaunchPackage,
  loadOperatorCourse,
  loadOperatorCourses,
  openCheckIn,
  closeCheckIn,
  reopenCheckIn,
  revokeDisplayGrant,
  revokeEntry,
} from "./operator-client";
import styles from "./operator.module.css";
import { PulseBrand } from "../_components/ui/pulse-brand";
import { type SurveyPresentationState } from "./survey-panel";
import { SurveyTemplateBuilder } from "./survey-template-builder";
type LivePollPresentationState =
  | "closed"
  | "error"
  | "loading"
  | "lobby"
  | "locked"
  | "none"
  | "open"
  | "unknown";
import { HandRaisePanel } from "./hand-raise-panel";
import { ContinuousNetworkingPanel } from "./continuous-networking-panel";
import { type ProfileGraphPresentationState } from "./profile-graph-networking-panel";

const classroomDisplayGrantTtlMs = 180 * 60 * 1_000;

type Message = {
  readonly key: MessageKey;
  readonly tone?: NoticeTone;
  readonly variables?: MessageVariables;
};

type TemplateApplicationRecovery = {
  readonly scope: string;
  readonly definitionId?: string;
  readonly run?: () => Promise<unknown>;
};

type LoadState =
  | { readonly kind: "loading" }
  | {
      readonly kind: "error";
      readonly message: Message;
      readonly unauthenticated: boolean;
    }
  | {
      readonly kind: "ready";
      readonly courses: readonly OperatorCourseSummary[];
    };

type CourseReadState =
  | { readonly kind: "idle" }
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly message: Message }
  | {
      readonly kind: "ready";
      readonly course: OperatorCourseSummary;
      readonly members: readonly OperatorRosterMember[];
    };

type SessionDetail = {
  readonly session: ClassSessionView;
  readonly attendance: AttendanceSummary;
  readonly launch: LaunchPackage | undefined;
  readonly launchFailed?: boolean;
  readonly displayGrant: DisplayGrant | undefined;
};

type Confirmation =
  | "complete"
  | "complete-without-survey"
  | "delete"
  | "revoke-display"
  | "revoke-entry";

type OperatorWorkspaceSection =
  | "overview"
  | "check-in"
  | "activities"
  | "exit-pulse"
  | "templates"
  | "preparation"
  | "preparation-import"
  | "quiz-library"
  | "long-term-activities"
  | "deck-library"
  | "results"
  | "course-roster"
  | "display";

export function OperatorWorkspace() {
  const writeLease = useSessionWriteLease();

  const discussionLocation = useDiscussionLocation();
  const discussionsOpen =
    discussionLocation?.searchParams.get("section") === "discussions";
  const networkingOpen =
    discussionLocation?.searchParams.get("section") === "networking";
  useEffect(() => {
    if (
      discussionsOpen ||
      networkingOpen ||
      discussionLocation?.searchParams.get("section") === "long-term-activities"
    ) {
      if (activeSectionRef.current === "long-term-activities") return;
      if (rejectLockedLibraryNavigation()) return;
      if (
        surveyPreparationDirty.current &&
        !window.confirm(
          "仍有未保存的问卷修改，确认离开？ / Leave with unsaved questionnaire changes?",
        )
      )
        return;
      setSection("long-term-activities");
    }
  }, [discussionsOpen, networkingOpen, discussionLocation]);
  const authenticationMethod = useAuthenticationMethod();
  const formalAuthentication =
    isFormalAuthenticationMethod(authenticationMethod);
  const signedInSession = useSignedInSession();
  const { formatDateTime, formatNumber, locale, t } = useI18n();
  const [courses, setCourses] = useState<LoadState>({ kind: "loading" });
  const [courseId, setCourseId] = useState("");
  const libraryTargetLocks = useRef({
    deck: false,
    quiz: false,
    survey: false,
  });
  const [libraryLocks, setLibraryLocks] = useState(libraryTargetLocks.current);
  const [deckBindingPending, setDeckBindingPending] = useState(false);
  const deckBindingRecovery = useRef<
    | {
        accountId: string;
        courseId: string;
        classSessionId: string;
        version: number;
        deckId: string | null;
      }
    | undefined
  >(undefined);
  function currentDeckBindingRecovery(
    account: string,
    course: string,
    session: string,
  ) {
    const stored = readPendingBinding(account, course, session);
    if (stored)
      deckBindingRecovery.current = {
        accountId: account,
        courseId: course,
        classSessionId: session,
        ...stored,
      };
    const cached = deckBindingRecovery.current;
    return cached?.accountId === account &&
      cached.courseId === course &&
      cached.classSessionId === session
      ? cached
      : undefined;
  }
  const [libraryNavigationRejected, setLibraryNavigationRejected] =
    useState(false);
  const libraryGuardContext = useRef({
    accountId: "",
    courseId: "",
    classSessionId: "",
    preparationPending: false,
    preparationBusy: false,
    templatePending: false,
  });
  const setLibraryTargetLock = useCallback(
    (library: "deck" | "quiz" | "survey", locked: boolean) => {
      if (libraryTargetLocks.current[library] === locked) return;
      libraryTargetLocks.current = {
        ...libraryTargetLocks.current,
        [library]: locked,
      };
      setLibraryLocks(libraryTargetLocks.current);
    },
    [],
  );
  const onDeckTargetLockChange = useCallback(
    (locked: boolean) => setLibraryTargetLock("deck", locked),
    [setLibraryTargetLock],
  );
  const onQuizTargetLockChange = useCallback(
    (locked: boolean) => setLibraryTargetLock("quiz", locked),
    [setLibraryTargetLock],
  );
  const onSurveyTargetLockChange = useCallback(
    (locked: boolean) => setLibraryTargetLock("survey", locked),
    [setLibraryTargetLock],
  );
  const surveyPreparationDirty = useRef(false);
  const onSurveyPreparationDirty = useCallback((dirty: boolean) => {
    surveyPreparationDirty.current = dirty;
  }, []);
  const historyPreparationDirty = useRef(false);
  const [historyNeedsAttention, setHistoryNeedsAttention] = useState(false);
  const onHistoryPreparationDirty = useCallback((dirty: boolean) => {
    historyPreparationDirty.current = dirty;
    setHistoryNeedsAttention(dirty);
  }, []);
  const quizPreparationDirty = useRef(false);
  const onQuizPreparationDirty = useCallback((dirty: boolean) => {
    quizPreparationDirty.current = dirty;
  }, []);
  const deckPreparationDirty = useRef(false);
  const onDeckPreparationDirty = useCallback((dirty: boolean) => {
    deckPreparationDirty.current = dirty;
  }, []);
  const [classCreationWarning, setClassCreationWarning] = useState("");
  const [creationDraft, setCreationDraft] = useState({
    courseId: "",
    week: "",
    title: "",
  });
  const [courseRead, setCourseRead] = useState<CourseReadState>({
    kind: "idle",
  });
  const [sessions, setSessions] = useState<readonly ClassSessionView[]>([]);
  const [teachingGroups, setTeachingGroups] = useState<
    readonly TeachingGroup[]
  >([]);
  const [teachingGroupId, setTeachingGroupId] = useState("");
  const [teachingGroupsState, setTeachingGroupsState] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [detail, setDetail] = useState<SessionDetail>();
  const [preparationSaving, setPreparationSaving] = useState(false);
  const preparation = useClassroomPreparation(
    courseId,
    detail?.session.class_session_id,
    signedInSession?.account_id ?? "",
  );
  const [templateActivityKind, setTemplateActivityKind] = useState<
    "exit_pulse" | "live_poll"
  >("live_poll");
  const [message, setMessage] = useState<Message>();
  const [busy, setBusy] = useState(false);
  const [classroomCommandBusy, setClassroomCommandBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [activityTool, setActivityTool] = useState<"networking" | "feedback">(
    "networking",
  );
  const [configurationTab, setConfigurationTab] = useState<
    "classes" | "members"
  >("classes");
  const [activeSection, setSection] =
    useState<OperatorWorkspaceSection>("overview");
  const activeSectionRef = useRef(activeSection);
  const [openDeckUpload, setOpenDeckUpload] = useState(false);
  useEffect(() => {
    if (activeSection !== "deck-library") setOpenDeckUpload(false);
  }, [activeSection]);
  activeSectionRef.current = activeSection;
  const [importRouteRevision, setImportRouteRevision] = useState(0);
  useEffect(() => {
    const restoreImportSection = () => {
      const route = new URL(window.location.href).searchParams;
      if (route.get("section") === "preparation-import") {
        if (rejectLockedLibraryNavigation()) return;
        setSection("preparation-import");
        if (
          courses.kind === "ready" &&
          courses.courses.some(
            (c) => c.course_id === route.get("import-course"),
          )
        ) {
          setCourseId(route.get("import-course")!);
        }
        setImportRouteRevision((v) => v + 1);
      }
    };
    restoreImportSection();
    window.addEventListener("popstate", restoreImportSection);
    return () => window.removeEventListener("popstate", restoreImportSection);
  }, [courses]);
  const [visitedSections, setVisitedSections] = useState<
    ReadonlySet<OperatorWorkspaceSection>
  >(() => new Set(["overview"]));
  const [activityRequest, setActivityRequest] = useState<{
    kind: "live_poll" | "exit_pulse" | "networking" | "learning_signal";
    revision: number;
    activityId?: string | undefined;
  }>();
  const [slideViewRequest, setSlideViewRequest] = useState(0);
  const [deckSelectionRevision, setDeckSelectionRevision] = useState(0);
  const [consoleSnapshot, setConsoleSnapshot] =
    useState<TeachingConsoleSnapshot>();
  const [policyAttention, setPolicyAttention] = useState<{
    key: string;
    attention: boolean;
  }>();
  const handlePolicyAttention = useCallback(
    (key: string, attention: boolean) => {
      setPolicyAttention((previous) =>
        previous?.key === key && previous.attention === attention
          ? previous
          : { key, attention },
      );
    },
    [],
  );
  const workspaceDialog = useRef<HTMLDialogElement>(null);
  const classroomToolOpener = useRef<HTMLElement | null>(null);
  const setActiveSection = useCallback(
    (section: OperatorWorkspaceSection, activityId?: string, keepPreview = false) => {
      if (rejectLockedLibraryNavigation(section)) return false;
      if (
        surveyPreparationDirty.current &&
        section === "long-term-activities" &&
        !window.confirm(
          "仍有未保存的问卷修改，确认离开？ / Leave with unsaved questionnaire changes?",
        )
      )
        return false;
      if (
        deckPreparationDirty.current &&
        section !== "deck-library" &&
        !window.confirm(
          "仍有未保存或未确认的课件操作，确认离开？ / Leave with unsaved or unconfirmed deck changes?",
        )
      )
        return false;
      if (
        quizPreparationDirty.current &&
        section !== "quiz-library" &&
        !window.confirm(
          "仍有未保存或未确认的试卷操作，确认离开？ / Leave with unsaved or unconfirmed exam changes?",
        )
      )
        return false;
      if (
        historyPreparationDirty.current &&
        section !== "course-roster" &&
        !window.confirm(
          "仍有未保存或未确认的历史课堂操作，确认离开？ / Leave with unsaved history classroom changes?",
        )
      )
        return false;
      if (section === "overview" && !keepPreview && !workspaceDialog.current?.matches(":modal"))
        setSlideViewRequest((value) => value + 1);
      if (section === "activities" || section === "exit-pulse") {
        setActivityRequest((previous) => ({
          kind: section === "exit-pulse" ? "exit_pulse" : "live_poll",
          activityId,
          revision: (previous?.revision ?? 0) + 1,
        }));
        setSection("overview");
        return true;
      }
      if (
        workspaceGroup(section) === "class" &&
        section !== "overview" &&
        !workspaceDialog.current?.matches(":modal")
      ) {
        const active = document.activeElement;
        classroomToolOpener.current = null;
        if (
          active instanceof HTMLElement &&
          active !== document.body &&
          active !== document.documentElement
        ) {
          const disclosure = active.closest("details");
          classroomToolOpener.current =
            disclosure && !disclosure.open
              ? disclosure.querySelector("summary")
              : active;
        }
      }
      setVisitedSections((previous) =>
        previous.has(section) ? previous : new Set([...previous, section]),
      );
      if (window.location.search.includes("section=discussions"))
        navigateDiscussion("/operator");
      const url = new URL(window.location.href);
      if (url.searchParams.get("section") === "networking") {
        url.searchParams.delete("section");
        url.searchParams.delete("tab");
      }
      if (section === "long-term-activities")
        url.searchParams.set("section", section);
      else if (url.searchParams.get("section") === "long-term-activities")
        url.searchParams.delete("section");
      if (section === "preparation-import") {
        url.searchParams.set("section", section);
      } else if (url.searchParams.get("section") === "preparation-import") {
        url.searchParams.delete("section");
      }
      window.history.replaceState({}, "", url);
      window.dispatchEvent(new PopStateEvent("popstate"));
      setSection(section);
      return true;
    },
    [],
  );
  const deckSelectionLock = useRef(false);
  const [deckSelecting, setDeckSelecting] = useState(false);
  async function selectCurrentClassDeck(
    deckId: string | null,
    recovering = false,
  ) {
    if (!detail || !accountId || deckSelectionLock.current || preparationSaving)
      throw new Error("Deck selection unavailable");
    deckSelectionLock.current = true;
    setDeckSelecting(true);
    const selectedCourseId = courseId;
    const selectedAccountId = accountId;
    const sessionId = detail.session.class_session_id;
    const current = () =>
      applicationContext.current.accountId === selectedAccountId &&
      applicationContext.current.courseId === selectedCourseId &&
      applicationContext.current.selectedClassSessionId === sessionId;
    const original = currentDeckBindingRecovery(
      selectedAccountId,
      selectedCourseId,
      sessionId,
    );
    const commandVersion = original?.version ?? detail.session.version;
    let bindingAttempted = false;
    let bindingConfirmed = false;
    try {
      const pending = readPendingBinding(
        selectedAccountId,
        selectedCourseId,
        sessionId,
      );
      if ((recovering || original) && !pending)
        throw new RecoveryStorageUnavailableError(
          `class-deck:${selectedCourseId}:${sessionId}`,
        );
      if (
        (original &&
          (original.deckId !== deckId ||
            original.version !== pending?.version)) ||
        (pending && pending.deckId !== deckId)
      )
        throw new StoredCommandConflictError(
          `class-deck:${selectedCourseId}:${sessionId}`,
        );
      if (!current()) throw new Error("Deck target changed");
      bindingAttempted = true;
      await bindCourseDeck(
        writeLease,
        selectedAccountId,
        selectedCourseId,
        sessionId,
        commandVersion,
        deckId,
        recovering || !!original,
      );
      bindingConfirmed = true;
      deckBindingRecovery.current = undefined;
      if (current()) setClassCreationWarning("");
      if (!current()) return;
      await reloadDetail(selectedCourseId, sessionId);
      await preparation.refresh();
      if (!current()) return;
      setDeckSelectionRevision((value) => value + 1);
      setSlideViewRequest((value) => value + 1);
    } catch (error) {
      if (bindingConfirmed) {
        if (current())
          setClassCreationWarning(
            locale === "zh-CN"
              ? "课件选择已完成，但课堂刷新失败。请刷新课堂核对最新状态，无需重发选择。"
              : "Deck selection completed, but the classroom refresh failed. Refresh the classroom; do not resend the selection.",
          );
        return;
      }
      const pending = readPendingBinding(
        selectedAccountId,
        selectedCourseId,
        sessionId,
      );
      const definitive =
        error instanceof ApiClientError &&
        error.status >= 400 &&
        error.status < 500 &&
        ![401, 403].includes(error.status);
      if (
        !bindingConfirmed &&
        (pending ||
          (!definitive &&
            (original ||
              (bindingAttempted &&
                !(error instanceof RecoveryStorageUnavailableError)))))
      ) {
        deckBindingRecovery.current = {
          accountId: selectedAccountId,
          courseId: selectedCourseId,
          classSessionId: sessionId,
          version: pending?.version ?? commandVersion,
          deckId: pending ? pending.deckId : deckId,
        };
      } else if (!bindingConfirmed) {
        deckBindingRecovery.current = undefined;
      }
      throw error;
    } finally {
      deckSelectionLock.current = false;
      if (current()) {
        setDeckSelecting(false);
        setDeckBindingPending(
          !!currentDeckBindingRecovery(
            selectedAccountId,
            selectedCourseId,
            sessionId,
          ),
        );
      }
    }
  }
  const classroomToolsOpen =
    workspaceGroup(activeSection) === "class" && activeSection !== "overview";
  useEffect(() => {
    const dialog = workspaceDialog.current;
    if (!dialog) return;
    const accountFocus = document.activeElement?.closest("header details")
      ? document.activeElement
      : null;
    const returningFromTool =
      dialog.matches(":modal") && activeSection === "overview";
    if (classroomToolsOpen) {
      if (!dialog.matches(":modal")) {
        if (dialog.open) dialog.close();
        dialog.showModal();
      }
    } else {
      if (dialog.open) dialog.close();
      if (workspaceGroup(activeSection) !== "class") dialog.show();
    }
    const opener = classroomToolOpener.current;
    if (returningFromTool && opener?.isConnected && !dialog.contains(opener)) {
      opener.focus({ preventScroll: true });
      if (document.activeElement === opener) return;
    }
    // Showing the newly mounted nonmodal workspace can move focus by itself.
    // Restore the account control that owned focus before that DOM transition.
    if (accountFocus instanceof HTMLElement && accountFocus.isConnected) {
      accountFocus.focus({ preventScroll: true });
      return;
    }
    // Establish workspace focus before a specific action's focus request runs.
    document
      .getElementById(
        activeSection === "overview"
          ? "operator-current-task-heading"
          : activeSection === "templates"
            ? "operator-template-heading"
            : activeSection === "quiz-library"
              ? "quiz-library-heading"
              : "operator-selected-workspace-heading",
      )
      ?.focus({ preventScroll: true });
  }, [activeSection, classroomToolsOpen, courses.kind]);
  const [scopedSurveyState, setScopedSurveyState] = useState<{
    readonly classSessionId: string;
    readonly state: SurveyPresentationState;
    readonly summary?: ActivitySummary | undefined;
  }>({ classSessionId: "", state: "loading" });
  const [scopedNetworkingState, setScopedNetworkingState] = useState<{
    readonly classSessionId: string;
    readonly state: ProfileGraphPresentationState;
    readonly summary?: ActivitySummary | undefined;
  }>({ classSessionId: "", state: "loading" });
  const [scopedLivePollState, setScopedLivePollState] = useState<{
    readonly classSessionId: string;
    readonly state: LivePollPresentationState;
    readonly summary?: ActivitySummary | undefined;
  }>({ classSessionId: "", state: "loading" });
  const [surveyConfigurationOpen, setSurveyConfigurationOpen] = useState(false);
  const [surveyInstanceRevision, setSurveyInstanceRevision] = useState(0);
  const [templateLibraryVersion, setTemplateLibraryVersion] = useState(0);
  const detailRequestEpoch = useRef(0);
  const sessionListRequestEpoch = useRef(0);
  const accountId = signedInSession?.account_id;
  // The authoring outline and the live view have independent fold preferences.
  const [directoryChoice, setDirectoryChoice] = useState({
    accountId: accountId ?? "", prep: true, class: false,
  });
  const directoryMode = workspaceGroup(activeSection) === "prep" ? "prep" : "class";
  const directoryOpen = directoryChoice.accountId === accountId
    ? directoryChoice[directoryMode] : directoryMode === "prep";
  const templateApplyInFlight = useRef(false);
  const classSessionCommandInFlight = useRef(false);
  const templateRecovery = useRef<TemplateApplicationRecovery | undefined>(
    undefined,
  );
  const templateScope = `${accountId}:${courseId}:${detail?.session.class_session_id ?? ""}:${templateActivityKind}`;
  const templateScopeRef = useRef(templateScope);
  templateScopeRef.current = templateScope;
  const templateMounted = useRef(true);
  const [templateRecoveryState, setTemplateRecoveryState] =
    useState<TemplateApplicationRecovery>();
  const templateNeedsRecovery = templateRecoveryState?.scope === templateScope;
  useEffect(() => {
    templateMounted.current = true;
    return () => {
      templateMounted.current = false;
    };
  }, []);
  useEffect(() => {
    const recovery = readTemplateRecovery();
    templateRecovery.current = recovery;
    setTemplateRecoveryState(recovery);
  }, [templateScope, detail?.session.state]);
  const coursesRequestEpoch = useRef(0);
  const courseIdRef = useRef(courseId);
  courseIdRef.current = courseId;
  const focusAfterUpdate = useFocusAfterUpdate();
  const selectedClassSessionId = detail?.session.class_session_id;
  libraryGuardContext.current = {
    accountId: accountId ?? "",
    courseId,
    classSessionId: selectedClassSessionId ?? "",
    preparationPending: preparation.pending,
    preparationBusy: preparation.busy,
    templatePending: templateNeedsRecovery,
  };
  useEffect(() => {
    const cached = deckBindingRecovery.current;
    if (
      cached &&
      (cached.accountId !== accountId ||
        cached.courseId !== courseId ||
        cached.classSessionId !== selectedClassSessionId)
    )
      deckBindingRecovery.current = undefined;
    setDeckBindingPending(
      !!(
        accountId &&
        courseId &&
        selectedClassSessionId &&
        currentDeckBindingRecovery(accountId, courseId, selectedClassSessionId)
      ),
    );
  }, [accountId, courseId, selectedClassSessionId, deckSelectionRevision]);
  const storedLibraryOwner = readLibraryRecoveryOwner(
    accountId ?? "",
    courseId,
  );
  const libraryTargetLocked =
    !!storedLibraryOwner ||
    Object.values(libraryLocks).some(Boolean) ||
    deckBindingPending ||
    deckSelecting ||
    preparation.busy ||
    templateNeedsRecovery;
  useEffect(() => {
    if (!libraryTargetLocked) setLibraryNavigationRejected(false);
  }, [libraryTargetLocked]);
  function rejectLockedLibraryNavigation(
    destination?: OperatorWorkspaceSection,
  ) {
    const context = libraryGuardContext.current;
    const storedOwner = readLibraryRecoveryOwner(
      context.accountId,
      context.courseId,
    );
    const binding =
      context.accountId && context.courseId && context.classSessionId
        ? currentDeckBindingRecovery(
            context.accountId,
            context.courseId,
            context.classSessionId,
          )
        : undefined;
    if (
      (!storedOwner || storedOwner === destination) &&
      !Object.values(libraryTargetLocks.current).some(Boolean) &&
      !deckSelectionLock.current &&
      !templateApplyInFlight.current &&
      !context.preparationPending &&
      !context.preparationBusy &&
      !context.templatePending &&
      !binding
    )
      return false;
    setLibraryNavigationRejected(true);
    return true;
  }
  const applicationContext = useRef({
    accountId,
    courseId,
    selectedClassSessionId,
  });
  applicationContext.current = { accountId, courseId, selectedClassSessionId };
  const navigationRevision = useRef(0);

  const handleConsoleSnapshot = useCallback(
    (snapshot: TeachingConsoleSnapshot | undefined) => {
      setConsoleSnapshot(snapshot);
      if (!selectedClassSessionId) return;
      const all = snapshot?.activities;
      const activeStates = new Set([
        "open",
        "locked",
        "profile_open",
        "profile_paused",
        "active",
        "active_paused",
      ]);
      const newestActive = (
        items: NonNullable<TeachingConsoleSnapshot["activities"]> | undefined,
      ) => items?.find((a) => activeStates.has(a.state)) ?? items?.at(-1);
      const live = (kind: string) =>
        newestActive(all?.filter((a) => a.activity_kind === kind));
      const summary = (
        a:
          | NonNullable<TeachingConsoleSnapshot["activities"]>[number]
          | undefined,
      ): ActivitySummary | undefined =>
        a &&
        [
          "open",
          "profile_open",
          "profile_paused",
          "active",
          "active_paused",
        ].includes(a.state)
          ? {
              label: a.title,
              closesAt: a.closes_at,
              serverTime:
                snapshot!.public.server_time ?? new Date().toISOString(),
              teacherControl: a.teacher_control,
              responseCount: a.response_count,
            }
          : undefined;
      const survey = live("exit_pulse"),
        network = live("networking"),
        poll = newestActive(
          all?.filter(
            (a) =>
              a.activity_kind === "live_poll" ||
              a.activity_kind === "learning_signal",
          ),
        );
      if(survey?.state==="open")setDetail(current=>current?.session.class_session_id===selectedClassSessionId && current.session.late_entry_open ? {...current,session:{...current.session,late_entry_open:false}} : current);
      setScopedSurveyState({
        classSessionId: selectedClassSessionId,
        state: !all
          ? "loading"
          : !survey
            ? "none"
            : (survey.state as SurveyPresentationState),
        summary: summary(survey),
      });
      setScopedNetworkingState({
        classSessionId: selectedClassSessionId,
        state: !all
          ? "loading"
          : !network
            ? "absent"
            : network.state === "ended"
              ? "closed"
              : network.state === "draft"
                ? "draft"
                : "open",
        summary: summary(network),
      });
      setScopedLivePollState({
        classSessionId: selectedClassSessionId,
        state: !all
          ? "loading"
          : !poll
            ? "none"
            : (poll.state as LivePollPresentationState),
        summary: summary(poll),
      });
    },
    [selectedClassSessionId],
  );
  const selectCourse = useCallback((nextCourseId: string) => {
    if (rejectLockedLibraryNavigation()) return;
    if (
      surveyPreparationDirty.current &&
      !window.confirm(
        "仍有未保存的问卷修改，确认切换课程？ / Change course with unsaved questionnaire changes?",
      )
    )
      return;
    if (
      historyPreparationDirty.current &&
      !window.confirm(
        "仍有未保存或未确认的历史课堂操作，确认切换课程？ / Change course with unsaved history classroom changes?",
      )
    )
      return;
    if (
      deckPreparationDirty.current &&
      !window.confirm(
        "仍有未保存或未确认的课件操作，确认切换课程？ / Change course with unsaved or unconfirmed deck changes?",
      )
    )
      return;
    if (
      quizPreparationDirty.current &&
      !window.confirm(
        "仍有未保存或未确认的试卷操作，确认切换课程？ / Change course with unsaved or unconfirmed exam changes?",
      )
    )
      return;
    setClassCreationWarning("");
    setCreationDraft({ courseId: nextCourseId, week: "", title: "" });
    courseIdRef.current = nextCourseId;
    detailRequestEpoch.current += 1;
    setDetail(undefined);
    setSessions([]);
    setCourseRead({ kind: "idle" });
    setScopedSurveyState({ classSessionId: "", state: "loading" });
    setScopedNetworkingState({ classSessionId: "", state: "loading" });
    setScopedLivePollState({ classSessionId: "", state: "loading" });
    setSurveyConfigurationOpen(false);
    setConfirmation(undefined);
    setMessage(undefined);
    setTeachingGroups([]);
    setTeachingGroupId("");
    setTeachingGroupsState("loading");
    setCourseId(nextCourseId);
  }, []);

  const reloadCourses = useCallback(async () => {
    const epoch = ++coursesRequestEpoch.current;
    setCourses({ kind: "loading" });
    try {
      const result = await loadOperatorCourses();
      if (epoch !== coursesRequestEpoch.current) return;
      setCourses({ kind: "ready", courses: result.courses });
      const saved = readWorkspaceSelection(accountId);
      const importUrl = new URL(window.location.href);
      const importCourse =
        importUrl.searchParams.get("section") === "preparation-import"
          ? result.courses.find(
              (c) =>
                c.course_id === importUrl.searchParams.get("import-course"),
            )
          : undefined;
      const savedCourse = result.courses.find(
        (course) => course.course_id === saved?.courseId,
      );
      if (saved && !savedCourse) {
        clearWorkspaceSelection(accountId);
        setMessage({
          key: "operator.course.selectionUnavailable",
          tone: "info",
        });
      }
      setCourseId((current) =>
        result.courses.some((course) => course.course_id === current)
          ? current
          : (importCourse?.course_id ??
            savedCourse?.course_id ??
            result.courses[0]?.course_id ??
            ""),
      );
    } catch (error) {
      if (epoch !== coursesRequestEpoch.current) return;
      setCourses({
        kind: "error",
        message: apiErrorMessage(error),
        unauthenticated:
          error instanceof ApiClientError && error.code === "unauthenticated",
      });
    }
  }, [accountId]);

  const readTeachingGroups = useCallback(async (selectedCourseId: string) => {
    setTeachingGroupsState("loading");
    try {
      const result = await listTeachingGroups(selectedCourseId, clientOptions);
      if (courseIdRef.current !== selectedCourseId) return;
      setTeachingGroups(result.teaching_groups);
      setTeachingGroupId((current) =>
        result.teaching_groups.some(
          (group) => group.teaching_group_id === current,
        )
          ? current
          : (result.teaching_groups.find((group) => group.is_default)
              ?.teaching_group_id ??
            result.teaching_groups[0]?.teaching_group_id ??
            ""),
      );
      setTeachingGroupsState(result.teaching_groups.length ? "ready" : "error");
    } catch {
      if (courseIdRef.current !== selectedCourseId) return;
      setTeachingGroups([]);
      setTeachingGroupId("");
      setTeachingGroupsState("error");
    }
  }, []);

  const readCourse = useCallback(async (selectedCourseId: string) => {
    setCourseRead({ kind: "loading" });
    try {
      const result = await loadOperatorCourse(selectedCourseId);
      if (courseIdRef.current !== selectedCourseId) return;
      setCourseRead({
        kind: "ready",
        course: result.detail.course,
        members: result.roster.members,
      });
    } catch (error) {
      if (courseIdRef.current !== selectedCourseId) return;
      setCourseRead({ kind: "error", message: apiErrorMessage(error) });
    }
  }, []);

  const reloadSessions = useCallback(async (selectedCourseId: string) => {
    if (!selectedCourseId) return;
    const epoch = ++sessionListRequestEpoch.current;
    try {
      const result = await loadClassSessions(selectedCourseId);
      if (
        courseIdRef.current !== selectedCourseId ||
        epoch !== sessionListRequestEpoch.current
      )
        return;
      setSessions(result.class_sessions);
      return result.class_sessions;
    } catch (error) {
      if (
        courseIdRef.current !== selectedCourseId ||
        epoch !== sessionListRequestEpoch.current
      )
        return;
      setMessage(apiErrorMessage(error));
    }
  }, []);

  useEffect(() => {
    if (preparation.snapshot) void reloadSessions(courseId);
  }, [
    courseId,
    preparation.snapshot?.revision,
    preparation.snapshot?.confirmed_revision,
    reloadSessions,
  ]);

  const reloadDetail = useCallback(
    async (selectedCourseId: string, sessionId: string) => {
      if (courseIdRef.current !== selectedCourseId) return;
      const epoch = ++detailRequestEpoch.current;
      try {
        const [session, attendance, available] = await Promise.all([
          loadClassSession(selectedCourseId, sessionId),
          loadAttendance(selectedCourseId, sessionId),
          loadClassSessions(selectedCourseId),
        ]);
        const launch = checkInIsOpen(session)
          ? await loadLaunchPackage(selectedCourseId, sessionId)
              .then((value) => ({ value, failed: false }))
              .catch((error: unknown) => ({
                value: undefined,
                failed: !(
                  error instanceof ApiClientError &&
                  [404, 409, 410].includes(error.status)
                ),
              }))
          : { value: undefined, failed: false };
        if (
          courseIdRef.current !== selectedCourseId ||
          epoch !== detailRequestEpoch.current
        )
          return;
        if (
          !available.class_sessions.some(
            (item) => item.class_session_id === sessionId,
          )
        ) {
          setDetail(undefined);
          clearWorkspaceSelection(accountId);
          return;
        }
        saveWorkspaceSelection(accountId, {
          courseId: selectedCourseId,
          sessionId,
        });
        window.dispatchEvent(new Event("pulse-selection"));
        setDetail((current) => ({
          session,
          attendance,
          launch: launch.value,
          launchFailed: launch.failed,
          displayGrant:
            session.state !== "completed" &&
            current?.session.class_session_id === sessionId
              ? current.displayGrant
              : undefined,
        }));
      } catch (error) {
        if (
          courseIdRef.current !== selectedCourseId ||
          epoch !== detailRequestEpoch.current
        )
          return;
        if (
          error instanceof ApiClientError &&
          [403, 404].includes(error.status)
        ) {
          setDetail(undefined);
          clearWorkspaceSelection(accountId);
          setMessage({
            key: "operator.course.selectionUnavailable",
            tone: "info",
          });
        } else {
          if (error instanceof ApiClientError && error.status === 401) {
            setDetail(undefined);
            requestSessionRecheck();
          }
          setMessage(apiErrorMessage(error));
        }
      }
    },
    [accountId],
  );

  const refreshSelectedSessionAuthority = useCallback(async () => {
    if (!courseId || !selectedClassSessionId) return;
    await reloadDetail(courseId, selectedClassSessionId);
  }, [courseId, reloadDetail, selectedClassSessionId]);

  const selectSession = useCallback(
    (sessionId: string) => {
      if (rejectLockedLibraryNavigation()) return;
      setDetail(undefined);
      setConfirmation(undefined);
      setMessage(undefined);
      setScopedSurveyState({ classSessionId: sessionId, state: "loading" });
      setScopedNetworkingState({
        classSessionId: sessionId,
        state: "loading",
      });
      setScopedLivePollState({ classSessionId: sessionId, state: "loading" });
      setSurveyConfigurationOpen(false);
      return reloadDetail(courseId, sessionId);
    },
    [courseId, reloadDetail],
  );
  const changeLibraryClass = useCallback(() => {
    document.getElementById("operator-class")?.focus();
  }, []);
  function viewLibraryClass(classSessionId: string) {
    if (
      !sessions.some(
        (session) => session.class_session_id === classSessionId,
      ) ||
      !setActiveSection("preparation")
    )
      return;
    if (detail?.session.class_session_id !== classSessionId)
      void selectSession(classSessionId);
    focusAfterUpdate("operator-class");
  }
  async function retryOriginalPreparation() {
    try {
      await preparation.retry();
      const recovery = readTemplateRecovery();
      templateRecovery.current = recovery;
      setTemplateRecoveryState(recovery);
    } catch (error) {
      setMessage(apiErrorMessage(error));
    }
  }

  useEffect(() => {
    void reloadCourses();
    return () => {
      coursesRequestEpoch.current++;
      detailRequestEpoch.current++;
    };
  }, [reloadCourses]);

  useEffect(() => {
    detailRequestEpoch.current += 1;
    setSessions([]);
    setDetail(undefined);
    setCourseRead({ kind: "idle" });
    setScopedSurveyState({ classSessionId: "", state: "loading" });
    setScopedNetworkingState({ classSessionId: "", state: "loading" });
    setScopedLivePollState({ classSessionId: "", state: "loading" });
    setSurveyConfigurationOpen(false);
    setTeachingGroups([]);
    setTeachingGroupId("");
    setTeachingGroupsState("loading");
    const epoch = detailRequestEpoch.current;
    let disposed = false;
    if (courseId) {
      void Promise.all([
        reloadSessions(courseId),
        readCourse(courseId),
        readTeachingGroups(courseId),
      ]).then(async ([available]) => {
        if (disposed || epoch !== detailRequestEpoch.current || !available)
          return;
        const saved = readWorkspaceSelection(accountId);
        if (!saved || saved.courseId !== courseId) return;
        const restored = available.find(
          (session) => session.class_session_id === saved.sessionId,
        );
        if (!restored) {
          clearWorkspaceSelection(accountId);
          setMessage({
            key: "operator.course.selectionUnavailable",
            tone: "info",
          });
          return;
        }
        await reloadDetail(courseId, restored.class_session_id);
        if (disposed) return;
        if (restored.state === "draft" && !restored.preparation_summary?.ready && activeSectionRef.current === "overview") setSection("preparation");
        if (restored.state === "completed")
          setMessage({
            key: "operator.course.selectionCompleted",
            tone: "info",
          });
      });
    }
    return () => {
      disposed = true;
    };
  }, [
    accountId,
    courseId,
    readCourse,
    reloadSessions,
    readTeachingGroups,
    reloadDetail,
  ]);

  useEffect(() => {
    if (!courseId || !detail) return;
    const sessionId = detail.session.class_session_id;
    const timer = window.setInterval(() => {
      void reloadDetail(courseId, sessionId);
    }, 10_000);
    const sync = () => void reloadDetail(courseId,sessionId);
    window.addEventListener("pulse-peer-update",sync);
    return () => {
      window.removeEventListener("pulse-peer-update",sync);
      window.clearInterval(timer);
    };
  }, [courseId, detail, reloadDetail]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (busy) return;
    const data = new FormData(form);
    const selectedCourseId = courseId;
    const groupId = String(data.get("teaching-group") ?? "");
    const group = teachingGroups.find(
      (item) => item.teaching_group_id === groupId,
    );
    const week = Number(data.get("week"));
    const title =
      String(data.get("session-title") ?? "").trim() ||
      `${group?.display_name ?? "Session"} · Week ${week}`;
    if (
      !selectedCourseId ||
      !group ||
      !Number.isSafeInteger(week) ||
      week < 1 ||
      week > 2147483647
    )
      return;
    setBusy(true);
    setMessage(undefined);
    try {
      const session = await createSession(writeLease, selectedCourseId, {
        title,
        synthetic: !formalAuthentication,
        teaching_group_id: groupId,
        week,
      });
      if (courseIdRef.current !== selectedCourseId) return;
      const selectedDeck = String(data.get("course-deck") ?? "");
      const initialize = {
        action: "initialize" as const,
        defaults_locale:
          locale === "zh-CN" ? ("zh-CN" as const) : ("en" as const),
        expected_revision: 0,
      };
      try {
        await runStoredIdempotentCommand(
          writeLease,
          `preparation:v2:${accountId}:${selectedCourseId}:${session.class_session_id}`,
          initialize,
          (csrf, key) =>
            changeClassroomPreparation(
              selectedCourseId,
              session.class_session_id,
              initialize,
              csrf,
              key,
              clientOptions,
            ),
          () =>
            readClassroomPreparation(
              selectedCourseId,
              session.class_session_id,
              clientOptions,
            ),
        );
      } finally {
        if (courseIdRef.current === selectedCourseId) {
          await reloadSessions(selectedCourseId);
          if (courseIdRef.current === selectedCourseId)
            await reloadDetail(selectedCourseId, session.class_session_id);
        }
      }
      if (courseIdRef.current !== selectedCourseId) return;
      setClassCreationWarning("");
      if (selectedDeck) {
        try {
          await bindCourseDeck(
            writeLease,
            accountId ?? "",
            selectedCourseId,
            session.class_session_id,
            session.version,
            selectedDeck,
          );
          deckBindingRecovery.current = undefined;
          setDeckBindingPending(false);
          setDeckSelectionRevision(value=>value+1);
          await reloadDetail(selectedCourseId, session.class_session_id);
        } catch {
          setClassCreationWarning(
            locale === "zh-CN"
              ? "课堂已创建；课件选择尚未确认。请在备课的活动清单中重试原选择，无需再创建课堂。"
              : "Class created; deck selection is unconfirmed. Retry the original selection in the preparation activity list; do not create another class.",
          );
        }
      }
      setMessage({ key: "operator.course.created", tone: "success" });
      form.reset();
      setCreationDraft({ courseId: selectedCourseId, week: "", title: "" });
      setActiveSection("preparation");
      focusAfterUpdate("operator-selected-workspace-heading");
    } catch (error) {
      if (courseIdRef.current !== selectedCourseId) return;
      setMessage(apiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function readTemplateRecovery(): TemplateApplicationRecovery | undefined {
    if (!accountId || !detail) return;
    if (detail.session.state === "active") {
      const pending = readPendingTemplateApplication(
        writeLease,
        accountId,
        courseId,
        detail.session.class_session_id,
        templateActivityKind,
      );
      if (!pending) return;
      return {
        scope: templateScope,
        ...(pending.definitionId ? { definitionId: pending.definitionId } : {}),
        ...(pending.retry ? { run: pending.retry } : {}),
      };
    }
    const key = `preparation:v2:${accountId}:${courseId}:${detail.session.class_session_id}`;
    const saved = readStoredIdempotentCommands(key).find(
      (command) => command.storageKey === key,
    );
    const command = saved?.payload as PreparationCommand | undefined;
    if (
      command?.action !== "apply_template" ||
      command.activity_kind !== templateActivityKind
    )
      return;
    return {
      scope: templateScope,
      definitionId: command.survey_definition_id,
      run: () => preparation.execute(command),
    };
  }

  async function applyTemplate(
    definition?: SurveyDefinition,
    recover = false,
  ): Promise<string | undefined> {
    if (
      !templateMounted.current ||
      templateScopeRef.current !== templateScope ||
      templateApplyInFlight.current ||
      !accountId ||
      !detail ||
      ["active", "completed"].includes(detail.session.state) ||
      (definition && definition.course_id !== courseId)
    )
      throw new Error("template_target_not_ready");
    const scope = templateScope;
    const prior =
      templateRecovery.current?.scope === scope
        ? templateRecovery.current
        : readTemplateRecovery();
    if (prior) {
      templateRecovery.current = prior;
      setTemplateRecoveryState(prior);
    }
    if (
      prior &&
      (!recover ||
        prior.scope !== scope ||
        (definition && prior.definitionId !== definition.survey_definition_id))
    )
      throw new Error("template_recovery_required");
    if ((recover && !prior?.run) || (!prior && !definition))
      throw new Error("template_recovery_unavailable");
    const selectedCourseId = courseId;
    const selectedSessionId = detail.session.class_session_id;
    let operation: () => Promise<unknown>;
    if (prior?.run) operation = prior.run;
    else if (detail.session.state !== "active") {
      const revision = preparation.currentRevision();
      if (revision === undefined) throw new Error("preparation_not_ready");
      const body = {
        action: "apply_template" as const,
        expected_revision: revision,
        activity_kind: templateActivityKind,
        survey_definition_id: definition!.survey_definition_id,
        template_version: definition!.version,
        ...(templateActivityKind === "exit_pulse"
          ? { replace_existing: true }
          : {}),
      };
      operation = () => preparation.execute(body);
    } else {
      operation =
        templateActivityKind === "live_poll"
          ? () =>
              createLivePollActivity(
                writeLease,
                accountId,
                selectedCourseId,
                selectedSessionId,
                definition!.survey_definition_id,
                null,
              )
          : () =>
              createSurveyPulse(
                writeLease,
                selectedCourseId,
                selectedSessionId,
                definition!.survey_definition_id,
              );
    }
    templateApplyInFlight.current = true;
    setBusy(true);
    setMessage(undefined);
    try {
      await operation();
      if (!templateMounted.current || templateScopeRef.current !== scope)
        return;
      templateRecovery.current = undefined;
      setTemplateRecoveryState(undefined);
      setSurveyInstanceRevision((value) => value + 1);
      setMessage({ key: "operator.template.applied", tone: "success" });
      return prior?.definitionId ?? definition?.survey_definition_id;
    } catch (error) {
      if (templateMounted.current && templateScopeRef.current === scope) {
        const saved = readTemplateRecovery();
        const definiteRejection =
          error instanceof RecoveryStorageUnavailableError ||
          (error instanceof ApiClientError &&
            error.status >= 400 &&
            error.status < 500);
        // Stored command authority decides whether an operation is unresolved.
        // An authentication rejection must not erase its original recovery.
        templateRecovery.current =
          saved ??
          (error instanceof RecoveryStorageUnavailableError && prior
            ? prior
            : undefined) ??
          (definiteRejection
            ? undefined
            : error instanceof StoredCommandConflictError
              ? { scope }
              : {
                  scope,
                  definitionId:
                    prior?.definitionId ?? definition!.survey_definition_id,
                  run: operation,
                });
        setTemplateRecoveryState(templateRecovery.current);
      }
      throw error;
    } finally {
      templateApplyInFlight.current = false;
      if (templateMounted.current) setBusy(false);
    }
  }

  async function run(
    action: (version: number) => Promise<unknown>,
    success: MessageKey,
  ): Promise<boolean> {
    if (!detail || !courseId || classSessionCommandInFlight.current)
      return false;
    classSessionCommandInFlight.current = true;
    const selectedCourseId = courseId;
    const selectedSessionId = detail.session.class_session_id;
    const selectedVersion = detail.session.version;
    const navigation = navigationRevision.current;
    const current = () =>
      applicationContext.current.accountId === accountId &&
      applicationContext.current.courseId === selectedCourseId &&
      applicationContext.current.selectedClassSessionId === selectedSessionId &&
      navigationRevision.current === navigation;
    setBusy(true);
    setMessage(undefined);
    try {
      await action(selectedVersion);
      if (!current()) return false;
      await Promise.all([
        reloadSessions(selectedCourseId),
        reloadDetail(selectedCourseId, selectedSessionId),
      ]);
      if (!current()) return false;
      setMessage({ key: success, tone: "success" });
      focusAfterUpdate("operator-current-task-heading");
      return true;
    } catch (error) {
      if (!current()) return false;
      setMessage(apiErrorMessage(error));
      if (
        error instanceof ApiClientError &&
        error.code === "preparation_not_confirmed"
      )
        await preparation.refresh();
      return false;
    } finally {
      classSessionCommandInFlight.current = false;
      setBusy(false);
    }
  }

  async function issueGrant() {
    if (!detail || !courseId) return;
    const selectedCourseId = courseId;
    const selectedSessionId = detail.session.class_session_id;
    setBusy(true);
    setMessage(undefined);
    try {
      const displayGrant = await issueDisplayGrant(
        writeLease,
        selectedCourseId,
        selectedSessionId,
        { ttl_ms: classroomDisplayGrantTtlMs },
      );
      if (courseIdRef.current !== selectedCourseId) return;
      setDetail((current) =>
        current?.session.class_session_id === selectedSessionId
          ? { ...current, displayGrant }
          : current,
      );
      setMessage({ key: "operator.session.displayIssued", tone: "success" });
      focusAfterUpdate("operator-current-task-heading");
    } catch (error) {
      if (courseIdRef.current !== selectedCourseId) return;
      setMessage(apiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function revokeGrant(): Promise<boolean> {
    if (!detail?.displayGrant || !courseId) return false;
    const selectedCourseId = courseId;
    const selectedSessionId = detail.session.class_session_id;
    const selectedDisplayGrantId = detail.displayGrant.display_grant_id;
    setBusy(true);
    setMessage(undefined);
    try {
      await revokeDisplayGrant(
        writeLease,
        selectedCourseId,
        selectedSessionId,
        selectedDisplayGrantId,
      );
      if (courseIdRef.current !== selectedCourseId) return false;
      setDetail((current) =>
        current?.session.class_session_id === selectedSessionId
          ? { ...current, displayGrant: undefined }
          : current,
      );
      setMessage({ key: "operator.session.displayRevoked", tone: "success" });
      focusAfterUpdate("operator-current-task-heading");
      return true;
    } catch (error) {
      if (courseIdRef.current !== selectedCourseId) return false;
      setMessage(apiErrorMessage(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function removeSyntheticSession(): Promise<boolean> {
    if (!detail || !courseId) return false;
    const selectedCourseId = courseId;
    const selectedSessionId = detail.session.class_session_id;
    setBusy(true);
    setMessage(undefined);
    try {
      await deleteSession(writeLease, selectedCourseId, selectedSessionId);
      if (courseIdRef.current !== selectedCourseId) return false;
      setDetail(undefined);
      await reloadSessions(selectedCourseId);
      if (courseIdRef.current !== selectedCourseId) return false;
      setMessage({ key: "operator.course.deleted", tone: "success" });
      focusAfterUpdate("operator-context-heading");
      return true;
    } catch (error) {
      if (courseIdRef.current !== selectedCourseId) return false;
      setMessage(apiErrorMessage(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function confirmAction() {
    if (!detail || !confirmation) return;
    let succeeded = false;
    if (
      confirmation === "complete" ||
      confirmation === "complete-without-survey"
    ) {
      const currentNetworkingState =
        scopedNetworkingState.classSessionId === detail.session.class_session_id
          ? scopedNetworkingState.state
          : "loading";
      if (
        detail.session.state !== "active" ||
        !networkingCompletionAvailable(currentNetworkingState)
      ) {
        setConfirmation(undefined);
        return;
      }
      succeeded = await run(
        (version) =>
          complete(
            writeLease,
            courseId,
            detail.session.class_session_id,
            version,
          ),
        "operator.session.completeConfirmed",
      );
    } else if (confirmation === "delete") {
      succeeded = await removeSyntheticSession();
    } else if (confirmation === "revoke-display") {
      succeeded = await revokeGrant();
    } else {
      succeeded = await run(
        (version) =>
          revokeEntry(
            writeLease,
            courseId,
            detail.session.class_session_id,
            version,
          ),
        "operator.session.joinRevoked",
      );
    }
    if (succeeded) {
      const focusId =
        confirmation === "delete"
          ? "operator-context-heading"
          : "operator-current-task-heading";
      setConfirmation(undefined);
      focusAfterUpdate(focusId);
    }
  }

  const courseOptions = courses.kind === "ready" ? courses.courses : [];
  const courseStatus =
    courses.kind === "loading" ? (
      <Status heading={t("operator.course.loading")}>
        {t("operator.course.loading")}
      </Status>
    ) : courses.kind === "error" ? (
      <Status
        alert={!courses.unauthenticated}
        heading={t(
          courses.unauthenticated
            ? "operator.course.signInRequired"
            : "operator.course.unavailable",
        )}
      >
        <Notice tone="error">{t(courses.message.key)}</Notice>
        <Button onClick={() => void reloadCourses()} variant="secondary">
          {t(
            courses.unauthenticated
              ? "operator.course.checkAccess"
              : "operator.course.reload",
          )}
        </Button>
      </Status>
    ) : null;

  const currentClassSessionId = detail?.session.class_session_id ?? "";
  const surveyState =
    scopedSurveyState.classSessionId === currentClassSessionId
      ? scopedSurveyState.state
      : "loading";
  const networkingState =
    scopedNetworkingState.classSessionId === currentClassSessionId
      ? scopedNetworkingState.state
      : "loading";
  const livePollState =
    scopedLivePollState.classSessionId === currentClassSessionId
      ? scopedLivePollState.state
      : "loading";
  const sessionInputActive = detail?.session.state === "active";
  const surveyOpenAvailable =
    sessionInputActive &&
    inputActivityAvailable(livePollState) &&
    inputActivityAvailable(networkingState);
  const livePollOpenAvailable =
    sessionInputActive &&
    inputActivityAvailable(surveyState) &&
    inputActivityAvailable(networkingState);
  const networkingOpenAvailable =
    sessionInputActive &&
    inputActivityAvailable(surveyState) &&
    inputActivityAvailable(livePollState);
  const activityCopy = inputActivityBlockedCopy(locale);
  const surveyActivityBlockedReason = !sessionInputActive
    ? activityCopy.classNotActiveOpen
    : !inputActivityAvailable(livePollState)
      ? livePollState === "open"
        ? activityCopy.feedbackOpenBlocksExitPulse
        : activityCopy.feedbackUnknownBlocksExitPulse
      : !inputActivityAvailable(networkingState)
        ? networkingState === "open"
          ? activityCopy.networkingOpenBlocksExitPulse
          : activityCopy.networkingUnknownBlocksExitPulse
        : undefined;
  const livePollActivityBlockedReason = !sessionInputActive
    ? activityCopy.classNotActiveStart
    : !inputActivityAvailable(surveyState)
      ? surveyState === "open"
        ? activityCopy.exitPulseOpenBlocksFeedback
        : activityCopy.exitPulseUnknownBlocksFeedback
      : !inputActivityAvailable(networkingState)
        ? networkingState === "open"
          ? activityCopy.networkingOpenBlocksFeedback
          : activityCopy.networkingUnknownBlocksFeedback
        : undefined;
  const phase = detail
    ? phaseFor(detail.session.state, surveyState)
    : "checkin";
  const dialog =
    detail && confirmation ? confirmationCopy(confirmation) : undefined;

  const createForm = (
    <ClassSessionCreateForm
      courses={courseOptions}
      courseId={courseId}
      groups={teachingGroups}
      groupsState={teachingGroupsState}
      groupId={teachingGroupId}
      busy={busy}
      formal={formalAuthentication}
      onCourse={selectCourse}
      onGroup={setTeachingGroupId}
      onRetry={() => void readTeachingGroups(courseId)}
      onCreate={(event) => void create(event)}
      draft={
        creationDraft.courseId === courseId
          ? creationDraft
          : { week: "", title: "" }
      }
      onDraftChange={(change) =>
        setCreationDraft((current) => ({
          ...(current.courseId === courseId
            ? current
            : { week: "", title: "" }),
          ...change,
          courseId,
        }))
      }
    />
  );

  const classroomReady = (session: ClassSessionView) =>
    session.state === "active" ||
    session.state === "completed" ||
    (session.class_session_id === detail?.session.class_session_id &&
    preparation.snapshot
      ? preparation.snapshot.confirmed_revision != null &&
        preparation.snapshot.confirmed_revision ===
          preparation.snapshot.revision
      : session.preparation_summary?.ready === true);
  const selectableSessions =
    workspaceGroup(activeSection) === "class"
      ? sessions.filter(classroomReady)
      : sessions;
  const selectedClassAllowed =
    workspaceGroup(activeSection) !== "class" ||
    Boolean(detail && classroomReady(detail.session));
  const surveyLibraryBlockedReason = !detail
    ? t("operator.template.noClassroom")
    : ["active", "completed"].includes(detail.session.state)
      ? locale === "zh-CN"
        ? "已开始或已结束课堂不可添加问卷"
        : "Started or completed classrooms cannot accept questionnaires"
      : busy || preparation.busy || !preparation.snapshot
        ? t("common.working")
        : undefined;
  const pendingClassDeckBinding =
    accountId && detail
      ? currentDeckBindingRecovery(
          accountId,
          courseId,
          detail.session.class_session_id,
        )
      : undefined;
  const assistantPolicy =
    detail &&
    workspaceGroup(activeSection) === "class" &&
    detail.session.state === "active" &&
    selectedClassAllowed &&
    accountId &&
    courseRead.kind === "ready" ? (
      <AssistantPolicyControl
        onAttentionChange={handlePolicyAttention}
        key={`policy:${accountId}:${courseId}:${detail.session.class_session_id}`}
        accountId={accountId}
        courseId={courseId}
        classSessionId={detail.session.class_session_id}
        canManage={showsCoursePermission(
          courseRead.course,
          "classroom.assistant_policy.manage",
        )}
      />
    ) : null;
  const classSelector = (
    <div className={styles.classSelector}>
      <label htmlFor="operator-class">
        {["templates", "deck-library", "quiz-library"].includes(activeSection)
          ? locale === "zh-CN"
            ? "当前课堂"
            : "Current classroom"
          : t("operator.course.chooseClass")}
      </label>
      <select
        disabled={
          busy ||
          libraryTargetLocked ||
          !courseId ||
          selectableSessions.length === 0
        }
        id="operator-class"
        title={detail ? [detail.session.title, detail.session.teaching_group_name, t(stateMessageKey(detail.session.state))].filter(Boolean).join(" · ") : undefined}
        onChange={(event) => void selectSession(event.target.value)}
        value={
          selectedClassAllowed ? (detail?.session.class_session_id ?? "") : ""
        }
      >
        <option disabled value="">
          —
        </option>
        {selectableSessions.map((session) => (
          <option
            key={session.class_session_id}
            value={session.class_session_id}
          >
            {session.title}
            {session.teaching_group_name &&
            !session.title.includes(session.teaching_group_name)
              ? ` · ${session.teaching_group_name}`
              : ""}
            {session.week != null &&
            !/第\s*\d+\s*周|Week\s*\d+/i.test(session.title)
              ? ` · Week ${session.week}`
              : ""}
            {detail?.session.class_session_id !== session.class_session_id &&
              ` · ${t(stateMessageKey(session.state))}`}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <section
      className={styles.workspace}
      aria-busy={busy}
      data-workspace={workspaceGroup(activeSection)}
    >
      <OperatorNavigation
        key={accountId ?? "anonymous"}
        accountId={accountId ?? ""}
        active={activeSection}
        configurationTab={configurationTab}
        onSelect={(section, tab) => {
          if (!setActiveSection(section)) return;
          if (tab) setConfigurationTab(tab);
          navigationRevision.current++;
          requestAnimationFrame(() =>
            document
              .getElementById(
                section === "overview"
                  ? "operator-current-task-heading"
                  : section === "course-roster"
                    ? "teacher-configuration-heading"
                    : "operator-selected-workspace-heading",
              )
              ?.focus({ preventScroll: true }),
          );
        }}
      />
      <div className={styles.workspaceMain}>
        {workspaceGroup(activeSection) === "config" ? (
          <RoleHeader
            compact
            role="operator"
            titleKey="operator.course.pageTitle"
            actions={<SessionStatus />}
            context={
              <div className={styles.contextBar}>
                <div>
                  <h2 id="operator-context-heading" tabIndex={-1}>
                    {t("operator.course.selectedClass")}
                  </h2>
                </div>
                <div className={styles.contextControls}>
                  <label htmlFor="operator-course">
                    {t("operator.course.selector")}
                  </label>
                  <select
                    id="operator-course"
                    disabled={busy || libraryTargetLocked}
                    onChange={(event) => selectCourse(event.target.value)}
                    value={courseId}
                  >
                    {courseOptions.map((course) => (
                      <option key={course.course_id} value={course.course_id}>
                        {course.display_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            }
          />
        ) : null}
        {(activeSection === "long-term-activities" ? (
          discussionsOpen ? (
            <DiscussionWorkspace
              slots={discussionMaterialSlots}
              audience="teacher"
              onBack={() => navigateDiscussion("/operator")}
            />
          ) : networkingOpen && discussionLocation ? (
            <NetworkingWorkspace tab={networkingTab(discussionLocation)} />
          ) : (
            <LongTermActivities
              onNetworking={() =>
                navigateDiscussion(
                  networkingHref(new URL(window.location.href), "overview"),
                )
              }
              onDiscussions={() =>
                navigateDiscussion("/operator?section=discussions")
              }
            />
          )
        ) : (
          courseStatus
        )) ?? (
          <div className={styles.workspaceContent}>
            {workspaceGroup(activeSection) !== "config" ? (
              <div className={styles.preparationBar}>
                {workspaceGroup(activeSection) === "prep" &&
                !sessions.length ? (
                  <label>
                    {locale === "zh-CN" ? "课程" : "Course"}{" "}
                    <select
                      value={courseId}
                      disabled={busy || libraryTargetLocked}
                      onChange={(event) => selectCourse(event.target.value)}
                    >
                      {courseOptions.map((course) => (
                        <option key={course.course_id} value={course.course_id}>
                          {course.display_name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <strong className={styles.modeTitle}>
                  {workspaceGroup(activeSection) === "prep"
                    ? locale === "zh-CN" ? "备课" : "Prepare"
                    : locale === "zh-CN" ? "上课" : "Teach"}
                </strong>
                {classSelector}
                {workspaceGroup(activeSection) === "prep" ? (
                  <nav className={styles.preparationTabs}
                    aria-label={locale === "zh-CN" ? "备课工作区" : "Preparation workspace"}>
                    <button type="button"
                      aria-current={activeSection === "preparation" ? "page" : undefined}
                      onClick={() => setActiveSection("preparation")}>
                      {locale === "zh-CN" ? "本堂内容" : "Class content"}
                    </button>
                    <ToolDisclosure align="start"
                      active={["templates", "quiz-library", "deck-library"].includes(activeSection)}
                      label={<><ToolIcon name="library" />{locale === "zh-CN" ? "资源库" : "Libraries"}</>}>
                      {([
                        ["deck-library", locale === "zh-CN" ? "课件库" : "Deck library"],
                        ["quiz-library", locale === "zh-CN" ? "Quiz 库" : "Quiz library"],
                        ["templates", locale === "zh-CN" ? "问卷库" : "Survey library"],
                      ] as const).map(([section, label]) => (
                        <button type="button" key={section} data-dismiss-tool
                          aria-current={activeSection === section ? "page" : undefined}
                          onClick={() => setActiveSection(section)}>
                          {label}
                        </button>
                      ))}
                    </ToolDisclosure>
                    <button type="button"
                      aria-current={activeSection === "preparation-import" ? "page" : undefined}
                      onClick={() => setActiveSection("preparation-import")}>
                      {locale === "zh-CN" ? "导入中心" : "Import center"}
                    </button>
                  </nav>
                ) : null}
                <div className={styles.classCommand}>
                  {detail && workspaceGroup(activeSection) === "prep" ? (
                    <PreparationSummary
                      slideCount={
                        consoleSnapshot?.public.class_session_id ===
                        detail.session.class_session_id
                          ? consoleSnapshot.decks.reduce(
                              (total, deck) =>
                                total + deck.package.slides.length,
                              0,
                            )
                          : 0
                      }
                      saving={preparationSaving || classroomCommandBusy}
                      key={detail.session.class_session_id}
                      model={preparation}
                      session={detail.session}
                      onTeach={() => setActiveSection("overview")}
                    />
                  ) : null}
                  {workspaceGroup(activeSection) === "class" ? (
                    detail && selectedClassAllowed ? (
                      <CurrentTask
                        courseTitle={courseOptions.find((course) => course.course_id === courseId)?.display_name}
                        assistantPolicy={assistantPolicy}
                        assistantAttention={
                          !!assistantPolicy &&
                          policyAttention?.key ===
                            JSON.stringify([
                              accountId,
                              courseId,
                              detail.session.class_session_id,
                            ]) &&
                          policyAttention.attention
                        }
                        activitySummary={
                          [
                            scopedNetworkingState,
                            scopedLivePollState,
                            scopedSurveyState,
                          ].find(
                            (value) =>
                              value.classSessionId === selectedClassSessionId &&
                              value.summary,
                          )?.summary
                        }
                        displayTitle={
                          consoleSnapshot?.activities?.find(
                            (item) =>
                              item.activity_id ===
                              consoleSnapshot.public.activity_id,
                          )?.title
                        }
                        displayReceipts={
                          consoleSnapshot?.public.class_session_id ===
                          detail.session.class_session_id
                            ? consoleSnapshot.receipts
                            : []
                        }
                        displayState={
                          consoleSnapshot?.public.class_session_id ===
                          detail.session.class_session_id
                            ? consoleSnapshot.public
                            : undefined
                        }
                        preparationStatus={
                          !preparation.snapshot
                            ? preparation.error
                              ? "error"
                              : "loading"
                            : preparation.snapshot.confirmed_revision != null &&
                                preparation.snapshot.confirmed_revision ===
                                  preparation.snapshot.revision
                              ? "ready"
                              : "unconfirmed"
                        }
                        busy={busy || classroomCommandBusy || preparation.busy}
                        detail={detail}
                        phase={phase}
                        onSelectSection={setActiveSection}
                        onActivate={() =>
                          void run(
                            (version) =>
                              activate(
                                writeLease,
                                courseId,
                                detail.session.class_session_id,
                                version,
                              ),
                            "operator.session.startConfirmed",
                          )
                        }
                        onComplete={() => setConfirmation("complete")}
                        onCompleteWithoutSurvey={() =>
                          setConfirmation("complete-without-survey")
                        }
                        onOpen={() =>
                          void run(
                            (version) =>
                              openCheckIn(
                                writeLease,
                                courseId,
                                detail.session.class_session_id,
                                version,
                              ),
                            "operator.session.openConfirmed",
                          )
                        }
                        showComplete={
                          detail.session.state === "active" &&
                          surveyState !== "none"
                        }
                        showCompleteWithoutSurvey={
                          detail.session.state === "active" &&
                          surveyState === "none"
                        }
                      />
                    ) : (
                      <CurrentTask detail={undefined}>
                        <p>
                          {t(
                            sessions.length
                              ? "operator.course.chooseOrCreate"
                              : "operator.course.empty",
                          )}
                        </p>
                        <Button
                          variant="secondary"
                          onClick={() => setActiveSection("preparation")}
                        >
                          {locale === "zh-CN"
                            ? "前往备课"
                            : "Go to preparation"}
                        </Button>
                      </CurrentTask>
                    )
                  ) : null}
                </div>
              </div>
            ) : null}
            {activeSection === "preparation-import" && courseId && accountId ? (
              <PreparationImportCenter
                key={`${accountId}:${courseId}:${importRouteRevision}`}
                accountId={accountId}
                courseId={courseId}
                courseName={
                  courseOptions.find((c) => c.course_id === courseId)
                    ?.display_name ?? courseId
                }
              />
            ) : null}
            {activeSection === "deck-library" && courseId ? (
              <CourseDeckLibrary
                initialUploadOpen={openDeckUpload}
                key={`${accountId}:${courseId}`}
                accountId={accountId ?? ""}
                courseId={courseId}
                onDirty={onDeckPreparationDirty}
                session={detail?.session}
                selectionDisabled={deckSelecting || preparationSaving || busy}
                onSelect={selectCurrentClassDeck}
                onReferencesChanged={async () => {
                  if (!detail) return;
                  await reloadDetail(courseId, detail.session.class_session_id);
                  await preparation.refresh();
                  setDeckSelectionRevision((value) => value + 1);
                  setSlideViewRequest((value) => value + 1);
                }}
                onViewClass={viewLibraryClass}
                onChangeClass={changeLibraryClass}
                onTargetLockChange={onDeckTargetLockChange}
              />
            ) : null}
            {activeSection === "quiz-library" && courseId ? (
              <QuizLibrary
                key={`${accountId}:${courseId}`}
                accountId={accountId ?? ""}
                courseId={courseId}
                onDirty={onQuizPreparationDirty}
                session={detail?.session}
                onViewClass={viewLibraryClass}
                onChangeClass={changeLibraryClass}
                onTargetLockChange={onQuizTargetLockChange}
              />
            ) : null}
            {classCreationWarning ? (
              <Notice tone="warning">{classCreationWarning}</Notice>
            ) : null}
            {storedLibraryOwner && activeSection !== storedLibraryOwner ? (
              <Notice tone="warning" announce>
                <span>
                  {locale === "zh-CN"
                    ? "有一次库操作尚未确认。请返回原库恢复，课堂和课程暂不能切换。"
                    : "A library operation is unconfirmed. Return to its library to recover before changing classroom or course."}
                </span>
                <Button
                  variant="secondary"
                  onClick={() => setActiveSection(storedLibraryOwner)}
                >
                  {locale === "zh-CN"
                    ? "返回原库恢复"
                    : "Return to library recovery"}
                </Button>
              </Notice>
            ) : null}
            {!busy && pendingClassDeckBinding && activeSection !== "deck-library" ? (
              <Notice tone="warning" announce>
                <span>
                  {locale === "zh-CN"
                    ? `“${detail?.session.title}”的课件选择尚未确认。重试将沿用原课件、课堂和请求，不会重复创建。`
                    : `The deck selection for “${detail?.session.title}” is unconfirmed. Retry keeps the original deck, classroom and request.`}
                </span>
                <Button
                  variant="secondary"
                  disabled={deckSelecting || preparationSaving || busy}
                  onClick={() =>
                    void selectCurrentClassDeck(
                      pendingClassDeckBinding.deckId,
                      true,
                    ).catch((error: unknown) => {
                      if (error instanceof RecoveryStorageUnavailableError)
                        setClassCreationWarning(
                          locale === "zh-CN"
                            ? "原课件请求恢复记录不可用，本次重试未发送。请恢复原记录后再核对结果。"
                            : "The original deck recovery record is unavailable. This retry was not sent; restore the record before checking the result.",
                        );
                      else setMessage(apiErrorMessage(error));
                    })
                  }
                >
                  {locale === "zh-CN"
                    ? "重试原课件选择"
                    : "Retry original deck selection"}
                </Button>
              </Notice>
            ) : null}
            {preparation.pending &&
            activeSection !== "templates" &&
            activeSection !== "preparation" ? (
              <Notice tone="warning" announce>
                <span>
                  {locale === "zh-CN"
                    ? `“${detail?.session.title}”的备课操作尚未确认。请重试原操作后再切换课堂。`
                    : `A preparation operation for “${detail?.session.title}” is unconfirmed. Retry the original operation before changing classroom.`}
                </span>
                <Button
                  variant="secondary"
                  disabled={preparation.retrying || busy}
                  onClick={() => void retryOriginalPreparation()}
                >
                  {locale === "zh-CN"
                    ? "重试原备课操作"
                    : "Retry original preparation"}
                </Button>
              </Notice>
            ) : null}
            {libraryNavigationRejected ? (
              <Notice tone="warning" announce>
                {locale === "zh-CN"
                  ? "库操作正在处理或结果尚未确认。请先完成或重试原操作，再切换课堂、课程或工作区。"
                  : "A library operation is in progress or unconfirmed. Complete or retry the original operation before changing classroom, course or workspace."}
              </Notice>
            ) : null}
            {activeSection !== "course-roster" || message?.tone === "success" ? <WorkspaceMessage message={message} /> : null}

            <div
              className={styles.stageContainer}
              hidden={
                workspaceGroup(activeSection) === "config" ||
                activeSection === "templates" ||
                activeSection === "deck-library" ||
                activeSection === "quiz-library" ||
                activeSection === "preparation-import"
              }
            >
              {detail && selectedClassAllowed ? (
                <TeachingConsole
                  directoryOpen={directoryOpen}
                  onToggleDirectory={() =>
                    setDirectoryChoice((previous) => ({
                      ...(previous.accountId === accountId ? previous : { prep: true, class: false }),
                      accountId: accountId ?? "",
                      [directoryMode]: !directoryOpen,
                    }))
                  }
                  classSessionBusy={busy}
                  onCommandBusyChange={setClassroomCommandBusy}
                  onPreparationChanged={preparation.refresh}
                  onPreparationBusyChange={setPreparationSaving}
                  preparationEditable={!preparation.busy && detail.session.state !== "completed"}
                  key={`${accountId}:${courseId}:${detail.session.class_session_id}`}
                  accountId={accountId ?? ""}
                  courseId={courseId}
                  classSessionId={detail.session.class_session_id}
                  completed={detail.session.state === "completed"}
                  workspaceMode={
                    workspaceGroup(activeSection) === "prep" ? "prep" : "class"
                  }
                  session={detail.session}
                  checkIn={
                    checkInIsOpen(detail.session) && detail.launch ? (
                      <OperatorEntryQr launch={detail.launch} />
                    ) : (
                      <p>
                        {locale === "zh-CN"
                          ? "签到尚未开放"
                          : "Check-in is closed"}
                      </p>
                    )
                  }
                  onToggleCheckIn={() =>
                    void run(
                      (version) =>
                        (checkInIsOpen(detail.session)
                          ? closeCheckIn
                          : reopenCheckIn)(
                          writeLease,
                          courseId,
                          detail.session.class_session_id,
                          version,
                        ),
                      checkInIsOpen(detail.session)
                        ? "operator.session.checkInClosed"
                        : "status.checkinOpen",
                    )
                  }
                  preparation={preparation.snapshot}
                  activityRequest={activityRequest}
                  canPreviewInClass={classroomReady(detail.session) && !preparation.busy && !preparationSaving}
                  onPreviewInClass={() => setActiveSection("overview", undefined, true)}
                  onExitPulse={() => {
                    if (!setActiveSection("exit-pulse")) return;
                    if (detail.session.state === "active" && surveyState === "none" &&
                      inputActivityAvailable(networkingState) && inputActivityAvailable(livePollState) &&
                      !surveyConfigurationOpen) {
                      setSurveyConfigurationOpen(true);
                      focusAfterUpdate("operator-activity-preview-heading");
                    }
                  }}
                  slideViewRequest={slideViewRequest}
                  onImportDeck={() => {
                    if (setActiveSection("deck-library")) setOpenDeckUpload(true);
                  }}
                  deckSelectionRevision={deckSelectionRevision}
                  deckSelection={
                    <ClassDeckBinding
                      accountId={accountId ?? ""}
                      courseId={courseId}
                      session={detail.session}
                      disabled={deckSelecting || preparationSaving || busy}
                      onSelect={selectCurrentClassDeck}
                      onChanged={async () => {
                        await reloadDetail(
                          courseId,
                          detail.session.class_session_id,
                        );
                        await preparation.refresh();
                        setDeckSelectionRevision((value) => value + 1);
                      }}
                    />
                  }
                  onSnapshot={handleConsoleSnapshot}
                  onOpenTemplates={(kind) => {
                    if (kind === "quiz") {setActiveSection("quiz-library");return;}
                    if (setActiveSection("templates")) setTemplateActivityKind(kind);
                  }}
                  onOpenReports={() => setActiveSection("results")}
                  discussion={
                    detail.session.state === "active" && accountId ? (
                      <DiscussionPanel
                        accountId={accountId}
                        courseId={courseId}
                        classSessionId={detail.session.class_session_id}
                        courseReference={
                          courseRead.kind === "ready"
                            ? courseRead.course.stable_course_key
                            : ""
                        }
                        role="teacher"
                      />
                    ) : null
                  }
                  handRaise={
                    detail.session.state === "active" ? (
                      <HandRaisePanel
                        accountId={signedInSession?.account_id ?? ""}
                        classSessionId={detail.session.class_session_id}
                        courseId={courseId}
                        courseReference={
                          courseRead.kind === "ready"
                            ? courseRead.course.stable_course_key
                            : ""
                        }
                        key={`hand-raise:${signedInSession?.account_id ?? ""}:${courseId}:${detail.session.class_session_id}`}
                      />
                    ) : null
                  }
                />
              ) : null}
            </div>
            <dialog
              ref={workspaceDialog}
              className={styles.workspaceBody}
              data-classroom-tools={classroomToolsOpen}
              data-preparation-content={
                activeSection === "preparation" ||
                activeSection === "deck-library" ||
                activeSection === "quiz-library" ||
                activeSection === "preparation-import"
              }
              role={classroomToolsOpen ? "dialog" : "region"}
              aria-labelledby="operator-selected-workspace-heading"
              onCancel={(event) => {
                if (event.target !== event.currentTarget) return;
                event.preventDefault();
                setActiveSection("overview");
              }}
            >
              {classroomToolsOpen ? (
                <Button
                  variant="secondary"
                  onClick={() => setActiveSection("overview")}
                  aria-label={
                    locale === "zh-CN"
                      ? "关闭课堂工具"
                      : "Close classroom tools"
                  }
                >
                  {locale === "zh-CN" ? "返回课堂 ×" : "Back to class ×"}
                </Button>
              ) : null}
              {workspaceGroup(activeSection) === "config" ? (
                <header className={styles.configurationHeading}>
                  <p>COURSE CONFIGURATION</p>
                  <h1>
                    {locale === "zh-CN" ? "课堂配置" : "Class configuration"}
                  </h1>
                  <p>
                    {locale === "zh-CN"
                      ? "按教学班安排每周课堂，管理学生与课堂记录。"
                      : "Plan weekly classes and manage students and class records."}
                  </p>
                </header>
              ) : null}
              <aside
                className={styles.configCourses}
                hidden={workspaceGroup(activeSection) !== "config"}
              >
                <h2>{locale === "zh-CN" ? "课程" : "Courses"}</h2>
                {courseOptions.map((course) => (
                  <button
                    key={course.course_id}
                    type="button"
                    aria-pressed={course.course_id === courseId}
                    disabled={busy}
                    onClick={() => {
                      if (course.course_id !== courseId)
                        selectCourse(course.course_id);
                    }}
                  >
                    <strong>{course.display_name}</strong>
                    {course.course_id === courseId ? (
                      <span>
                        {locale === "zh-CN" ? "当前课程" : "Selected course"}
                      </span>
                    ) : null}
                  </button>
                ))}
              </aside>
              <div className={styles.selectedWorkspace}>
                {workspaceGroup(activeSection) === "config" ? (
                  <nav
                    className={styles.configurationTabs}
                    aria-label={
                      locale === "zh-CN" ? "课堂配置" : "Class configuration"
                    }
                  >
                    {(
                      [
                        [
                          "classes",
                          locale === "zh-CN" ? "课堂安排" : "Class schedule",
                        ],
                        [
                          "members",
                          locale === "zh-CN"
                            ? "学生管理"
                            : "Student management",
                        ],
                        [
                          "reports",
                          locale === "zh-CN" ? "课后记录" : "Class records",
                        ],
                      ] as const
                    ).map(([tab, label]) => (
                      <button
                        key={tab}
                        type="button"
                        aria-current={
                          (
                            tab === "reports"
                              ? activeSection === "results"
                              : activeSection === "course-roster" &&
                                configurationTab === tab
                          )
                            ? "page"
                            : undefined
                        }
                        onClick={() => {
                          if (
                            !setActiveSection(
                              tab === "reports" ? "results" : "course-roster",
                            )
                          )
                            return;
                          if (tab !== "reports") setConfigurationTab(tab);
                          focusAfterUpdate(
                            tab === "reports"
                              ? "operator-selected-workspace-heading"
                              : "teacher-configuration-heading",
                          );
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </nav>
                ) : null}
                {activeSection !== "preparation" &&
                activeSection !== "deck-library" ? (
                  <h2
                    className={
                      activeSection === "overview" ||
                      activeSection === "templates" ||
                      activeSection === "quiz-library"
                        ? styles.srStatus
                        : styles.workspaceHeading
                    }
                    id="operator-selected-workspace-heading"
                    tabIndex={-1}
                  >
                    {activeSection === "templates"
                      ? locale === "zh-CN"
                        ? "问卷库"
                        : "Questionnaire library"
                      : activeSection === "quiz-library"
                        ? locale === "zh-CN"
                          ? "Quiz 库"
                          : "Quiz library"
                        : activeSection === "course-roster" &&
                            configurationTab === "classes"
                          ? locale === "zh-CN"
                            ? "课堂安排"
                            : "Classrooms"
                          : activeSection === "course-roster"
                            ? locale === "zh-CN"
                              ? "学生管理"
                              : "Student management"
                            : activeSection === "results"
                              ? locale === "zh-CN"
                                ? "课后记录"
                                : "Class records"
                              : t(operatorWorkspaceHeading(activeSection))}
                  </h2>
                ) : null}
                <div className={styles.consoleGrid}>
                  <div className={styles.teachingPlane}>
                    <div
                      className={styles.workspaceSection}
                      hidden={activeSection !== "results"}
                    >
                      {visitedSections.has("results") &&
                      detail &&
                      (detail.session.state === "active" ||
                        detail.session.state === "completed") ? (
                        <details>
                          <summary>
                            {locale === "zh-CN"
                              ? "历史社交记录"
                              : "Historical networking records"}
                          </summary>
                          <ContinuousNetworkingPanel
                            accountId={signedInSession?.account_id ?? ""}
                            classSessionId={detail.session.class_session_id}
                            classSessionVersion={detail.session.version}
                            courseReference={
                              courseRead.kind === "ready"
                                ? courseRead.course.stable_course_key
                                : ""
                            }
                            courseId={courseId}
                            historicalOnly
                            onPresentationStateChange={
                              ignoreNetworkingPresentationState
                            }
                            onReauthorize={refreshSelectedSessionAuthority}
                            sessionActive={detail.session.state === "active"}
                            studentInputAvailable={false}
                          />
                        </details>
                      ) : null}
                    </div>

                    <div
                      className={styles.workspaceSection}
                      hidden={activeSection !== "templates"}
                    >
                      {visitedSections.has("templates") && courseId ? (
                        <SurveyTemplateBuilder
                          exitPulseMode={templateActivityKind === "exit_pulse"}
                          replacingExitPulse={
                            templateActivityKind === "exit_pulse" &&
                            !!preparation.snapshot?.items.some(
                              (item) => item.activity_kind === "exit_pulse",
                            )
                          }
                          refreshVersion={templateLibraryVersion}
                          accountId={accountId ?? ""}
                          appliedTemplateIds={
                            preparation.snapshot?.items
                              .map((item) => item.survey_definition_id)
                              .filter((id): id is string => !!id) ?? []
                          }
                          targetSelector={
                            <LibraryClassTarget
                              session={detail?.session}
                              blockedReason={surveyLibraryBlockedReason}
                              onChangeClass={changeLibraryClass}
                            >
                              <label htmlFor="template-activity-kind">
                                {locale === "zh-CN"
                                  ? "活动类型"
                                  : "Activity type"}
                                <select
                                  id="template-activity-kind"
                                  value={templateActivityKind}
                                  disabled={busy || libraryTargetLocked}
                                  onChange={(event) => {
                                    if (rejectLockedLibraryNavigation()) return;
                                    setTemplateActivityKind(
                                      event.target
                                        .value as typeof templateActivityKind,
                                    );
                                  }}
                                >
                                  <option value="live_poll">
                                    {locale === "zh-CN"
                                      ? "问卷 / 即时投票"
                                      : "Survey / live poll"}
                                  </option>
                                  <option value="exit_pulse">Exit Pulse</option>
                                </select>
                              </label>
                            </LibraryClassTarget>
                          }
                          key={`templates:${courseId}`}
                          courseId={courseId}
                          onApply={applyTemplate}
                          onRetryApplication={
                            templateNeedsRecovery && templateRecoveryState?.run
                              ? () => applyTemplate(undefined, true)
                              : undefined
                          }
                          applyScope={templateScope}
                          needsRecovery={templateNeedsRecovery}
                          currentClassTitle={detail?.session.title}
                          currentClassSessionId={
                            detail?.session.class_session_id
                          }
                          onViewClass={viewLibraryClass}
                          onDirty={onSurveyPreparationDirty}
                          onTargetLockChange={onSurveyTargetLockChange}
                          applyBlockedReason={surveyLibraryBlockedReason}
                          onLibraryChange={() =>
                            setTemplateLibraryVersion((current) => current + 1)
                          }
                          onSelectionChange={ignoreSurveyTemplateSelection}
                        />
                      ) : null}
                    </div>

                    <div
                      className={styles.workspaceSection}
                      hidden={activeSection !== "results"}
                    >
                      {visitedSections.has("results") &&
                      formalAuthentication ? (
                        <RosterReportsPanel
                          key={courseId}
                          courseId={courseId}
                        />
                      ) : visitedSections.has("results") && detail ? (
                        <ExportPanel
                          key={`${courseId}:${detail.session.class_session_id}`}
                          courseId={courseId}
                          session={detail.session}
                        />
                      ) : null}
                    </div>
                  </div>

                  {activeSection === "check-in" ? (
                    <aside className={styles.supportRail}>
                      <TaskCard
                        headingLevel={3}
                        title={t("operator.session.attendance")}
                      >
                        {detail &&
                        ["check_in_open", "active"].includes(
                          detail.session.state,
                        ) ? (
                          <Button
                            variant="secondary"
                            disabled={busy || classroomCommandBusy}
                            onClick={() =>
                              void run(
                                (version) =>
                                  (checkInIsOpen(detail.session) ? closeCheckIn : reopenCheckIn)(
                                    writeLease, courseId, detail.session.class_session_id, version,
                                  ),
                                checkInIsOpen(detail.session)
                                  ? "operator.session.checkInClosed" : "status.checkinOpen",
                              )
                            }
                          >
                            {checkInIsOpen(detail.session)
                              ? t("operator.session.closeCheckIn")
                              : t("operator.session.reopenCheckIn")}
                          </Button>
                        ) : null}
                        <div className={styles.metrics}>
                          <Metric
                            label={t("operator.session.present")}
                            value={formatNumber(
                              detail?.attendance.present ?? 0,
                            )}
                          />
                          <Metric
                            label={t("operator.session.late")}
                            value={formatNumber(detail?.attendance.late ?? 0)}
                          />
                        </div>
                        {detail ? <SimAttendance id={detail.session.class_session_id} refresh={()=>reloadDetail(courseId,detail.session.class_session_id)}/> : null}
                      </TaskCard>

                      <TaskCard
                        headingLevel={3}
                        title={t("operator.session.supportHeading")}
                      >
                        {detail?.launch ? (
                          <OperatorEntryQr launch={detail.launch} />
                        ) : null}
                        {detail?.launch && !detail.displayGrant ? (
                          <p>{t("operator.session.qrDisplaySetup")}</p>
                        ) : null}
                        {detail?.launch ? (
                          <dl className={styles.accessFacts}>
                            <div>
                              <dt>{t("operator.session.accessCode")}</dt>
                              <dd className={styles.accessCode}>
                                {detail.launch.classroom_access_code}
                              </dd>
                            </div>
                            <div>
                              <dt>{t("operator.session.studentLink")}</dt>
                              <dd>
                                <a
                                  className={styles.studentPulseLink}
                                  href={detail.launch.short_link}
                                  target="_blank" rel="noreferrer"
                                >
                                  {detail.launch.short_link}
                                </a>
                              </dd>
                            </div>
                            <div>
                              <dt>{t("operator.session.serverTime")}</dt>
                              <dd>
                                {formatDateTime(detail.launch.server_time)}
                              </dd>
                            </div>
                          </dl>
                        ) : (
                          <div>
                            <p>
                              {t(
                                !detail || detail.session.state === "draft"
                                  ? "operator.session.noJoin"
                                  : detail.session.state === "completed"
                                    ? "operator.session.qrCompleted"
                                    : !checkInIsOpen(detail.session)
                                      ? "operator.session.checkInClosed"
                                      : detail.launchFailed
                                        ? "operator.session.qrProjectionFailed"
                                        : "operator.session.qrUnavailable",
                              )}
                            </p>
                            {detail?.launchFailed ? (
                              <Button
                                disabled={busy}
                                variant="secondary"
                                onClick={() =>
                                  void reloadDetail(
                                    courseId,
                                    detail.session.class_session_id,
                                  )
                                }
                              >
                                {t("common.retry")}
                              </Button>
                            ) : null}
                          </div>
                        )}
                        {detail?.launch &&
                        detail.session.state !== "completed" ? (
                          <Button
                            disabled={busy}
                            onClick={() => setConfirmation("revoke-entry")}
                            variant="destructive"
                          >
                            {t("operator.session.revokeJoin")}
                          </Button>
                        ) : null}
                      </TaskCard>
                    </aside>
                  ) : null}
                </div>

                <div
                  className={styles.workspaceSection}
                  hidden={activeSection !== "course-roster"}
                >
                  {visitedSections.has("course-roster") ? (
                    <>
                      <TeacherConfiguration
                        key={`configuration:${accountId ?? ""}`}
                        directoryEnabled={formalAuthentication}
                        tab={configurationTab}
                        visible={activeSection === "course-roster"}
                        courseAvailable={Boolean(courseId)}
                        exportAvailable={
                          formalAuthentication && Boolean(courseId)
                        }
                        groupsAvailable={Boolean(
                          formalAuthentication &&
                            accountId &&
                            courseRead.kind === "ready" &&
                            showsCoursePermission(
                              courseRead.course,
                              "project_groups.manage",
                            ),
                        )}
                        feedback={
                          message?.tone === "success" ? null : (
                            <WorkspaceMessage message={message} />
                          )
                        }
                        feedbackIsError={Boolean(
                          message && (message.tone ?? "error") === "error",
                        )}
                        create={createForm}
                        historyNeedsAttention={historyNeedsAttention}
                        history={(visible) => (
                          <TeacherHistoryManagement
                            key={`history:${accountId ?? ""}:${courseId}`}
                            visible={visible}
                            publication={(publicationVisible) =>
                              activeSection === "course-roster" &&
                              courseId &&
                              accountId ? (
                                <HistoryLibrary
                                  key={`${accountId}:${courseId}`}
                                  accountId={accountId}
                                  courseId={courseId}
                                  visible={publicationVisible}
                                  onDirtyChange={onHistoryPreparationDirty}
                                  onChanged={async (removedClassId) => {
                                    const selectedCourse = courseId;
                                    if (removedClassId) {
                                      sessionListRequestEpoch.current++;
                                      detailRequestEpoch.current++;
                                      setSessions((current) =>
                                        current.filter(
                                          (item) =>
                                            item.class_session_id !==
                                            removedClassId,
                                        ),
                                      );
                                      if (
                                        detail?.session.class_session_id ===
                                        removedClassId
                                      ) {
                                        detailRequestEpoch.current++;
                                        setDetail(undefined);
                                        clearWorkspaceSelection(accountId);
                                      }
                                    }
                                    setTemplateLibraryVersion(
                                      (current) => current + 1,
                                    );
                                    const remaining =
                                      await reloadSessions(selectedCourse);
                                    if (
                                      courseIdRef.current !== selectedCourse ||
                                      !remaining
                                    )
                                      return;
                                    setTemplateLibraryVersion(
                                      (current) => current + 1,
                                    );
                                    if (
                                      detail &&
                                      !remaining.some(
                                        (item) =>
                                          item.class_session_id ===
                                          detail.session.class_session_id,
                                      )
                                    ) {
                                      detailRequestEpoch.current++;
                                      setDetail(undefined);
                                      clearWorkspaceSelection(accountId);
                                    }
                                  }}
                                />
                              ) : null
                            }
                            schedule={
                              <>
                                <ClassSessionLibrary
                                  key={courseId}
                                  courseId={courseId}
                                  sessions={sessions}
                                  disabled={busy}
                                  onSelect={(id) => {
                                    if (!setActiveSection("preparation"))
                                      return;
                                    void selectSession(id);
                                  }}
                                  onChanged={() => reloadSessions(courseId)}
                                />
                                {detail?.session.synthetic ? (
                                  <details className={styles.dangerZone}>
                                    <summary>
                                      {t("operator.session.dangerousActions")}
                                    </summary>
                                    <Button
                                      onClick={() => setConfirmation("delete")}
                                      variant="destructive"
                                    >
                                      {t("operator.session.deleteDemo")}
                                    </Button>
                                  </details>
                                ) : null}
                              </>
                            }
                          />
                        )}
                        members={(presentation, scope, onScopeChange) =>
                          formalAuthentication && courseId ? (
                            <StudentManagementPanel
                              scope={scope}
                              onScopeChange={onScopeChange}
                              key={courseId}
                              courseId={courseId}
                              presentation={presentation}
                            />
                          ) : (
                            <CourseRead state={courseRead} />
                          )
                        }
                        groups={
                          formalAuthentication &&
                          accountId &&
                          courseRead.kind === "ready" &&
                          showsCoursePermission(
                            courseRead.course,
                            "project_groups.manage",
                          ) ? (
                            <ProjectGroups
                              key={`teams:${accountId}:${courseId}`}
                              accountId={accountId}
                              courseId={courseId}
                              teacher
                            />
                          ) : null
                        }
                        moderators={
                          activeSection === "course-roster" && courseId ? (
                            <ModeratorManagement
                              key={courseId}
                              courseId={courseId}
                            />
                          ) : null
                        }
                      />
                    </>
                  ) : null}
                </div>

                {activeSection === "display" && detail ? (
                  <div className={styles.displayConnection}>
                    <SupportActions
                      busy={busy}
                      detail={detail}
                      onIssue={() => void issueGrant()}
                      onRevokeDisplay={() => setConfirmation("revoke-display")}
                    />
                    {detail.displayGrant ? (
                      <DisplayAccess
                        courseReference={
                          courseRead.kind === "ready"
                            ? courseRead.course.stable_course_key
                            : ""
                        }
                        detail={detail}
                      />
                    ) : null}
                  </div>
                ) : null}
              </div>
            </dialog>
          </div>
        )}
      </div>
      {dialog ? (
        <ConfirmDialog
          cancelLabel={t("common.cancel")}
          confirmLabel={t(dialog.confirm)}
          description={t(dialog.body, { title: detail!.session.title })}
          onCancel={() => setConfirmation(undefined)}
          onConfirm={() => void confirmAction()}
          open
          pending={busy}
          pendingLabel={t("common.working")}
          title={t(dialog.title, { title: detail!.session.title })}
        />
      ) : null}
    </section>
  );
}

function inputActivityBlockedCopy(locale: "zh-CN" | "en") {
  return locale === "zh-CN"
    ? {
        classNotActiveOpen: "课堂未处于进行中，无法开放学生输入。",
        feedbackOpenBlocksExitPulse:
          "即时投票或学习信号正在收集回答。请先结束当前活动，再开放离场反馈。",
        feedbackUnknownBlocksExitPulse:
          "即时反馈状态尚未确认。请先恢复状态，再开放离场反馈。",
        networkingOpenBlocksExitPulse:
          "快速社交正在进行。请先结束快速社交，再开放离场反馈。",
        networkingUnknownBlocksExitPulse:
          "快速社交状态尚未确认。请先恢复状态，再开放离场反馈。",
        classNotActiveStart: "课堂未处于进行中，无法启动学生输入。",
        exitPulseOpenBlocksFeedback:
          "离场反馈正在收集回答。请先结束离场反馈，再启动其他输入活动。",
        exitPulseUnknownBlocksFeedback:
          "离场反馈状态尚未确认。请先恢复状态，再启动其他输入活动。",
        networkingOpenBlocksFeedback:
          "快速社交正在进行。请先结束快速社交，再启动其他输入活动。",
        networkingUnknownBlocksFeedback:
          "快速社交状态尚未确认。请先恢复状态，再启动其他输入活动。",
      }
    : {
        classNotActiveOpen:
          "The class is not active, so student input cannot be opened.",
        feedbackOpenBlocksExitPulse:
          "Live Poll or Learning Signal is collecting responses. Close it before opening Exit Pulse.",
        feedbackUnknownBlocksExitPulse:
          "Live feedback status is not confirmed. Recover it before opening Exit Pulse.",
        networkingOpenBlocksExitPulse:
          "Speed Networking is active. End it before opening Exit Pulse.",
        networkingUnknownBlocksExitPulse:
          "Speed Networking status is not confirmed. Recover it before opening Exit Pulse.",
        classNotActiveStart:
          "The class is not active, so student input cannot be started.",
        exitPulseOpenBlocksFeedback:
          "Exit Pulse is collecting responses. Close it before starting another input activity.",
        exitPulseUnknownBlocksFeedback:
          "Exit Pulse status is not confirmed. Recover it before starting another input activity.",
        networkingOpenBlocksFeedback:
          "Speed Networking is active. End it before starting another input activity.",
        networkingUnknownBlocksFeedback:
          "Speed Networking status is not confirmed. Recover it before starting another input activity.",
      };
}

const operatorNavigationGroups: readonly {
  readonly label: MessageKey;
  readonly items: readonly {
    readonly id: OperatorWorkspaceSection;
    readonly label: MessageKey;
  }[];
}[] = [
  {
    label: "operator.navigation.classGroup",
    items: [
      { id: "overview", label: "operator.navigation.overview" },
      { id: "check-in", label: "operator.navigation.checkIn" },
      { id: "display", label: "operator.session.issueDisplay" },
      { id: "activities", label: "operator.navigation.activities" },
      { id: "exit-pulse", label: "operator.navigation.exitPulse" },
    ],
  },
  {
    label: "operator.navigation.beforeAfterGroup",
    items: [
      { id: "results", label: "operator.navigation.results" },
      { id: "course-roster", label: "operator.navigation.courseRoster" },
    ],
  },
];

function operatorWorkspaceHeading(
  section: OperatorWorkspaceSection,
): MessageKey {
  const item = operatorNavigationGroups
    .flatMap((group) => group.items)
    .find((candidate) => candidate.id === section);
  return item?.label ?? "operator.navigation.overview";
}

function workspaceGroup(
  section: OperatorWorkspaceSection,
): "config" | "prep" | "class" | "long-term" {
  if (section === "long-term-activities") return "long-term";
  return section === "course-roster" || section === "results"
    ? "config"
    : [
          "templates",
          "preparation",
          "deck-library",
          "quiz-library",
          "preparation-import",
        ].includes(section)
      ? "prep"
      : "class";
}

function OperatorNavigation({
  accountId,
  active,
  configurationTab,
  onSelect,
}: {
  readonly accountId: string;
  readonly active: OperatorWorkspaceSection;
  readonly configurationTab: "classes" | "members";
  readonly onSelect: (
    section: OperatorWorkspaceSection,
    tab?: "classes" | "members",
  ) => void;
}) {
  const { t, locale } = useI18n();
  const [folded, setFolded] = useState(workspaceGroup(active) === "class");
  const zh = locale === "zh-CN";
  const group = workspaceGroup(active);
  const preferenceKey = `pulse:operator-navigation:${accountId}:v1`;
  useEffect(() => {
    if (!accountId) return;
    try {
      const saved = window.localStorage.getItem(preferenceKey);
      if (saved === "folded" || saved === "expanded")
        setFolded(saved === "folded");
    } catch {
      /* Storage may be unavailable; the button still works in this tab. */
    }
  }, [accountId, preferenceKey]);
  const items = operatorNavigationGroups.flatMap((entry) => entry.items);
  return (
    <aside className={styles.navigationShell} data-folded={folded}>
      <div className={styles.sidebarBrand}>
        <PulseBrand compact={folded} />
      </div>
      <button
        type="button"
        className={styles.foldNavigation}
        data-disclosure="horizontal"
        aria-expanded={!folded}
        aria-controls="operator-tools-navigation"
        onClick={() =>
          setFolded((value) => {
            const next = !value;
            if (accountId)
              try {
                window.localStorage.setItem(
                  preferenceKey,
                  next ? "folded" : "expanded",
                );
              } catch {
                /* Keep the local choice. */
              }
            return next;
          })
        }
        aria-label={zh ? "折叠或展开导航" : "Collapse or expand navigation"}
      />
      <nav
        aria-label={t("operator.navigation.label")}
        id="operator-tools-navigation"
        className={styles.navigation}
      >
        {(
          [
            {
              id: "config",
              label: zh ? "课堂配置" : "Class setup",
              icon: "01",
              section: "course-roster",
            },
            {
              id: "prep",
              label: zh ? "备课" : "Prepare",
              icon: "02",
              section: "preparation",
            },
            {
              id: "class",
              label: zh ? "上课" : "Teach",
              icon: "03",
              section: "overview",
            },
            {
              id: "long-term",
              label: zh ? "长期活动管理" : "Ongoing activities",
              icon: "04",
              section: "long-term-activities",
            },
          ] as const
        ).map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={styles.primaryNavigation}
            aria-current={group === entry.id ? "page" : undefined}
            aria-label={entry.label}
            title={folded ? entry.label : undefined}
            onClick={() =>
              onSelect(
                entry.section,
                entry.id === "config" ? "classes" : undefined,
              )
            }
          >
            <span aria-hidden="true">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {entry.id === "config" ? (
                  <>
                    <rect x="3" y="4" width="18" height="16" rx="2" />
                    <path d="M3 9h18M9 9v11" />
                  </>
                ) : entry.id === "long-term" ? (
                  <>
                    <circle cx="8" cy="7" r="3" />
                    <circle cx="17" cy="9" r="2" />
                    <path d="M2 21v-3a6 6 0 0 1 12 0v3M16 14a5 5 0 0 1 6 5v2" />
                  </>
                ) : entry.id === "prep" ? (
                  <path d="M4 4h12l4 4v12H4zM15 4v5h5M8 13h8M8 16h5" />
                ) : (
                  <>
                    <rect x="3" y="4" width="18" height="13" rx="1" />
                    <path d="M12 17v4M8 21h8m-6-13 5 3-5 3z" />
                  </>
                )}
              </svg>
            </span>
            <span>{entry.label}</span>
          </button>
        ))}
        <div className={styles.navigationGroup}>
          {items
            .filter(
              (item) => group === "prep" && workspaceGroup(item.id) === group,
            )
            .map((item) => (
              <button
                key={item.id}
                type="button"
                aria-current={
                  active === item.id &&
                  (item.id !== "course-roster" ||
                    configurationTab === "members")
                    ? "page"
                    : undefined
                }
                onClick={() =>
                  onSelect(
                    item.id,
                    item.id === "course-roster" ? "members" : undefined,
                  )
                }
              >
                {t(item.label)}
              </button>
            ))}
        </div>
      </nav>
      <div className={styles.institution}>
        <img
          src="/brand/gbu-official-lockup.png"
          width="156"
          height="48"
          alt={zh ? "大湾区大学" : "Great Bay University"}
        />
      </div>
    </aside>
  );
}

type CurrentTaskProps = {
  readonly assistantPolicy?: ReactNode;
  readonly assistantAttention?: boolean;
  readonly displayTitle?: string | undefined;
  readonly displayReceipts?: TeachingConsoleSnapshot["receipts"];
  readonly displayState?: TeachingConsoleSnapshot["public"] | undefined;
  readonly activitySummary?: ActivitySummary | undefined;
  readonly busy: boolean;
  readonly preparationStatus: "loading" | "error" | "unconfirmed" | "ready";
  readonly courseTitle?: string | undefined;
  readonly detail: SessionDetail;
  readonly phase: ClassroomPhase;
  readonly onSelectSection: (section: OperatorWorkspaceSection) => void;
  readonly onActivate: () => void;
  readonly onComplete: () => void;
  readonly onCompleteWithoutSurvey: () => void;
  readonly onOpen: () => void;
  readonly showComplete: boolean;
  readonly showCompleteWithoutSurvey: boolean;
};

export function CurrentTask(
  props:
    | CurrentTaskProps
    | { readonly detail: undefined; readonly children: ReactNode },
) {
  const { formatNumber, locale, t } = useI18n();
  if (!props.detail)
    return (
      <TaskCard
        headingId="operator-current-task-heading"
        headingTabIndex={-1}
        state="active"
        title={t("operator.session.currentTask")}
      >
        {props.children}
      </TaskCard>
    );
  const {
    activitySummary,
    displayState,
    displayReceipts,
    displayTitle,
    busy,
    courseTitle,
    preparationStatus,
    detail,
    phase,
    onSelectSection,
    onActivate,
    onComplete,
    onCompleteWithoutSurvey,
    onOpen,
    showComplete,
    showCompleteWithoutSurvey,
  } = props;
  const { session } = detail;
  const zh = locale === "zh-CN";
  const fresh = displayReceipts?.filter((r) => Date.now() - Date.parse(r.received_at) < 8000);
  const synced = !!displayState && !!fresh?.length && fresh.length === displayReceipts?.length &&
    fresh.every((r) => r.revision === displayState.revision && !r.error);
  const displayStatus = !displayState
    ? zh ? "检查大屏" : "Check display"
    : !fresh?.length
      ? zh ? "大屏未连接" : "Display offline"
      : synced
        ? zh ? "大屏已同步" : "Display synced"
        : zh ? "大屏待同步" : "Display pending";
  return (
    <TaskCard
      headingId="operator-current-task-heading"
      headingTabIndex={-1}
      state={session.state === "completed" ? "confirmed" : "active"}
      title={locale === "zh-CN" ? "课堂状态" : "Class status"}
    >
      <StatusBadge tone={session.state === "active" ? "success" : stateTone(session.state)}>
        {t(stateMessageKey(session.state))}
      </StatusBadge>
      <Button variant="quiet" className={styles.statusAction}
        aria-haspopup="dialog"
        title={zh ? "管理签到和二维码" : "Attendance, QR code and check-in settings"}
        onClick={() => onSelectSection("check-in")}>
        <ToolIcon name="attendance" />
        {checkInIsOpen(session) && ["active", "check_in_open"].includes(session.state)
          ? zh ? "签到开放" : "Check-in open"
          : session.state === "active" || session.state === "check_in_open"
            ? zh ? "签到关闭" : "Check-in closed"
            : zh ? "签到" : "Attendance"}
        <strong>{formatNumber(detail.attendance.total)}{zh ? " 人" : ""}</strong>
      </Button>
      <Button variant="quiet" className={styles.statusAction}
        aria-haspopup="dialog"
        title={zh ? "管理课堂大屏连接" : "Manage display connection"}
        onClick={() => onSelectSection("display")}>
        <ToolIcon name="display" />
        {displayStatus}
      </Button>
      {session.state === "active" && activitySummary ? (
        <CurrentActivitySummary summary={activitySummary} />
      ) : null}
      <ClassroomClock />
      <ToolDisclosure wide label={<>
        {zh ? "课堂工具" : "Classroom tools"}
        {props.assistantAttention ? (
          <span role="status">{zh ? " · 助手政策待核对" : " · Check assistant policy"}</span>
        ) : null}
      </>}>
        <strong>{courseTitle}</strong>
        <span>{session.title} · {session.teaching_group_name}</span>
        <PhaseRail current={phase} />
        {displayState ? (
          <p>
            {zh ? "大屏内容" : "Display content"} ·{" "}
            {displayState.mode === "check_in"
              ? zh ? "签到入口" : "Check-in"
              : displayState.mode === "legacy"
                ? zh ? "课堂默认视图" : "Default view"
                : displayState.mode === "slides"
                  ? displayState.deck?.package.slides.find((s) => s.id === displayState.deck?.slide_id)?.title ?? (zh ? "课件" : "Slides")
                  : displayTitle ?? (zh ? "课堂活动" : "Class activity")}
          </p>
        ) : null}
        {session.state==="active" ? <SimTimer id={session.class_session_id}/> : null}
        {props.assistantPolicy}
      </ToolDisclosure>
      {session.state === "draft" ? (
        <Button
          disabled={busy || preparationStatus !== "ready"}
          onClick={onOpen}
          prominent
        >
          {t("operator.session.openCheckin")}
        </Button>
      ) : null}
      {session.state === "check_in_open" ? (
        <>
          <Button
            disabled={busy || preparationStatus !== "ready"}
            onClick={onActivate}
            prominent
          >
            {t("operator.session.startClass")}
          </Button>
          {preparationStatus !== "ready" ? (
            <div className={styles.preparationHeading}>
              <p role="status">
                {preparationStatus === "loading"
                  ? locale === "zh-CN"
                    ? "正在检查备课状态…"
                    : "Checking preparation…"
                  : preparationStatus === "error"
                    ? locale === "zh-CN"
                      ? "暂时无法读取备课状态，请进入备课重试。"
                      : "Preparation could not be loaded. Open preparation to retry."
                    : t("errors.preparationNotConfirmed")}
              </p>
              {preparationStatus !== "loading" ? (
                <Button
                  variant="secondary"
                  onClick={() => onSelectSection("preparation")}
                >
                  {locale === "zh-CN" ? "前往备课" : "Review preparation"}
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
      {showComplete || showCompleteWithoutSurvey ? (
        <Button disabled={busy} variant="destructive"
          title={showCompleteWithoutSurvey ? t("operator.session.completeWithoutSurveyImpact") : undefined}
          onClick={showCompleteWithoutSurvey ? onCompleteWithoutSurvey : onComplete}>
          {zh ? "结束课堂" : "End class"}
        </Button>
      ) : null}
      {session.state === "completed" ? (
        <Button onClick={() => onSelectSection("results")}>
          {zh ? "查看课后记录" : "View records"}
        </Button>
      ) : null}
    </TaskCard>
  );
}

function SupportActions({
  busy,
  detail,
  onIssue,
  onRevokeDisplay,
}: {
  readonly busy: boolean;
  readonly detail: SessionDetail;
  readonly onIssue: () => void;
  readonly onRevokeDisplay: () => void;
}) {
  const { t } = useI18n();
  if (detail.session.state === "completed") return null;
  return (
    <div className={styles.secondaryActions}>
      {detail.displayGrant ? (
        <Button disabled={busy} onClick={onRevokeDisplay} variant="secondary">
          {t("operator.session.revokeDisplay")}
        </Button>
      ) : (
        <Button disabled={busy} onClick={onIssue} variant="secondary">
          {t("operator.session.issueDisplay")}
        </Button>
      )}
    </div>
  );
}

function OperatorEntryQr({ launch }: { readonly launch: LaunchPackage }) {
  const { t } = useI18n();
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  const entry = origin
    ? normalizeStudentEntry(
        launch.short_link,
        launch.classroom_access_code,
        origin,
      )
    : "";
  if (!entry) return null;
  return (
    <div>
      <StudentEntryQr value={entry} />
      <p>{t("operator.session.qrHint")}</p>
    </div>
  );
}

function DisplayAccess({
  courseReference,
  detail,
}: {
  readonly courseReference: string;
  readonly detail: SessionDetail;
}) {
  const { t, locale } = useI18n();
  const [copyStatus, setCopyStatus] = useState<"copied" | "failed">();
  const credential = detail.displayGrant?.display_grant;
  useEffect(() => setCopyStatus(undefined), [credential]);
  async function copyCredential() {
    if (!credential) return;
    try {
      await navigator.clipboard.writeText(credential);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  }
  const displayParameters = new URLSearchParams({
    course: courseReference,
    sessionId: detail.session.class_session_id,
  });
  if (detail.launch && checkInIsOpen(detail.session)) {
    displayParameters.set("accessCode", detail.launch.classroom_access_code);
    displayParameters.set("entry", detail.launch.short_link);
  }
  const displayUrl = `/display?${displayParameters.toString()}`;
  return (
    <TaskCard
      headingLevel={3}
      state="confirmed"
      title={t("operator.session.displayConnected")}
    >
      <p>{t("operator.session.displayInstructions")}</p>
      <a
        className={styles.studentPulseLink}
        href={displayUrl}
        rel="noreferrer"
        target="_blank"
      >
        {t("operator.session.displayLink", { title: detail.session.title })}
      </a>
      <dl className={styles.accessFacts}>
        <div>
          <dt className={styles.credentialLabel}>
            {t("operator.session.displayCredential")}
            <Button
              variant="quiet"
              disabled={!credential}
              onClick={() => void copyCredential()}
            >
              {locale === "zh-CN" ? "复制凭证" : "Copy credential"}
            </Button>
            {copyStatus ? (
              <span role="status">
                {copyStatus === "copied"
                  ? locale === "zh-CN"
                    ? "已复制"
                    : "Copied"
                  : locale === "zh-CN"
                    ? "复制失败，请手动选择凭证复制。"
                    : "Copy failed. Select the credential to copy manually."}
              </span>
            ) : null}
          </dt>
          <dd className={styles.accessCode}>
            {detail.displayGrant?.display_grant}
          </dd>
        </div>
      </dl>
    </TaskCard>
  );
}

function CourseRead({ state }: { readonly state: CourseReadState }) {
  const { t } = useI18n();
  if (state.kind === "idle") return null;
  return (
    <details className={styles.disclosure}>
      <summary>{t("operator.course.summary")}</summary>
      {state.kind === "loading" ? (
        <p role="status">{t("operator.course.loadingSummary")}</p>
      ) : state.kind === "error" ? (
        <Notice tone="error">{t(state.message.key)}</Notice>
      ) : (
        <div className={styles.courseRead}>
          <dl>
            <div>
              <dt>{t("operator.course.name")}</dt>
              <dd>{state.course.display_name}</dd>
            </div>
            <div>
              <dt>{t("operator.course.operatorLabel")}</dt>
              <dd>{state.course.operator_label}</dd>
            </div>
          </dl>
          <section>
            <h3>{t("operator.course.roster")}</h3>
            {state.members.length === 0 ? (
              <p>{t("operator.course.rosterEmpty")}</p>
            ) : (
              <ul className={styles.roster}>
                {state.members.map((member) => (
                  <li key={member.stable_roster_key}>{member.display_name}</li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </details>
  );
}

function WorkspaceMessage({ message }: { message: Message | undefined }) {
  const { t } = useI18n();
  if (!message) return null;
  return (
    <Notice
      announce
      announcement={t(
        message.tone === "error"
          ? "common.actionFailed"
          : "common.statusUpdated",
      )}
      transient={message.tone === "success"}
      tone={message.tone ?? "error"}
    >
      {t(message.key, message.variables)}
    </Notice>
  );
}

function Status({
  alert = false,
  children,
  heading,
}: {
  readonly alert?: boolean;
  readonly children: React.ReactNode;
  readonly heading: string;
}) {
  return (
    <section className={styles.workspace}>
      <h2>{heading}</h2>
      {typeof children === "string" ? <p>{children}</p> : children}
      <span className={styles.srStatus} role={alert ? "alert" : "status"}>
        {heading}
      </span>
    </section>
  );
}

function apiErrorMessage(error: unknown): Message {
  if (error instanceof ApiClientError) {
    const key: Partial<Record<string, MessageKey>> = {
      stale_version: "errors.requestInvalid",
      demo_not_implemented: "errors.demoUnavailable",
      invalid_state: "errors.demoState",
      preparation_not_confirmed: "errors.preparationNotConfirmed",
      request_invalid: "errors.requestInvalid",
      dependency_unavailable: "errors.dependencyUnavailable",
      forbidden: "errors.forbidden",
      resource_not_found: "errors.resourceNotFound",
      unauthenticated: "errors.unauthenticated",
    };
    return {
      key:
        (error.code ? key[error.code] : undefined) ?? "errors.unknownTransport",
      tone: "error",
    };
  }
  return { key: "errors.unknownTransport", tone: "error" };
}

function stateMessageKey(state: ClassSessionView["state"]): MessageKey {
  const keys: Record<ClassSessionView["state"], MessageKey> = {
    active: "status.active",
    check_in_open: "status.checkinOpen",
    completed: "status.completed",
    draft: "status.draft",
  };
  return keys[state];
}

function stateTone(state: ClassSessionView["state"]): StatusTone {
  return {
    active: "accent",
    check_in_open: "success",
    completed: "info",
    draft: "warning",
  }[state] as StatusTone;
}

function phaseFor(
  state: ClassSessionView["state"],
  surveyState: SurveyPresentationState,
): ClassroomPhase {
  if (state === "completed") return "complete";
  if (
    state === "active" &&
    surveyState !== "none" &&
    surveyState !== "loading"
  ) {
    return "pulse";
  }
  if (state === "active") return "class";
  return "checkin";
}

function inputActivityAvailable(state: string): boolean {
  return !["loading", "error", "open", "unknown"].includes(state);
}

function networkingCompletionAvailable(
  state: ProfileGraphPresentationState,
): boolean {
  return state === "absent" || state === "closed";
}

function ignoreSurveyTemplateSelection() {}

function ignoreNetworkingPresentationState() {}

function confirmationCopy(confirmation: Confirmation) {
  return {
    complete: {
      body: "operator.session.completeDialogBody",
      confirm: "operator.session.confirmComplete",
      title: "operator.session.completeDialogTitle",
    },
    "complete-without-survey": {
      body: "operator.session.completeWithoutSurveyDialogBody",
      confirm: "operator.session.confirmCompleteWithoutSurvey",
      title: "operator.session.completeWithoutSurveyDialogTitle",
    },
    delete: {
      body: "operator.session.deleteDialogBody",
      confirm: "operator.session.confirmDelete",
      title: "operator.session.deleteDialogTitle",
    },
    "revoke-display": {
      body: "operator.session.revokeDisplayDialogBody",
      confirm: "operator.session.confirmRevokeDisplay",
      title: "operator.session.revokeDisplayDialogTitle",
    },
    "revoke-entry": {
      body: "operator.session.revokeJoinDialogBody",
      confirm: "operator.session.confirmRevokeJoin",
      title: "operator.session.revokeJoinDialogTitle",
    },
  }[confirmation] as {
    readonly body: MessageKey;
    readonly confirm: MessageKey;
    readonly title: MessageKey;
  };
}

function useFocusAfterUpdate() {
  const sequence = useRef(0);
  const [request, setRequest] = useState<{
    readonly id: string;
    readonly sequence: number;
  }>();

  useEffect(() => {
    if (request) document.getElementById(request.id)?.focus();
  }, [request]);

  return useCallback((id: string) => {
    sequence.current += 1;
    setRequest({ id, sequence: sequence.current });
  }, []);
}

/** Restore the owning library before enabling target switches after a refresh. */
function readLibraryRecoveryOwner(
  accountId: string,
  courseId: string,
): "deck-library" | "quiz-library" | "templates" | undefined {
  if (!accountId || !courseId) return;
  const owned = (prefix: string) =>
    readStoredIdempotentCommands(prefix).some(
      (command) => command.ownerAccount === accountId,
    );
  if (owned(`quiz.library:${accountId}:${courseId}:`)) return "quiz-library";
  const deckPrefix = `course-deck:${accountId}:/v1/operator/courses/${encodeURIComponent(courseId)}/decks`;
  if (
    readStoredIdempotentCommands(deckPrefix).some(
      (command) =>
        command.ownerAccount === accountId &&
        (command.storageKey === deckPrefix ||
          command.storageKey.startsWith(`${deckPrefix}/`)),
    )
  )
    return "deck-library";
  if (owned(`survey-draft:v1:${accountId}:${courseId}:`)) return "templates";
  try {
    const backup = JSON.parse(
      sessionStorage.getItem(`survey-editor:v1:${accountId}:${courseId}`) ??
        "null",
    ) as { recovery?: { id?: unknown; command?: { action?: unknown } } } | null;
    if (
      typeof backup?.recovery?.id === "string" &&
      ["save", "complete"].includes(String(backup.recovery.command?.action))
    )
      return "templates";
    const metadata = JSON.parse(
      sessionStorage.getItem(
        `survey-library-recovery:v1:${accountId}:${courseId}`,
      ) ?? "null",
    ) as { kind?: string; id?: string } | null;
    if (
      metadata &&
      typeof metadata.id === "string" &&
      ["archive", "copy", "delete"].includes(metadata.kind ?? "")
    ) {
      return "templates";
    }
  } catch {
    /* Invalid local metadata cannot authorize a write or a new key. */
  }
}
