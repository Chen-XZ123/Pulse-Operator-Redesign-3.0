"use client";
import { NetworkingWorkspace } from "./networking/networking-workspace";
import { useStudentAssistantPolicy } from "../../lib/assistant-policy/use-student-policy";
import { buildDiscussionHref } from "../_components/after-class-discussion/routes";
import { discussionMaterialSlots } from "../_components/after-class-discussion/material-integration";
import {
  DiscussionWorkspace,
  useDiscussionLocation,
} from "../_components/after-class-discussion/discussion-workspace";
import {
  navigateDiscussion,
  parseDiscussionRoute,
} from "../_components/after-class-discussion/routes";
import { ModeratorShortcut } from "../_components/after-class-discussion/moderator-shortcut";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import {
  ApiClientError,
  type AttendanceConfirmation,
  type ClassSessionDisplayName,
  type JoinFlowHandle,
  type StudentClassroomSnapshot,
} from "@classroom-tool/api-client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import { useI18n, type MessageKey } from "../_components/i18n";
import {
  subscribeSessionBoundary,
  requestSessionRecheck,
} from "../_components/auth/session-boundary";
import {
  Button,
  Metric,
  Notice,
  StatusBadge,
  TaskCard,
} from "../_components/ui";
import {
  createBrowserProjectionRecovery,
  startAuthoritativeRestReconciliation,
} from "../../lib/realtime/projection-recovery";
import { useSignedInSession } from "../_components/auth";
import { DiscussionPanel } from "../_components/discussion/discussion-panel";
import { StudentHeaderSlot } from "./student-header-slot";
import { ClassroomMaterialsEntry } from "../_components/classroom-materials";
import { LearningReader } from "./learning-reader";
import { StudentProfile } from "./student-profile";
import { JoinScanner } from "./join-scanner";
import { LearningHistory } from "./learning-history";
import { ReturnableClassSessions } from "./returnable-class-sessions";
import { HistoryEntrance } from "./history-entrance";
import { StudentDashboard } from "./student-dashboard";
import {
  checkIn,
  exchangeJoinToken,
  getRecoveredParticipant,
  loadClassroomSnapshot,
  loadSurveyIdentity,
  studentReadClient,
} from "./student-client";
import styles from "./student.module.css";
import lobbyStyles from "./classroom-lobby.module.css";
import { SurveyForm, type StudentSurveyState } from "./survey-form";
import { ProfileGraphNetworkingPanel } from "./profile-graph-networking-panel";
import { ClassroomActivities } from "./classroom-activities";
import { HandRaisePanel } from "./hand-raise-panel";
import { ClassSessionDisplayNamePanel } from "./class-session-display-name";

type SavedJoin = Pick<JoinFlowHandle, "class_session_id"> & {
  readonly class_title?: string | undefined;
  readonly join_flow_handle?: string;
  readonly browser_nonce?: string;
};

type Message = {
  readonly key: MessageKey;
  readonly tone?: "error" | "success";
};

const storageKey = "classroom-tool.ct-s04.join";
const apiBase =
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim() ?? "/api";

type StudentWorkspaceProps = {
  onClassroomChange?: ((inClassroom: boolean) => void) | undefined;
};

export function StudentWorkspace({ onClassroomChange }: StudentWorkspaceProps) {
  const session = useSignedInSession();
  return session ? (
    <StudentWorkspaceSession
      key={session.account_id}
      onClassroomChange={onClassroomChange}
    />
  ) : null;
}

function StudentWorkspaceSession({ onClassroomChange }: StudentWorkspaceProps) {
  const writeLease = useSessionWriteLease();

  const { formatDateTime, t, locale } = useI18n();
  const signedInSession = useSignedInSession();
  const [page, setPage] = useState<"reader" | "activity" | "history">("reader");
  const [homePage, setHomePage] = useState<
    "lobby" | "activities" | "profile" | "discussions" | "networking"
  >("lobby");
  const discussionLocation = useDiscussionLocation();
  const previousHomeLocation = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!discussionLocation) return;
    const section = discussionLocation?.searchParams.get("section");
    if (section === "discussions") {
      setHomePage("discussions");
      setContinued(false);
    } else if (section === "networking") {
      setHomePage("networking");
      setContinued(false);
    } else if (section === "history") {
      setHomePage("lobby");
      setPage("history");
    } else if (section === "profile") setHomePage("profile");
    else if (section === "activities") setHomePage("activities");
    else {
      setHomePage("lobby");
      setPage((current) => (current === "history" ? "reader" : current));
    }
  }, [discussionLocation]);
  useEffect(() => {
    if (!discussionLocation) return;
    const section = discussionLocation.searchParams.get("section");
    if (homePage !== "lobby") {
      if (section === homePage)
        previousHomeLocation.current = discussionLocation.href;
      return;
    }
    if ((section === "history") !== (page === "history")) return;
    const previous = previousHomeLocation.current;
    previousHomeLocation.current = discussionLocation.href;
    if (!previous || previous === discussionLocation.href) return;
    const frame = requestAnimationFrame(() => {
      document
        .getElementById(
          page === "history"
            ? "learning-history-heading"
            : "student-lobby-heading",
        )
        ?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [discussionLocation, homePage, page]);
  const [joinDialog, setJoinDialog] = useState<"code" | "scan" | null>(null);
  const scannedCode = useCallback((code: string) => {
    setToken(code);
    setJoinDialog("code");
  }, []);
  const [quizRunning, setQuizRunning] = useState(false);
  const onQuizAvailability = useCallback(
    (_available: boolean, running: boolean) => {
      setQuizRunning(running);
    },
    [],
  );
  const [activityToken, setActivityToken] = useState("");
  const lastActivity = useRef("");
  const [activityNotice, setActivityNotice] = useState(false);
  const generation = useRef(0);
  const selectedJoin = useRef<SavedJoin | undefined>(undefined);
  const [classTitle, setClassTitle] = useState("");
  const [classLifecycle, setClassLifecycle] = useState("");
  const [networkingActivityId, setNetworkingActivityId] = useState("");
  const [token, setToken] = useState("");
  const [join, setJoin] = useState<SavedJoin>();
  const [attendance, setAttendance] = useState<AttendanceConfirmation>();
  const [continued, setContinued] = useState(false);
  const assistantPolicy = useStudentAssistantPolicy({
    accountId: signedInSession?.account_id ?? "",
    courseId: continued ? (attendance?.course_id ?? "") : "",
    context: `classroom:${join?.class_session_id ?? ""}:${page}`,
  });
  const [surveyState, setSurveyState] = useState<StudentSurveyState>("idle");
  const [classSessionAuthority, setClassSessionAuthority] = useState<
    "transient" | "active" | "inactive" | "denied"
  >("transient");
  const [networkingCourseReference, setNetworkingCourseReference] =
    useState("");
  const [accountId, setAccountId] = useState("");
  const [rosterRealName, setRosterRealName] = useState("");
  const [sessionGeneration, setSessionGeneration] = useState(0);
  const [initialSurveyId, setInitialSurveyId] = useState("");
  const [surveyDiscoveryFailed, setSurveyDiscoveryFailed] = useState(false);
  const [currentActivityKind, setCurrentActivityKind] = useState<
    "exit_pulse" | "live_poll" | "learning_signal" | null
  >(null);
  const [currentActivityState, setCurrentActivityState] = useState<
    string | null
  >(null);
  const [message, setMessage] = useState<Message>();
  const [busy, setBusy] = useState(false);
  const [displayNameFact, setDisplayNameFact] =
    useState<ClassSessionDisplayName>();
  const [displayNameReloadGeneration, setDisplayNameReloadGeneration] =
    useState(0);
  const [exitPulseNeedsDisplayName, setExitPulseNeedsDisplayName] =
    useState(false);
  const [livePollNeedsDisplayName, setLivePollNeedsDisplayName] =
    useState(false);
  const [profileGraphPresentation, setProfileGraphPresentation] = useState<
    "absent" | "loading" | "present" | "ended" | "unauthorized"
  >("loading");

  const updateDisplayNameFact = useCallback(
    (fact: ClassSessionDisplayName | undefined) => setDisplayNameFact(fact),
    [],
  );
  const refreshDisplayNameAfterAttempt = useCallback(
    () => setDisplayNameReloadGeneration((current) => current + 1),
    [],
  );

  const terminateClassSessionAuthority = useCallback(() => {
    requestSessionRecheck();
    setSurveyDiscoveryFailed(false);
    setClassSessionAuthority("denied");
    setNetworkingCourseReference("");
    setAccountId("");
    setRosterRealName("");
    setCurrentActivityKind(null);
    setCurrentActivityState(null);
    requestAnimationFrame(focusStudentTask);
  }, []);

  const recover = useCallback(
    async (saved: SavedJoin, moveFocus = false, enter = false) => {
      if (enter) {
        setPage("reader");
        lastActivity.current = "";
      }
      const ticket = ++generation.current;
      try {
        const result = await getRecoveredParticipant(saved.class_session_id);
        const snapshot = await loadClassroomSnapshot(saved.class_session_id);
        if (ticket !== generation.current) return;
        if (
          !["active", "check_in_open"].includes(snapshot.class_session.state)
        ) {
          selectedJoin.current = undefined;
          setJoin(undefined);
          setAttendance(undefined);
          setContinued(false);
          setMessage({ key: "student.reentry.unavailable", tone: "error" });
          setSessionGeneration((current) => current + 1);
          return;
        }
        selectedJoin.current = saved;
        setJoin(saved);
        setJoinDialog(null);
        setAttendance(result);
        setMessage({ key: "student.checkin.restored", tone: "success" });
        if (enter || !saved.join_flow_handle) {
          writeJoin(saved);
          clearJoinCredentialFromUrl();
          if (enter) setInitialSurveyId("");
          setSurveyState("idle");
          setDisplayNameFact(undefined);
          setCurrentActivityKind(null);
          setCurrentActivityState(null);
          setClassSessionAuthority("transient");
          setNetworkingCourseReference("");
          setAccountId("");
          setRosterRealName("");
          setExitPulseNeedsDisplayName(false);
          setLivePollNeedsDisplayName(false);
          setProfileGraphPresentation("loading");
          setContinued(true);
        }
        if (moveFocus) focusStudentTask();
      } catch (error) {
        if (ticket !== generation.current) return;
        if (
          error instanceof ApiClientError &&
          error.code === "resource_not_found"
        ) {
          if (!saved.join_flow_handle || enter) {
            selectedJoin.current = undefined;
            setJoin(undefined);
            setAttendance(undefined);
            setContinued(false);
            setMessage({ key: "student.reentry.unavailable", tone: "error" });
            setSessionGeneration((current) => current + 1);
          }
          return;
        }
        if (
          error instanceof ApiClientError &&
          error.code === "unauthenticated"
        ) {
          setMessage({
            key: "student.checkin.restoreAfterSignIn",
            tone: "error",
          });
          return;
        }
        setMessage(studentErrorMessage(error));
      }
    },
    [],
  );

  async function returnToClass(classSessionId: string) {
    setBusy(true);
    setMessage(undefined);
    const pending = recover({ class_session_id: classSessionId }, true, true);
    const ticket = generation.current;
    await pending;
    if (ticket === generation.current) setBusy(false);
  }

  useEffect(
    () => () => {
      generation.current += 1;
    },
    [],
  );

  useEffect(() => {
    return subscribeSessionBoundary(() => {
      generation.current++;
      setJoin(undefined);
      setPage("reader");
      lastActivity.current = "";
      setActivityToken("");
      setAttendance(undefined);
      setContinued(false);
      setInitialSurveyId("");
      setSurveyState("idle");
      setMessage(undefined);
      setBusy(false);
      const saved = selectedJoin.current;
      if (saved) void recover(saved);
      setSurveyDiscoveryFailed(false);
      setAccountId("");
      setRosterRealName("");
      setClassSessionAuthority("inactive");
      setNetworkingCourseReference("");
      setCurrentActivityKind(null);
      setDisplayNameFact(undefined);
      setExitPulseNeedsDisplayName(false);
      setLivePollNeedsDisplayName(false);
      setProfileGraphPresentation("loading");
      setSessionGeneration((current) => current + 1);
    });
  }, [recover]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialToken =
      params.get("access_code") ??
      params.get("join") ??
      params.get("token") ??
      "";
    const pulseId =
      params.get("pulse") ??
      params.get("survey") ??
      params.get("exit_pulse") ??
      "";
    if (initialToken) setToken(initialToken);
    if (pulseId) {
      setPage("activity");
      setInitialSurveyId(pulseId);
      setContinued(true);
    }
    // A teacher link is an explicit request to enter its classroom. Do not let
    // a locally saved handle from an earlier classroom hide the linked code.
    // The saved handle is replaced only after the student submits the new code
    // and the server successfully exchanges it.
    if (!initialToken) {
      const saved = readJoin();
      if (saved) {
        selectedJoin.current = saved;
        if (saved.join_flow_handle) setJoin(saved);
        void recover(saved);
      }
    }
  }, [recover]);

  useEffect(() => {
    setClassTitle(join?.class_title ?? "");
    if (!join || !attendance) return;
    const abort = new AbortController();
    void loadClassroomSnapshot(join.class_session_id, abort.signal)
      .then((snapshot) => {
        if (!abort.signal.aborted) setClassTitle(snapshot.class_session.title);
      })
      .catch(() => undefined);
    return () => abort.abort();
  }, [join, attendance, sessionGeneration]);

  function chooseAnotherClassroom() {
    navigateDiscussion("/student");
    setHomePage("lobby");
    setJoinDialog(null);
    setPage("reader");
    lastActivity.current = "";
    setActivityNotice(false);
    setActivityToken("");
    generation.current++;
    selectedJoin.current = undefined;
    setJoin(undefined);
    setAttendance(undefined);
    setContinued(false);
    setInitialSurveyId("");
    setSurveyState("idle");
    setToken("");
    setMessage(undefined);
    setBusy(false);
    setClassTitle("");
    setClassSessionAuthority("inactive");
    setNetworkingCourseReference("");
    setCurrentActivityKind(null);
    setCurrentActivityState(null);
    setDisplayNameFact(undefined);
    setProfileGraphPresentation("loading");
    // Preserve the stored handle until a new credential is actually exchanged.
    requestAnimationFrame(() =>
      document.getElementById("student-lobby-heading")?.focus(),
    );
  }

  useEffect(() => {
    if (!continued || !attendance || !join) {
      return;
    }
    setClassSessionAuthority("transient");
    setSurveyDiscoveryFailed(false);
    const controller = new AbortController();
    const classSessionId = join.class_session_id;
    const courseId = attendance.course_id;
    let disposed = false;
    let authorityDenied = false;
    let remove: (() => void) | undefined;
    let stopReconciliation: (() => void) | undefined;
    let recovery: ReturnType<
      typeof createBrowserProjectionRecovery<StudentClassroomSnapshot>
    >;
    void loadSurveyIdentity(courseId, controller.signal)
      .then(({ accountId: currentAccountId, courseReference, realName }) => {
        if (disposed) return;
        setAccountId(currentAccountId);
        setRosterRealName(realName);
        const scope = {
          course_reference: courseReference,
          projection: "class-session.v1",
          session_reference: classSessionId,
        } as const;
        const query = new URLSearchParams(scope);
        recovery = createBrowserProjectionRecovery<StudentClassroomSnapshot>({
          shareForAccount: currentAccountId,
          readSnapshot: async ({ signal }) => {
            const value = await loadClassroomSnapshot(classSessionId, signal);
            return {
              scope: value.projection_scope,
              value,
              version: value.projection_version,
            };
          },
          scope,
          streamUrl: `${apiBase.replace(/\/$/u, "")}/v1/realtime/projection-invalidations?${query.toString()}`,
        });
        remove = recovery.subscribe((view) => {
          if (disposed || authorityDenied) return;
          if (view.state === "unauthorized") {
            authorityDenied = true;
            terminateClassSessionAuthority();
            void recovery.close().catch(() => undefined);
            return;
          }
          if (view.failure || view.state === "stale") {
            setClassSessionAuthority("transient");
            if (view.failure) setSurveyDiscoveryFailed(true);
            return;
          }
          const snapshot = view.snapshot?.value;
          if (!snapshot) return;
          setSurveyDiscoveryFailed(false);
          setClassLifecycle(snapshot.class_session.state);
          const sessionIsActive = snapshot.class_session.state === "active";
          setClassSessionAuthority(sessionIsActive ? "active" : "inactive");
          setNetworkingCourseReference(
            sessionIsActive ? snapshot.projection_scope.course_reference : "",
          );
          const next = snapshot.current_activity;
          setActivityToken(
            sessionIsActive && next && next.state === "open"
              ? JSON.stringify([
                  next.activity_kind,
                  "exit_pulse_instance_id" in next
                    ? next.exit_pulse_instance_id
                    : "live_poll_instance_id" in next
                      ? next.live_poll_instance_id
                      : "learning_signal_instance_id" in next
                        ? next.learning_signal_instance_id
                        : null,
                ])
              : "",
          );
          setCurrentActivityKind(
            sessionIsActive ? (next?.activity_kind ?? null) : null,
          );
          setCurrentActivityState(
            sessionIsActive ? (next?.state ?? null) : null,
          );
          if (next?.activity_kind === "exit_pulse") {
            setInitialSurveyId(next.exit_pulse_instance_id);
          }
        });
        recovery.start();
        stopReconciliation = startAuthoritativeRestReconciliation(recovery);
      })
      .catch((error: unknown) => {
        if (disposed) return;
        if (
          error instanceof ApiClientError &&
          (error.code === "forbidden" || error.code === "unauthenticated")
        ) {
          terminateClassSessionAuthority();
        } else {
          setSurveyDiscoveryFailed(true);
        }
      });
    return () => {
      disposed = true;
      controller.abort();
      stopReconciliation?.();
      remove?.();
      void recovery?.close().catch(() => undefined);
    };
  }, [
    attendance,
    continued,
    join,
    sessionGeneration,
    terminateClassSessionAuthority,
  ]);

  async function exchange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token.trim()) return;
    generation.current += 1;
    setBusy(true);
    setMessage(undefined);
    let ticket = generation.current;
    try {
      const browserNonce = join?.browser_nonce ?? crypto.randomUUID();
      const handle = await exchangeJoinToken(token.trim(), browserNonce);
      if (ticket !== generation.current) return;
      ticket = ++generation.current;
      const saved: SavedJoin = {
        class_session_id: handle.class_session_id,
        class_title: handle.class_title,
        join_flow_handle: handle.join_flow_handle,
        browser_nonce: browserNonce,
      };
      writeJoin(saved);
      clearJoinCredentialFromUrl();
      selectedJoin.current = saved;
      setJoin(saved);
      setJoinDialog(null);
      setInitialSurveyId("");
      setSurveyState("idle");
      setSurveyDiscoveryFailed(false);
      setClassSessionAuthority("transient");
      setNetworkingCourseReference("");
      setAccountId("");
      setCurrentActivityKind(null);
      setCurrentActivityState(null);
      setDisplayNameFact(undefined);
      setExitPulseNeedsDisplayName(false);
      setLivePollNeedsDisplayName(false);
      setProfileGraphPresentation("loading");
      setAttendance(undefined);
      setContinued(false);
      setMessage({ key: "student.join.readyStatus", tone: "success" });
      focusStudentTask();
    } catch (error) {
      if (ticket !== generation.current) return;
      setMessage(studentErrorMessage(error));
    } finally {
      if (ticket === generation.current) setBusy(false);
    }
  }

  async function recordCheckIn() {
    if (!join?.join_flow_handle || !join.browser_nonce) return;
    setBusy(true);
    setMessage(undefined);
    const ticket = generation.current;
    try {
      const result = await checkIn(
        writeLease,
        join.class_session_id,
        join.join_flow_handle,
        join.browser_nonce,
      );
      if (ticket !== generation.current) return;
      setAttendance(result);
      setMessage({ key: "student.checkin.confirmed", tone: "success" });
      focusStudentTask();
    } catch (error) {
      if (ticket !== generation.current) return;
      setMessage(studentErrorMessage(error));
    } finally {
      if (ticket === generation.current) setBusy(false);
    }
  }

  const surveyCurrent = surveyState !== "idle" && surveyState !== "lobby";
  const classSessionActive = classSessionAuthority === "active";
  // A completed Survey receipt must not hide a newly-created classroom
  // activity. Only an in-flight Survey owns the student's current task.
  const surveyBlocksNetworking =
    (currentActivityKind === "exit_pulse" &&
      currentActivityState !== "closed") ||
    (!continued && ["open", "pending", "unknown"].includes(surveyState));
  const classroomInputBlocksOtherTasks =
    quizRunning ||
    ((currentActivityKind === "live_poll" ||
      currentActivityKind === "learning_signal") &&
      currentActivityState !== "closed");
  const profileGraphCanPresent =
    continued &&
    join &&
    attendance &&
    classSessionAuthority !== "inactive" &&
    classSessionAuthority !== "denied" &&
    networkingCourseReference &&
    !classroomInputBlocksOtherTasks &&
    !surveyBlocksNetworking;
  const profileGraphIsForeground =
    Boolean(profileGraphCanPresent) &&
    (profileGraphPresentation === "present" ||
      (profileGraphPresentation === "ended" &&
        !initialSurveyId &&
        !surveyCurrent));

  useEffect(() => {
    const key =
      (quizRunning ? "quiz-running" : "") ||
      activityToken ||
      (profileGraphPresentation === "present"
        ? `networking:${networkingActivityId}`
        : "");
    if (!key || key === lastActivity.current) return;
    lastActivity.current = key;
    setActivityNotice(true);
  }, [
    activityToken,
    profileGraphPresentation,
    networkingActivityId,
    quizRunning,
  ]);

  function showPage(next: "reader" | "activity" | "history") {
    setPage(next);
    if (next === "activity") setActivityNotice(false);
    requestAnimationFrame(() =>
      document
        .getElementById(
          next === "activity"
            ? "student-activity-heading"
            : next === "history"
              ? "learning-history-heading"
              : "student-classroom-heading",
        )
        ?.focus(),
    );
  }

  useEffect(() => {
    onClassroomChange?.(continued);
    return () => onClassroomChange?.(false);
  }, [continued, onClassroomChange]);

  return (
    <section
      className={styles.workspace}
      aria-busy={busy}
      data-student-home-surface={
        homePage === "profile"
          ? "profile"
          : homePage === "lobby" && page === "history"
            ? "history"
            : homePage === "lobby" && !continued && !join
              ? "lobby"
              : undefined
      }
    >
      <StudentHeaderSlot target="student-header-main">
        <ModeratorShortcut />
        {continued ? (
          <Button variant="secondary" onClick={chooseAnotherClassroom}>
            {locale === "zh-CN" ? "退出到大厅" : "Back to classroom hall"}
          </Button>
        ) : (
          <nav
            className={styles.learningNav}
            aria-label={locale === "zh-CN" ? "学生导航" : "Student navigation"}
          >
            <Button
              variant="secondary"
              aria-pressed={homePage === "lobby"}
              onClick={chooseAnotherClassroom}
            >
              {locale === "zh-CN" ? "课堂大厅" : "Classroom hall"}
            </Button>
            <Button
              variant="secondary"
              aria-pressed={homePage === "activities"}
              onClick={() => {
                navigateDiscussion("/student?section=activities");
                setHomePage("activities");
              }}
            >
              {locale === "zh-CN" ? "活动大厅" : "Activity hall"}
            </Button>
            <Button
              variant="secondary"
              aria-pressed={homePage === "profile"}
              onClick={() => {
                navigateDiscussion("/student?section=profile");
                setHomePage("profile");
              }}
            >
              {locale === "zh-CN" ? "个人中心" : "Profile"}
            </Button>
          </nav>
        )}
        <h2
          hidden={homePage !== "lobby" || !continued || page === "history"}
          id="student-classroom-heading"
          tabIndex={-1}
          className={styles.classroomHeading}
        >
          {page === "history"
            ? locale === "zh-CN"
              ? "我的课堂记录"
              : "Classroom history"
            : continued
              ? classTitle
              : locale === "zh-CN"
                ? "入课大厅"
                : "Classroom lobby"}
        </h2>
        {message && !surveyCurrent && continued && message.tone !== "error" ? (
          <small className={styles.headerStatus} role="status">
            {t(message.key)}
          </small>
        ) : null}
      </StudentHeaderSlot>
      {homePage === "networking" ? <NetworkingWorkspace /> : null}
      {homePage === "discussions" ? (
        <DiscussionWorkspace
          slots={discussionMaterialSlots}
          audience="student"
          onBack={() => navigateDiscussion("/student?section=activities")}
          onProfile={() =>
            navigateDiscussion(
              "/student?section=profile&discussion_return=" +
                encodeURIComponent(
                  window.location.pathname + window.location.search,
                ),
            )
          }
        />
      ) : null}
      {homePage === "profile" &&
      discussionLocation?.searchParams.get("discussion_return") &&
      parseDiscussionRoute(
        new URL(
          discussionLocation.searchParams.get("discussion_return")!,
          discussionLocation.origin,
        ),
      ) ? (
        <Button
          variant="secondary"
          onClick={() =>
            navigateDiscussion(
              discussionLocation.searchParams.get("discussion_return")!,
            )
          }
        >
          {locale === "zh-CN" ? "返回讨论草稿" : "Return to discussion draft"}
        </Button>
      ) : null}
      {homePage === "profile" && signedInSession ? (
        <StudentProfile accountId={signedInSession.account_id} />
      ) : null}
      {homePage === "activities" ? (
        <section className={styles.profile}>
          <header>
            <small>EXPLORE & CONNECT</small>
            <h1>{locale === "zh-CN" ? "活动大厅" : "Activity hall"}</h1>
            <p>
              {locale === "zh-CN"
                ? "在这里发现活动，认识更多同学。"
                : "Explore activities and connect with classmates."}
            </p>
          </header>
          <article className={styles.personalCard}>
            <h2>
              {locale === "zh-CN" ? "讨论与答疑" : "Discussion & questions"}
            </h2>
            <p>
              {locale === "zh-CN"
                ? "按课堂交流问题，分享回答。"
                : "Discuss questions and share answers by class."}
            </p>
            <Button
              onClick={() => navigateDiscussion("/student?section=discussions")}
            >
              {locale === "zh-CN" ? "进入讨论与答疑" : "Open discussions"}
            </Button>
          </article>
          <article className={styles.personalCard}>
            <small>{locale === "zh-CN" ? "同学交流" : "CONNECTIONS"}</small>
            <h2>Speed Networking</h2>
            <p>
              {locale === "zh-CN"
                ? "从一次对话开始，发现彼此的兴趣。"
                : "Start a conversation and discover shared interests."}
            </p>
            <Button
              onClick={() =>
                navigateDiscussion(
                  "/student?section=networking&tab=connections",
                )
              }
            >
              {locale === "zh-CN"
                ? "进入 Speed Networking →"
                : "Open Speed Networking →"}
            </Button>
          </article>
        </section>
      ) : null}
      <div hidden={homePage !== "lobby"}>
        {page === "history" && signedInSession ? (
          <LearningHistory
            onBackToHall={chooseAnotherClassroom}
            buildDiscussionHref={buildDiscussionHref}
            key={signedInSession.account_id}
            accountId={signedInSession.account_id}
            initialCourseId={
              discussionLocation?.searchParams.get("history_course") ?? ""
            }
            initialQuery={
              discussionLocation?.searchParams.get("history_query") ?? ""
            }
          />
        ) : null}
        <div
          hidden={page === "history"}
          className={
            !continued && !join
              ? `${styles.classroomBody} ${lobbyStyles.hall}`
              : styles.classroomBody
          }
        >
          {!continued && !join ? (
            <header className={lobbyStyles.heading}>
              <div>
                <small>
                  {locale === "zh-CN" ? "课堂大厅" : "CLASSROOM HALL"}
                </small>
                <h2 id="student-lobby-heading" tabIndex={-1}>
                  {locale === "zh-CN"
                    ? "准备好，开始今天的学习"
                    : "Ready for today’s learning"}
                </h2>
                <p>
                  {locale === "zh-CN"
                    ? "从这里进入课堂，或继续上次的学习。"
                    : "Join a class or continue your learning."}
                </p>
              </div>
              <div className={lobbyStyles.joinActions}>
                <Button
                  variant="secondary"
                  onClick={() => setJoinDialog("scan")}
                >
                  {locale === "zh-CN" ? "扫码进入" : "Scan to join"}
                </Button>
                <Button onClick={() => setJoinDialog("code")}>
                  {locale === "zh-CN" ? "访问码进入" : "Join with code"}
                </Button>
              </div>
            </header>
          ) : null}
          {join && !continued ? (
            <div className={styles.checkinActions}>
              <span>
                {locale === "zh-CN" ? "当前课堂：" : "Current class: "}
                {classTitle ||
                  (locale === "zh-CN"
                    ? "正在核对课堂…"
                    : "Checking classroom…")}
              </span>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={chooseAnotherClassroom}
              >
                {locale === "zh-CN"
                  ? "进入其他课堂"
                  : "Enter another classroom"}
              </Button>
            </div>
          ) : null}
          <div
            className={
              !continued && !join ? lobbyStyles.currentSlot : styles.entryFlow
            }
          >
            {!continued && !join ? (
              <ReturnableClassSessions
                key={sessionGeneration}
                accountId={signedInSession!.account_id}
                busy={busy}
                onReturn={(id) => void returnToClass(id)}
              />
            ) : null}

            {!surveyCurrent ? (
              !join ? (
                joinDialog === "code" ? (
                  <JoinConfirmation onClose={() => setJoinDialog(null)}>
                    <TaskCard
                      headingId="student-current-task-heading"
                      headingTabIndex={-1}
                      state="active"
                      title={
                        locale === "zh-CN" ? "加入课堂" : "Join a classroom"
                      }
                    >
                      <p>
                        {locale === "zh-CN"
                          ? "输入老师提供的课堂访问码，先核对课堂，再确认签到。"
                          : "Enter your teacher’s access code, confirm the classroom, then check in."}
                      </p>
                      <form
                        className={styles.taskForm}
                        onSubmit={(event) => void exchange(event)}
                      >
                        <label htmlFor="join-token">
                          {t("student.join.credential")}
                        </label>
                        <input
                          autoComplete="off"
                          id="join-token"
                          name="join-token"
                          onChange={(event) => setToken(event.target.value)}
                          required
                          value={token}
                        />
                        <small>{t("student.join.hint")}</small>
                        <Button
                          disabled={busy}
                          pending={busy}
                          pendingLabel={t("student.join.pending")}
                          prominent
                          type="submit"
                        >
                          {t("student.join.action")}
                        </Button>
                      </form>
                      <Button
                        variant="secondary"
                        onClick={() => setJoinDialog(null)}
                      >
                        {locale === "zh-CN" ? "取消" : "Cancel"}
                      </Button>
                    </TaskCard>
                  </JoinConfirmation>
                ) : joinDialog === "scan" ? (
                  <JoinConfirmation onClose={() => setJoinDialog(null)}>
                    <JoinScanner
                      onCode={scannedCode}
                      onClose={() => setJoinDialog(null)}
                    />
                  </JoinConfirmation>
                ) : null
              ) : !attendance ? (
                <JoinConfirmation onClose={chooseAnotherClassroom}>
                  <TaskCard
                    headingId="student-current-task-heading"
                    headingTabIndex={-1}
                    state="active"
                    title={
                      locale === "zh-CN"
                        ? "确认要加入的课堂"
                        : "Confirm classroom"
                    }
                  >
                    <h3>{classTitle}</h3>
                    <p>{t("student.join.confirmed")}</p>
                    {message?.tone === "error" ? (
                      <Notice tone="error" announce>
                        {t(message.key)}
                      </Notice>
                    ) : null}
                    <div className={styles.checkinActions}>
                      <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={chooseAnotherClassroom}
                      >
                        {locale === "zh-CN" ? "返回大厅" : "Back to lobby"}
                      </Button>
                      <Button
                        disabled={busy}
                        onClick={() => void recordCheckIn()}
                        pending={busy}
                        pendingLabel={t("student.checkin.pending")}
                        prominent
                      >
                        {t("student.checkin.action")}
                      </Button>
                      <Button
                        disabled={busy}
                        onClick={() => void recover(join, true)}
                        variant="secondary"
                      >
                        {t("student.checkin.restore")}
                      </Button>
                    </div>
                  </TaskCard>
                </JoinConfirmation>
              ) : !continued ? (
                <TaskCard
                  headingId="student-current-task-heading"
                  headingTabIndex={-1}
                  state="confirmed"
                  title={t("student.checkin.receipt")}
                >
                  <div className={styles.receipt}>
                    <StatusBadge tone="success">
                      {t(
                        attendance.status === "present"
                          ? "student.checkin.present"
                          : "student.checkin.late",
                      )}
                    </StatusBadge>
                    <Metric
                      detail={t("student.checkin.recordedTime")}
                      label={t("student.checkin.confirmed")}
                      value={formatDateTime(attendance.recorded_at, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    />
                  </div>
                  <Button
                    disabled={busy}
                    onClick={() => void returnToClass(join.class_session_id)}
                    pending={busy}
                    pendingLabel={t("student.reentry.pending")}
                    prominent
                  >
                    {t("student.checkin.continue")}
                  </Button>
                  <Button
                    disabled={busy}
                    onClick={() => void recover(join, true)}
                    variant="secondary"
                  >
                    {t("student.checkin.restore")}
                  </Button>
                </TaskCard>
              ) : !classSessionActive ? (
                <TaskCard
                  headingId="student-current-task-heading"
                  headingTabIndex={-1}
                  state="default"
                  title={
                    classSessionAuthority === "denied"
                      ? locale === "zh-CN"
                        ? "课堂访问未获授权"
                        : "Classroom access denied"
                      : classSessionAuthority === "transient"
                        ? locale === "zh-CN"
                          ? "正在重新核对课堂状态"
                          : "Reconnecting to your classroom"
                        : classLifecycle === "completed"
                          ? locale === "zh-CN"
                            ? "课堂已结束"
                            : "Class completed"
                          : t("student.checkin.waiting")
                  }
                >
                  <p>
                    {classSessionAuthority === "denied"
                      ? locale === "zh-CN"
                        ? "请核对账户与课程权限；登录失效时会显示重新登录入口。"
                        : "Check your account and course access. If your session expired, sign in again."
                      : classSessionAuthority === "transient"
                        ? locale === "zh-CN"
                          ? "连接暂时中断，正在重试。"
                          : "Connection interrupted. Retrying."
                        : classLifecycle === "completed"
                          ? locale === "zh-CN"
                            ? "可继续阅读课件，或在我的课堂记录中回看原题和回执。"
                            : "Continue reading, or review your questions and receipts in classroom history."
                          : t("student.checkin.waitingDetail")}
                  </p>
                </TaskCard>
              ) : null
            ) : null}
          </div>
          {!continued && !join && page !== "history" && signedInSession ? (
            <HistoryEntrance
              key={`hall:${signedInSession.account_id}`}
              accountId={signedInSession.account_id}
              onOpen={() => navigateDiscussion("/student?section=history")}
            />
          ) : null}

          {message &&
          !(join && !attendance) &&
          !surveyCurrent &&
          (!continued || message.tone === "error") ? (
            <Notice
              announce
              announcement={t(
                message.tone === "error"
                  ? "common.actionFailed"
                  : "common.statusUpdated",
              )}
              tone={message.tone ?? "error"}
            >
              {t(message.key)}
            </Notice>
          ) : null}

          {continued &&
          join &&
          attendance &&
          accountId &&
          ["active", "completed"].includes(classLifecycle) ? (
            <LearningReader
              assistantPolicy={assistantPolicy}
              allowBookmark={false}
              key={`reader:${accountId}:${join.class_session_id}`}
              scope={{
                accountId,
                courseId: attendance.course_id,
                classSessionId: join.class_session_id,
              }}
              actions={
                <>
                  <Button
                    variant="secondary"
                    onClick={() => showPage("activity")}
                  >
                    {locale === "zh-CN" ? "课堂活动" : "Classroom activities"}
                  </Button>
                  <ClassroomMaterialsEntry
                    source={{
                      kind: "class",
                      accountId,
                      courseId: attendance.course_id,
                      classId: join.class_session_id,
                      student: true,
                    }}
                  />
                  {activityNotice ? (
                    <span role="status">
                      {locale === "zh-CN"
                        ? "老师已发布活动，点击进入。"
                        : "An activity is ready. Select it to participate."}
                    </span>
                  ) : null}

                  {continued &&
                  join &&
                  attendance &&
                  classSessionActive &&
                  networkingCourseReference ? (
                    <>
                      <HandRaisePanel
                        compact
                        accountId={accountId}
                        classSessionId={join.class_session_id}
                        courseId={attendance.course_id}
                        courseReference={networkingCourseReference}
                        key={`hand-raise:${accountId}:${attendance.course_id}:${join.class_session_id}`}
                      />
                    </>
                  ) : null}
                </>
              }
              discussionSlot={
                classLifecycle === "active" ? (
                  displayNameFact?.state === "confirmed" ||
                  displayNameFact?.state === "frozen" ? (
                    <DiscussionPanel
                      accountId={accountId}
                      courseId={attendance.course_id}
                      classSessionId={join.class_session_id}
                      courseReference={networkingCourseReference}
                      role="student"
                      displayName={displayNameFact.display_name ?? undefined}
                    />
                  ) : page === "reader" ? (
                    <ClassSessionDisplayNamePanel
                      accountId={accountId}
                      classSessionId={join.class_session_id}
                      courseId={attendance.course_id}
                      onFactChange={updateDisplayNameFact}
                      participationRequired={true}
                      reloadGeneration={displayNameReloadGeneration}
                    />
                  ) : null
                ) : null
              }
              visible={homePage === "lobby" && page === "reader"}
            />
          ) : null}
          {continued && page === "activity" ? (
            <div className={styles.learningNav}>
              <Button
                variant="secondary"
                onClick={() =>
                  showPage(page === "activity" ? "reader" : "activity")
                }
              >
                {page === "activity"
                  ? locale === "zh-CN"
                    ? "返回课件"
                    : "Back to slides"
                  : locale === "zh-CN"
                    ? "查看课堂活动"
                    : "View activity"}
              </Button>
            </div>
          ) : null}
          <div
            hidden={!continued || page !== "activity"}
            className={styles.activityPage}
          >
            <h2 id="student-activity-heading" tabIndex={-1}>
              {locale === "zh-CN" ? "课堂活动" : "Classroom activity"}
            </h2>
            {continued && join && attendance && accountId ? (
              <ClassroomActivities
                key={`activities:${accountId}:${join.class_session_id}`}
                accountId={accountId}
                courseId={attendance.course_id}
                sessionId={join.class_session_id}
                courseReference={networkingCourseReference}
                displayNameReady={
                  displayNameFact?.state === "confirmed" ||
                  displayNameFact?.state === "frozen"
                }
                onAttemptConfirmed={refreshDisplayNameAfterAttempt}
                onQuizAvailability={onQuizAvailability}
                onPseudonymousRequirementChange={setLivePollNeedsDisplayName}
              >
                {profileGraphCanPresent ? (
                  <ProfileGraphNetworkingPanel
                    accountId={accountId}
                    classSessionId={join.class_session_id}
                    courseReference={networkingCourseReference}
                    key={`profile-graph-networking:${accountId}:${attendance.course_id}:${join.class_session_id}`}
                    onPresentationStateChange={setProfileGraphPresentation}
                    onActivityChange={setNetworkingActivityId}
                    hideEnded={Boolean(initialSurveyId) || surveyCurrent}
                    realName={rosterRealName}
                  />
                ) : null}

                {continued &&
                join &&
                attendance &&
                accountId &&
                page === "activity" &&
                !profileGraphIsForeground &&
                !quizRunning ? (
                  <ClassSessionDisplayNamePanel
                    accountId={accountId}
                    classSessionId={join.class_session_id}
                    courseId={attendance.course_id}
                    onFactChange={updateDisplayNameFact}
                    participationRequired={
                      (exitPulseNeedsDisplayName || livePollNeedsDisplayName) &&
                      displayNameFact?.state !== "confirmed" &&
                      displayNameFact?.state !== "frozen"
                    }
                    reloadGeneration={displayNameReloadGeneration}
                  />
                ) : null}
              </ClassroomActivities>
            ) : null}
            {(!continued || !join) &&
            !quizRunning &&
            !profileGraphIsForeground &&
            classSessionAuthority !== "denied" ? (
              <details
                className={styles.contextDisclosure}
                data-survey-disclosure="true"
                open={page === "activity" || !continued}
              >
                <summary>
                  {t("student.survey.section")} ·{" "}
                  {t(surveyDisclosureStatus(surveyState))}
                </summary>
                <SurveyForm
                  key={`${sessionGeneration}:${join?.class_session_id ?? "entry"}`}
                  active={
                    (!join || (continued && classSessionActive)) &&
                    !classroomInputBlocksOtherTasks
                  }
                  discoveryFailed={surveyDiscoveryFailed}
                  displayNameReady={
                    displayNameFact?.state === "confirmed" ||
                    displayNameFact?.state === "frozen"
                  }
                  initialId={initialSurveyId}
                  onAttemptConfirmed={refreshDisplayNameAfterAttempt}
                  onPseudonymousRequirementChange={setExitPulseNeedsDisplayName}
                  onStateChange={setSurveyState}
                />
              </details>
            ) : null}
          </div>
          <StudentHeaderSlot target="student-account-context">
            <details className={styles.contextDisclosure}>
              <summary>{t("student.context.summary")}</summary>
              <StudentDashboard client={studentReadClient} />
              {continued ? (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={chooseAnotherClassroom}
                >
                  {locale === "zh-CN"
                    ? "进入其他课堂"
                    : "Enter another classroom"}
                </Button>
              ) : null}
            </details>
          </StudentHeaderSlot>
        </div>
      </div>
    </section>
  );
}

function focusStudentTask() {
  requestAnimationFrame(() =>
    document.getElementById("student-current-task-heading")?.focus(),
  );
}

function readJoin(): SavedJoin | undefined {
  try {
    const value = window.localStorage.getItem(storageKey);
    if (!value) return undefined;
    const saved: unknown = JSON.parse(value);
    if (!saved || typeof saved !== "object") return undefined;
    const candidate = saved as Record<string, unknown>;
    if (
      typeof candidate.class_session_id !== "string" ||
      !(
        (candidate.join_flow_handle === undefined &&
          candidate.browser_nonce === undefined) ||
        (typeof candidate.join_flow_handle === "string" &&
          typeof candidate.browser_nonce === "string")
      )
    ) {
      return undefined;
    }
    return candidate as SavedJoin;
  } catch {
    return undefined;
  }
}

function writeJoin(join: SavedJoin) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(join));
  } catch {
    // Storage is only a convenience; authenticated recovery also works without it.
  }
}

function clearJoinCredentialFromUrl() {
  const url = new URL(window.location.href);
  url.searchParams.delete("access_code");
  url.searchParams.delete("join");
  url.searchParams.delete("token");
  window.history.replaceState(
    window.history.state,
    "",
    `${url.pathname}${url.search}${url.hash}`,
  );
}

function studentErrorMessage(error: unknown): Message {
  if (error instanceof ApiClientError) {
    if (error.code === "unauthenticated") {
      return { key: "errors.unauthenticated", tone: "error" };
    }
    if (
      error.code === "join_token_expired" ||
      error.code === "join_flow_invalid"
    ) {
      return { key: "errors.joinInvalid", tone: "error" };
    }
    if (error.code === "check_in_closed") {
      return { key: "errors.checkinClosed", tone: "error" };
    }
    if (error.code === "forbidden") {
      return { key: "errors.forbidden", tone: "error" };
    }
    if (error.code === "resource_not_found") {
      return { key: "errors.resourceNotFound", tone: "error" };
    }
    if (error.code === "dependency_unavailable") {
      return { key: "errors.dependencyUnavailable", tone: "error" };
    }
  }
  return { key: "errors.unknownTransport", tone: "error" };
}

function surveyDisclosureStatus(state: StudentSurveyState): MessageKey {
  switch (state) {
    case "idle":
    case "lobby":
      return "student.survey.notOpenShort";
    case "open":
      return "student.survey.openShort";
    case "pending":
      return "student.survey.submitting";
    case "unknown":
      return "student.survey.unknownTitle";
    case "confirmed":
      return "student.survey.confirmed";
    case "locked":
      return "student.survey.locked";
    case "closed":
      return "student.survey.closed";
  }
}

function JoinConfirmation({
  children,
  onClose,
}: {
  children: ReactNode;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    document.getElementById("student-current-task-heading")?.focus();
    return () => {
      element?.close();
      requestAnimationFrame(() => {
        if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
      });
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className={styles.joinConfirmation}
      aria-labelledby="student-current-task-heading"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {children}
    </dialog>
  );
}
