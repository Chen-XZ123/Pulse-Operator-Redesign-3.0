"use client";

import { TeachingConsoleDisplay } from "./teaching-console-display";

import {
  isOlderSurveyResult,
  surveyResultStamp,
  type SurveyResultStamp,
} from "../../lib/surveys/wall-snapshot";
import { surveyResultsPublished } from "../../lib/surveys/presentation";
import { SurveyWallDisplay } from "./survey-wall-display";
import { SurveyResultBreakdown } from "../_components/survey-result-breakdown";
import {
  ApiClientError,
  getDisplayExitPulse,
  getDisplayLivePoll,
  getDisplaySessionProjection,
  type ApiClientOptions,
  type DisplaySessionProjection,
  type DisplaySurveyResult,
  type DisplaySpeedNetworkingSnapshot,
  type DisplayLivePollResult,
} from "@classroom-tool/api-client";
import { StudentEntryQr } from "../_components/student-entry-qr";
import { checkInIsOpen } from "../_components/check-in-state";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";

import { useI18n, type MessageKey } from "../_components/i18n";
import {
  AppShell,
  Button,
  Diagnostics,
  Notice,
  RoleHeader,
  StatusBadge,
  TaskCard,
} from "../_components/ui";
import { VersionStatus } from "../_components/version-status";
import {
  createBrowserProjectionRecovery,
  createFetchProjectionRecoveryStream,
  startAuthoritativeRestReconciliation,
} from "../../lib/realtime/projection-recovery";
import {
  loadSpeedNetworkingProjection,
  displayDeviceSession,
  normalizeStudentEntry,
} from "./display-entry";
import styles from "./display.module.css";
import { PulseBrand } from "../_components/ui/pulse-brand";
import { SpeedNetworkingDisplay } from "./speed-networking-display";
import {
  SpeedNetworkingA1Display,
  useSpeedNetworkingA1DisplayRecovery,
} from "./speed-networking-a1-display";
import { LivePollDisplay } from "./live-poll-display";
import {
  ContinuousNetworkingDisplay,
  useContinuousNetworkingDisplayRecovery,
} from "./continuous-networking-display";
import { ProfileGraphDisplay } from "./profile-graph-display";
import { useProfileGraphDisplayRecovery } from "./profile-graph-display-recovery";

const injectedBaseUrl =
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim();
const clientOptions = injectedBaseUrl ? { baseUrl: injectedBaseUrl } : {};
const DISPLAY_SESSION_RECONCILIATION_MS = 5_000;

type DisplayMode = "connecting" | "live" | "revoked" | "setup";
type Credentials = {
  readonly accessCode: string;
  readonly courseReference: string;
  readonly entryUrl: string;
  readonly generation: number;
  readonly grant: string;
  readonly sessionId: string;
};
type DisplayMessage = {
  readonly key: MessageKey;
  readonly tone: "error" | "info" | "success" | "warning";
};
type RecoveryStatus = "live" | "polling" | "recovering";
const isConfirmedRecoveryStatus = (
  status: RecoveryStatus | undefined,
): boolean => status === "live" || status === "polling";
type NetworkingProjection =
  | { readonly kind: "absent" }
  | {
      readonly kind: "ready";
      readonly value: DisplaySpeedNetworkingSnapshot;
    };

export function DisplayWorkspace() {
  const { t } = useI18n();
  const [sessionId, setSessionId] = useState("");
  const [grant, setGrant] = useState("");
  const [courseReference, setCourseReference] = useState("");
  const [entryUrl, setEntryUrl] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [authorized, setAuthorized] = useState<Credentials>();
  const [projection, setProjection] = useState<DisplaySessionProjection>();
  const surveyWatermarks = useRef(new Map<string, SurveyResultStamp>());
  const admitSurveyResult = useCallback(
    (id: string, value: SurveyResultStamp) => {
      const key = `${generation.current}:${id}`;
      if (isOlderSurveyResult(surveyWatermarks.current.get(key), value))
        return false;
      surveyWatermarks.current.set(key, surveyResultStamp(value));
      return true;
    },
    [],
  );
  const [survey, setSurvey] = useState<DisplaySurveyResult>();
  const [networking, setNetworking] =
    useState<DisplaySpeedNetworkingSnapshot>();
  const [livePoll, setLivePoll] = useState<DisplayLivePollResult>();
  const [livePollResultScope, setLivePollResultScope] = useState<{
    instanceId: string;
    generation: number;
  }>();
  const [message, setMessage] = useState<DisplayMessage>();
  const [recoveryStatuses, setRecoveryStatuses] = useState<
    Record<string, RecoveryStatus>
  >({});
  const [mode, setMode] = useState<DisplayMode>("setup");
  const [now, setNow] = useState(() => Date.now());
  const generation = useRef(0);
  const deviceWrites = useRef<Promise<unknown>>(Promise.resolve());
  const [deviceExpiresAt, setDeviceExpiresAt] = useState<string>();
  const clearDevice = useCallback(() => {
    setDeviceExpiresAt(undefined);
    deviceWrites.current = deviceWrites.current
      .catch(() => undefined)
      .then(() => displayDeviceSession("DELETE", clientOptions))
      .catch(() => undefined);
  }, []);
  const cancelAutomaticRestore = () => {
    generation.current += 1;
    validationRequest.current?.abort();
    setMode("setup");
  };
  const validationRequest = useRef<AbortController | undefined>(undefined);
  const setRecoveryStatus = useCallback(
    (key: string, status: RecoveryStatus) =>
      setRecoveryStatuses((current) =>
        current[key] === status ? current : { ...current, [key]: status },
      ),
    [],
  );
  const clearRecoveryStatus = useCallback((key: string) => {
    setRecoveryStatuses((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }, []);
  const applyAuthoritativeJoinEntry = useCallback(
    (value: DisplaySessionProjection) => {
      // Preserve query-parameter fallback while talking to an older API, but
      // once the API advertises this field its null value is authoritative.
      if (!displayCheckInOpen(value)) {
        setAccessCode("");
        setEntryUrl("");
        return;
      }
      if (value.current_join_entry === undefined) return;
      const nextAccessCode =
        value.current_join_entry?.classroom_access_code ?? "";
      setAccessCode(nextAccessCode);
      setEntryUrl(
        normalizeStudentEntry(
          value.current_join_entry?.short_link ?? "",
          nextAccessCode,
          window.location.origin,
        ),
      );
    },
    [],
  );
  const recoveryMessage = useMemo<DisplayMessage | undefined>(() => {
    if (!authorized) return undefined;
    const statuses = Object.values(recoveryStatuses);
    if (statuses.some((status) => status === "recovering"))
      return {
        key: "display.projection.networkRecovery",
        tone: "warning",
      };
    if (statuses.some((status) => status === "polling"))
      return { key: "display.projection.polling", tone: "info" };
    if (statuses.length > 0)
      return { key: "display.projection.connected", tone: "success" };
    return undefined;
  }, [authorized, recoveryStatuses]);

  const revoke = useCallback(() => {
    clearDevice();
    validationRequest.current?.abort();
    generation.current += 1;
    setAuthorized(undefined);
    setProjection(undefined);
    setSurvey(undefined);
    setNetworking(undefined);
    setLivePoll(undefined);
    setRecoveryStatuses({});
    setGrant("");
    setEntryUrl("");
    setAccessCode("");
    setMessage(undefined);
    setMode("revoked");
  }, [clearDevice]);
  // A non-closed classroom activity owns the Display foreground. Background
  // Networking projections are not visible in that state, so release their
  // recoveries rather than consuming HTTP/1.1 slots needed by its live state.
  const foregroundActivity =
    projection?.current_activity !== null &&
    projection?.current_activity !== undefined &&
    projection.current_activity.state !== "closed";
  const backgroundNetworkingAuthority = foregroundActivity
    ? undefined
    : authorized;
  const handleContinuousRecoveryStatus = useCallback(
    (status: "clear" | RecoveryStatus) => {
      if (status === "clear")
        clearRecoveryStatus("speed-networking-continuous");
      else setRecoveryStatus("speed-networking-continuous", status);
    },
    [clearRecoveryStatus, setRecoveryStatus],
  );
  const handleProfileGraphRecoveryStatus = useCallback(
    (status: "clear" | RecoveryStatus) => {
      if (status === "clear")
        clearRecoveryStatus("speed-networking-profile-graph");
      else setRecoveryStatus("speed-networking-profile-graph", status);
    },
    [clearRecoveryStatus, setRecoveryStatus],
  );
  const profileGraphRecovery = useProfileGraphDisplayRecovery({
    authority: backgroundNetworkingAuthority,
    onDenied: revoke,
    onStatus: handleProfileGraphRecoveryStatus,
  });
  // Only the newest available networking model owns a live recovery stream.
  // Keeping every historical model connected can exhaust a browser's
  // per-origin HTTP/1.1 connection slots and starve the authoritative REST
  // snapshot that the current Profile Graph needs to render.
  const continuousAuthority =
    profileGraphRecovery.kind === "absent"
      ? backgroundNetworkingAuthority
      : undefined;
  const continuousRecovery = useContinuousNetworkingDisplayRecovery({
    authority: continuousAuthority,
    onDenied: revoke,
    onStatus: handleContinuousRecoveryStatus,
  });
  const handleTeacherA1RecoveryStatus = useCallback(
    (status: "clear" | RecoveryStatus) => {
      if (status === "clear") clearRecoveryStatus("speed-networking-a1");
      else setRecoveryStatus("speed-networking-a1", status);
    },
    [clearRecoveryStatus, setRecoveryStatus],
  );
  const teacherA1Authority =
    profileGraphRecovery.kind === "absent" &&
    continuousRecovery.kind === "absent"
      ? backgroundNetworkingAuthority
      : undefined;
  const teacherA1Recovery = useSpeedNetworkingA1DisplayRecovery({
    authority: teacherA1Authority,
    onDenied: revoke,
    onStatus: handleTeacherA1RecoveryStatus,
  });
  const historicalNetworkingAuthority =
    profileGraphRecovery.kind === "absent" &&
    continuousRecovery.kind === "absent" &&
    (teacherA1Recovery.result.kind === "absent" ||
      (teacherA1Recovery.result.kind === "ready" &&
        (teacherA1Recovery.result.snapshot.state === "draft" ||
          teacherA1Recovery.result.snapshot.state === "closed")))
      ? backgroundNetworkingAuthority
      : undefined;

  const refresh = useCallback(
    async (credentials: Credentials, signal: AbortSignal) => {
      const options = displayBearerOptions(signal);
      const current = () => generation.current === credentials.generation;
      const sessionRequest = getDisplaySessionProjection(
        credentials.sessionId,
        credentials.grant,
        options,
      );

      try {
        const nextProjection = await sessionRequest;
        if (!current()) return;
        // Commit the authorization reads before opening recoveries. A Display
        // stream may be unavailable, but a fresh bearer-only REST snapshot is
        // still sufficient to show the permitted aggregate safely.
        let nextNetworking: DisplaySpeedNetworkingSnapshot | undefined;
        let networkingUnavailable = false;
        let authorizedProjection = nextProjection;
        try {
          const networkingRead = await readAuthorizedNetworkingProjection(
            credentials,
            signal,
          );
          nextNetworking =
            networkingRead.networking.kind === "ready"
              ? networkingRead.networking.value
              : undefined;
          authorizedProjection =
            networkingRead.reauthorization ?? authorizedProjection;
        } catch (error) {
          if (isInvalidGrant(error)) throw error;
          networkingUnavailable = true;
        }
        if (!current()) return;
        setRecoveryStatuses({
          "class-session": "live",
          "speed-networking": networkingUnavailable ? "recovering" : "live",
        });
        setAuthorized(credentials);
        setNetworking(nextNetworking);
        applyAuthoritativeJoinEntry(authorizedProjection);
        setProjection(authorizedProjection);
        setMode("live");
        return true;
      } catch (error) {
        if (!current()) return;
        if (isInvalidGrant(error)) {
          revoke();
        } else {
          generation.current += 1;
          setAuthorized(undefined);
          setProjection(undefined);
          setSurvey(undefined);
          setNetworking(undefined);
          setLivePoll(undefined);
          setMessage({ key: displayErrorKey(error), tone: "error" });
          setMode("setup");
        }
      }
    },
    [applyAuthoritativeJoinEntry, revoke],
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nextSessionId = params.get("sessionId") ?? "";
    const nextCourseReference = params.get("course") ?? "";
    const nextAccessCode =
      params.get("accessCode") ?? params.get("access_code") ?? "";
    const nextEntry = params.get("entry") ?? params.get("student") ?? "";
    setSessionId(nextSessionId);
    setCourseReference(nextCourseReference);
    setAccessCode(nextAccessCode);
    setEntryUrl(
      normalizeStudentEntry(nextEntry, nextAccessCode, window.location.origin),
    );
  }, []);

  useEffect(() => {
    let active = true;
    const expectedGeneration = generation.current;
    // A failed restore also clears the cookie. Serialize its response with
    // later saves: generation checks cannot undo browser Set-Cookie effects.
    const restored = deviceWrites.current
      .catch(() => undefined)
      .then(() => displayDeviceSession("GET", clientOptions));
    deviceWrites.current = restored.catch(() => undefined);
    void restored
      .then(async (saved) => {
        if (!active || generation.current !== expectedGeneration || !saved)
          return;
        const requested = new URLSearchParams(window.location.search).get(
          "sessionId",
        );
        if (requested && requested !== saved.class_session_id) return;
        const controller = new AbortController();
        validationRequest.current = controller;
        setSessionId(saved.class_session_id);
        setCourseReference(saved.course_reference);
        setGrant(saved.grant);
        setDeviceExpiresAt(saved.expires_at);
        setMode("connecting");
        await refresh(
          {
            accessCode: "",
            entryUrl: "",
            courseReference: saved.course_reference,
            sessionId: saved.class_session_id,
            grant: saved.grant,
            generation: expectedGeneration,
          },
          controller.signal,
        );
      })
      .catch(() => undefined);
    return () => {
      active = false;
      validationRequest.current?.abort();
    };
  }, [refresh]);

  useEffect(() => {
    if (!deviceExpiresAt) return;
    const timer = window.setTimeout(
      revoke,
      Math.max(0, Date.parse(deviceExpiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [deviceExpiresAt, revoke]);

  useEffect(() => {
    if (projection?.class_session.state === "completed") revoke();
  }, [projection?.class_session.state, revoke]);

  useEffect(() => {
    if (survey?.state !== "open" || !survey.closes_at) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [survey?.closes_at, survey?.state]);

  useEffect(() => {
    if (!authorized?.courseReference) return;
    const recoveryKey = "class-session";
    setRecoveryStatus(recoveryKey, "recovering");
    const base = (injectedBaseUrl ?? "/api").replace(/\/$/u, "");
    const scope = {
      course_reference: authorized.courseReference,
      projection: "class-session.v1",
      session_reference: authorized.sessionId,
    } as const;
    const query = new URLSearchParams(scope);
    const streamUrl = `${base}/v1/realtime/projection-invalidations?${query.toString()}`;
    const recovery = createBrowserProjectionRecovery<DisplaySessionProjection>({
      policy: {
        maximum_stream_failures: 1,
        polling_initial_ms: 2_000,
      },
      readSnapshot: async ({ signal }) => {
        try {
          const value = await getDisplaySessionProjection(
            authorized.sessionId,
            authorized.grant,
            displayBearerOptions(signal),
          );
          return {
            scope: value.projection_scope,
            value,
            version: value.projection_version,
          };
        } catch (error) {
          if (isInvalidGrant(error)) {
            throw { cause: error, code: "forbidden" };
          }
          throw error;
        }
      },
      scope,
      stream: () =>
        createFetchProjectionRecoveryStream({
          authorization: `Bearer ${authorized.grant}`,
          url: streamUrl,
        }),
      streamUrl,
    });
    let authorizationTimer: number | undefined;
    let reconciliationTimer: number | undefined;
    let pollingAdmission:
      | {
          readonly baseline: {
            readonly snapshot: object | undefined;
            readonly version: number | undefined;
          };
          confirmed: boolean;
        }
      | undefined;
    const resetPollingAdmission = () => {
      pollingAdmission = undefined;
    };
    const pollingSnapshotIsConfirmed = (
      snapshot: object | undefined,
      version: number | undefined,
    ) => {
      if (!pollingAdmission) {
        pollingAdmission = {
          baseline: { snapshot, version },
          confirmed: false,
        };
        return false;
      }
      // The shared client replaces its snapshot wrapper only after abort,
      // scope, version and full-read-epoch admission. Identity also allows a
      // same-version authoritative reread to confirm this polling cycle.
      if (
        !pollingAdmission.confirmed &&
        snapshot !== undefined &&
        snapshot !== pollingAdmission.baseline.snapshot
      )
        pollingAdmission.confirmed = true;
      return pollingAdmission.confirmed;
    };
    const stopAuthoritativeReconciliation = () => {
      if (reconciliationTimer === undefined) return;
      window.clearInterval(reconciliationTimer);
      reconciliationTimer = undefined;
    };
    const scheduleAuthorizationRead = (value: DisplaySessionProjection) => {
      if (authorizationTimer !== undefined)
        window.clearTimeout(authorizationTimer);
      const expiresAt = Date.parse(value.display_grant_expires_at);
      const serverTime = Date.parse(value.server_time);
      const serverDelay = expiresAt - serverTime;
      const delay = Number.isFinite(serverDelay)
        ? Math.max(1, serverDelay)
        : 30_000;
      authorizationTimer = window.setTimeout(() => {
        authorizationTimer = undefined;
        recovery.requestSnapshot();
      }, delay);
    };
    const reauthorizeWhenVisible = () => {
      if (document.visibilityState === "visible") recovery.requestSnapshot();
    };
    document.addEventListener("visibilitychange", reauthorizeWhenVisible);
    const remove = recovery.subscribe((view) => {
      if (generation.current !== authorized.generation) return;
      if (
        view.state === "unauthorized" ||
        view.failure?.code === "authorization_denied"
      ) {
        resetPollingAdmission();
        stopAuthoritativeReconciliation();
        revoke();
        return;
      }
      if (view.failure || view.state === "stale") {
        resetPollingAdmission();
        setProjection(undefined);
        setSurvey(undefined);
        setNetworking(undefined);
        setRecoveryStatus(recoveryKey, "recovering");
        return;
      }
      if (view.state === "connecting" || view.state === "recovering") {
        setRecoveryStatus(recoveryKey, "recovering");
        return;
      }
      if (view.state === "polling") {
        if (view.snapshot) {
          scheduleAuthorizationRead(view.snapshot.value);
          applyAuthoritativeJoinEntry(view.snapshot.value);
          setProjection(view.snapshot.value);
          setMode("live");
        }
        // The shared recovery emits raw `polling` before its first fallback
        // REST read. Only publish confirmed polling after a later successful
        // read has settled and the client has admitted its snapshot.
        setRecoveryStatus(
          recoveryKey,
          pollingSnapshotIsConfirmed(view.snapshot, view.snapshot?.version)
            ? "polling"
            : "recovering",
        );
        return;
      }
      if (view.state === "live") {
        resetPollingAdmission();
        if (view.snapshot) {
          scheduleAuthorizationRead(view.snapshot.value);
          applyAuthoritativeJoinEntry(view.snapshot.value);
          setProjection(view.snapshot.value);
          setMode("live");
        }
        setRecoveryStatus(recoveryKey, "live");
      }
    });
    recovery.start();
    // SSE invalidations are best-effort. Reconcile the authoritative Display
    // projection at a bounded cadence even while the stream looks healthy.
    // ProjectionRecoveryClient coalesces a tick with any in-flight read.
    reconciliationTimer = window.setInterval(() => {
      if (generation.current === authorized.generation)
        recovery.requestSnapshot();
    }, DISPLAY_SESSION_RECONCILIATION_MS);
    return () => {
      resetPollingAdmission();
      stopAuthoritativeReconciliation();
      if (authorizationTimer !== undefined)
        window.clearTimeout(authorizationTimer);
      document.removeEventListener("visibilitychange", reauthorizeWhenVisible);
      clearRecoveryStatus(recoveryKey);
      remove();
      void recovery.close().catch(() => undefined);
    };
  }, [
    applyAuthoritativeJoinEntry,
    authorized,
    clearRecoveryStatus,
    revoke,
    setRecoveryStatus,
  ]);

  useEffect(() => {
    if (!historicalNetworkingAuthority?.courseReference) {
      setNetworking(undefined);
      clearRecoveryStatus("speed-networking");
      return;
    }
    const recoveryKey = "speed-networking";
    setRecoveryStatus(recoveryKey, "recovering");
    const base = (injectedBaseUrl ?? "/api").replace(/\/$/u, "");
    const scope = {
      course_reference: historicalNetworkingAuthority.courseReference,
      projection: "speed-networking.v1",
      session_reference: historicalNetworkingAuthority.sessionId,
    } as const;
    const streamUrl = `${base}/v1/realtime/projection-invalidations?${new URLSearchParams(scope).toString()}`;
    const recovery = createBrowserProjectionRecovery<NetworkingProjection>({
      policy: { polling_initial_ms: 2_000 },
      readSnapshot: async ({ signal }) => {
        try {
          const value = await readAuthorizedNetworkingProjection(
            historicalNetworkingAuthority,
            signal,
          );
          return {
            scope,
            value: value.networking,
            version:
              value.networking.kind === "ready"
                ? value.networking.value.projection_version
                : 1,
          };
        } catch (error) {
          if (isInvalidGrant(error)) throw { cause: error, code: "forbidden" };
          throw error;
        }
      },
      scope,
      stream: () =>
        createFetchProjectionRecoveryStream({
          authorization: `Bearer ${historicalNetworkingAuthority.grant}`,
          url: streamUrl,
        }),
      streamUrl,
    });
    const remove = recovery.subscribe((view) => {
      if (generation.current !== historicalNetworkingAuthority.generation)
        return;
      if (
        view.state === "unauthorized" ||
        view.failure?.code === "authorization_denied"
      ) {
        revoke();
        return;
      }
      if (view.failure || view.state === "stale") {
        setNetworking(undefined);
        setRecoveryStatus(recoveryKey, "recovering");
        return;
      }
      if (view.state === "connecting" || view.state === "recovering") {
        setRecoveryStatus(recoveryKey, "recovering");
        return;
      }
      if (view.state === "polling") {
        setNetworking(
          view.snapshot?.value.kind === "ready"
            ? view.snapshot.value.value
            : undefined,
        );
        setRecoveryStatus(recoveryKey, "polling");
        return;
      }
      if (view.state === "live") {
        if (view.snapshot)
          setNetworking(
            view.snapshot.value.kind === "ready"
              ? view.snapshot.value.value
              : undefined,
          );
        setRecoveryStatus(recoveryKey, "live");
      }
    });
    recovery.start();
    return () => {
      remove();
      clearRecoveryStatus(recoveryKey);
      void recovery.close().catch(() => undefined);
    };
  }, [
    clearRecoveryStatus,
    historicalNetworkingAuthority,
    revoke,
    setRecoveryStatus,
  ]);

  const currentExitPulseId =
    projection?.current_activity?.activity_kind === "exit_pulse"
      ? projection.current_activity.exit_pulse_instance_id
      : undefined;
  const currentLivePollId =
    projection?.current_activity?.activity_kind === "live_poll"
      ? projection.current_activity.live_poll_instance_id
      : undefined;
  const currentActivityKind = projection?.current_activity?.activity_kind;
  const currentActivityOpen = projection?.current_activity?.state !== "closed";
  useEffect(() => {
    if (
      !authorized?.courseReference ||
      !currentLivePollId ||
      currentActivityKind !== "live_poll"
    ) {
      setLivePoll(undefined);
      return;
    }
    const recoveryKey = `live-survey:${currentActivityKind}`;
    if (!currentActivityOpen) {
      // A teacher can reveal results after closing. Reconcile their visibility
      // without occupying a stream needed by foreground Networking projections.
      const controller = new AbortController();
      let retry: ReturnType<typeof setTimeout> | undefined;
      setLivePoll(undefined);
      setRecoveryStatus(recoveryKey, "recovering");
      const readFinal = async () => {
        try {
          const value = await getDisplayLivePoll(
            authorized.sessionId,
            authorized.grant,
            displayBearerOptions(controller.signal),
          );
          if (
            controller.signal.aborted ||
            generation.current !== authorized.generation
          )
            return;
          const valueId =
            value.activity_kind === "live_poll"
              ? value.live_poll_instance_id
              : undefined;
          if (valueId === currentLivePollId && value.state === "closed") {
            if (admitSurveyResult(valueId, value)) setLivePoll(value);
          } else setLivePoll(undefined);
          setRecoveryStatus(recoveryKey, "live");
        } catch (error) {
          if (
            controller.signal.aborted ||
            generation.current !== authorized.generation
          )
            return;
          if (isDisplayGrantDenied(error)) {
            revoke();
            return;
          }
          setLivePoll(undefined);
          setRecoveryStatus(recoveryKey, "recovering");
        }
        if (
          !controller.signal.aborted &&
          generation.current === authorized.generation
        )
          retry = setTimeout(() => void readFinal(), 2000);
      };
      void readFinal();
      return () => {
        controller.abort();
        if (retry !== undefined) clearTimeout(retry);
        clearRecoveryStatus(recoveryKey);
      };
    }
    // A newly opened activity has state_version >= 1 but result version 0.
    // Recover its lifecycle first; a zero result version is not a committed
    // results projection and must never be promoted to an invented version.
    const definitions = [
      {
        projection: "live-poll-state.v1",
        version: (value: DisplayLivePollResult) => value.state_version,
      },
      ...(livePollResultScope?.instanceId === currentLivePollId &&
      livePollResultScope.generation === authorized.generation
        ? [
            {
              projection: "live-poll-results.v1",
              version: (value: DisplayLivePollResult) => value.version,
            },
          ]
        : []),
    ];
    const base = (injectedBaseUrl ?? "/api").replace(/\/$/u, "");
    const cleanups = definitions.map(
      ({ projection: projectionName, version }) => {
        const key = `${recoveryKey}:${projectionName}`;
        const scope = {
          course_reference: authorized.courseReference,
          projection: projectionName,
          session_reference: authorized.sessionId,
        };
        const streamUrl = `${base}/v1/realtime/projection-invalidations?${new URLSearchParams(scope).toString()}`;
        setRecoveryStatus(key, "recovering");
        const recovery = createBrowserProjectionRecovery<DisplayLivePollResult>(
          {
            policy: { maximum_stream_failures: 1, polling_initial_ms: 2_000 },
            readSnapshot: async ({ signal }) => {
              try {
                const value = await getDisplayLivePoll(
                  authorized.sessionId,
                  authorized.grant,
                  displayBearerOptions(signal),
                );
                return { scope, value, version: version(value) };
              } catch (error) {
                if (isDisplayGrantDenied(error))
                  throw { cause: error, code: "forbidden" };
                throw error;
              }
            },
            scope,
            stream: () =>
              createFetchProjectionRecoveryStream({
                authorization: `Bearer ${authorized.grant}`,
                url: streamUrl,
              }),
            streamUrl,
          },
        );
        const remove = recovery.subscribe((view) => {
          if (generation.current !== authorized.generation) return;
          if (
            view.state === "unauthorized" ||
            view.failure?.code === "authorization_denied"
          ) {
            revoke();
            return;
          }
          if (view.failure || view.state === "stale") {
            setLivePoll(undefined);
            setRecoveryStatus(key, "recovering");
            return;
          }
          if (view.state === "connecting" || view.state === "recovering") {
            setRecoveryStatus(key, "recovering");
            return;
          }
          if (view.snapshot) {
            const value = view.snapshot.value;
            const valueId =
              value.activity_kind === "live_poll"
                ? value.live_poll_instance_id
                : undefined;
            if (
              valueId === currentLivePollId &&
              admitSurveyResult(valueId, value)
            ) {
              setLivePoll((current) => {
                const sameInstance =
                  (current?.activity_kind === "live_poll"
                    ? current.live_poll_instance_id
                    : undefined) === valueId;
                return sameInstance &&
                  current &&
                  (current.state_version > value.state_version ||
                    current.version > value.version)
                  ? current
                  : value;
              });
              if (value.version >= 1)
                setLivePollResultScope((current) =>
                  current?.instanceId === valueId &&
                  current.generation === authorized.generation
                    ? current
                    : {
                        instanceId: valueId,
                        generation: authorized.generation,
                      },
                );
            }
          }
          setRecoveryStatus(key, view.state === "polling" ? "polling" : "live");
        });
        recovery.start();
        const stopReconciliation =
          startAuthoritativeRestReconciliation(recovery);
        return () => {
          stopReconciliation();
          remove();
          clearRecoveryStatus(key);
          void recovery.close().catch(() => undefined);
        };
      },
    );
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [
    admitSurveyResult,
    authorized,
    clearRecoveryStatus,
    currentActivityOpen,
    currentActivityKind,
    currentLivePollId,
    livePollResultScope,
    revoke,
    setRecoveryStatus,
  ]);

  useEffect(() => {
    setSurvey((current) =>
      currentExitPulseId &&
      current?.exit_pulse_instance_id === currentExitPulseId
        ? current
        : undefined,
    );
  }, [currentExitPulseId]);

  useEffect(() => {
    if (!authorized?.courseReference || !currentExitPulseId) return;
    const base = (injectedBaseUrl ?? "/api").replace(/\/$/u, "");
    const definitions = [
      {
        projection: "exit-pulse-state.v1",
        version: (value: DisplaySurveyResult) => value.state_version,
      },
      ...((survey?.version ?? 0) >= 1
        ? [
            {
              projection: "exit-pulse-results.v1",
              version: (value: DisplaySurveyResult) => value.version,
            },
          ]
        : []),
    ];
    for (const { projection: projectionName } of definitions)
      setRecoveryStatus(`survey:${projectionName}`, "recovering");
    const recoveries = definitions.map(
      ({ projection: projectionName, version }) => {
        const scope = {
          course_reference: authorized.courseReference,
          projection: projectionName,
          session_reference: authorized.sessionId,
        };
        const query = new URLSearchParams(scope);
        const streamUrl = `${base}/v1/realtime/projection-invalidations?${query.toString()}`;
        return {
          key: `survey:${projectionName}`,
          recovery: createBrowserProjectionRecovery<DisplaySurveyResult>({
            policy: {
              maximum_stream_failures: 1,
              polling_initial_ms: 2_000,
            },
            readSnapshot: async ({ signal }) => {
              try {
                const value = await getDisplayExitPulse(
                  authorized.sessionId,
                  authorized.grant,
                  displayBearerOptions(signal),
                );
                return { scope, value, version: version(value) };
              } catch (error) {
                if (isDisplayGrantDenied(error)) {
                  // ProjectionRecoveryClient treats `forbidden` as a terminal
                  // authorization denial and clears its own retained snapshot.
                  throw { cause: error, code: "forbidden" };
                }
                throw error;
              }
            },
            scope,
            stream: () =>
              createFetchProjectionRecoveryStream({
                authorization: `Bearer ${authorized.grant}`,
                url: streamUrl,
              }),
            streamUrl,
          }),
        };
      },
    );
    const removers = recoveries.map(({ key, recovery }) =>
      recovery.subscribe((view) => {
        if (generation.current !== authorized.generation) return;
        if (
          view.state === "unauthorized" ||
          view.failure?.code === "authorization_denied"
        ) {
          revoke();
          return;
        }
        if (view.failure || view.state === "stale") {
          setSurvey(undefined);
          setRecoveryStatus(key, "recovering");
          return;
        }
        if (view.state === "connecting" || view.state === "recovering") {
          setRecoveryStatus(key, "recovering");
          return;
        }
        if (view.state === "polling") {
          if (
            view.snapshot &&
            admitSurveyResult(
              view.snapshot.value.exit_pulse_instance_id,
              view.snapshot.value,
            )
          )
            setSurvey(view.snapshot.value);
          setRecoveryStatus(key, "polling");
          return;
        }
        if (view.state === "live") {
          if (
            view.snapshot &&
            admitSurveyResult(
              view.snapshot.value.exit_pulse_instance_id,
              view.snapshot.value,
            )
          )
            setSurvey(view.snapshot.value);
          setRecoveryStatus(key, "live");
        }
      }),
    );
    for (const { recovery } of recoveries) recovery.start();
    const stopReconciliations = recoveries.map(({ recovery }) =>
      startAuthoritativeRestReconciliation(recovery),
    );
    return () => {
      stopReconciliations.forEach((stop) => stop());
      removers.forEach((remove) => remove());
      for (const { projection: projectionName } of definitions)
        clearRecoveryStatus(`survey:${projectionName}`);
      for (const { recovery } of recoveries) void recovery.close();
    };
  }, [
    admitSurveyResult,
    authorized,
    clearRecoveryStatus,
    currentExitPulseId,
    revoke,
    setRecoveryStatus,
    survey?.version,
  ]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const submittedSessionId = String(form.get("sessionId") ?? "").trim();
    const submittedGrant = String(form.get("displayGrant") ?? "").trim();
    const submittedCourseReference = String(
      form.get("courseReference") ?? "",
    ).trim();
    if (!submittedSessionId || !submittedGrant || !submittedCourseReference)
      return;
    setSessionId(submittedSessionId);
    setGrant(submittedGrant);
    setCourseReference(submittedCourseReference);
    const next: Credentials = {
      accessCode,
      courseReference: submittedCourseReference,
      entryUrl,
      generation: generation.current + 1,
      grant: submittedGrant,
      sessionId: submittedSessionId,
    };
    generation.current = next.generation;
    validationRequest.current?.abort();
    const controller = new AbortController();
    validationRequest.current = controller;
    setMode("connecting");
    setMessage(undefined);
    setRecoveryStatuses({});
    setProjection(undefined);
    setSurvey(undefined);
    setNetworking(undefined);
    setLivePoll(undefined);
    const connected = await refresh(next, controller.signal);
    if (!connected || generation.current !== next.generation) return;
    deviceWrites.current = deviceWrites.current
      .catch(() => undefined)
      .then(async () => {
        if (generation.current !== next.generation) return;
        try {
          const saved = await displayDeviceSession("POST", clientOptions, {
            class_session_id: next.sessionId,
            grant: next.grant,
          });
          if (generation.current !== next.generation) {
            await displayDeviceSession("DELETE", clientOptions);
            return;
          }
          setDeviceExpiresAt(saved?.expires_at);
          setMessage({ key: "display.device.remembered", tone: "success" });
        } catch {
          if (generation.current === next.generation)
            setMessage({
              key: "display.device.rememberFailed",
              tone: "warning",
            });
        }
      });
  }

  if (mode === "live" && authorized && projection) {
    // A remembered-device acknowledgement must not mask degraded live data.
    const liveMessage =
      recoveryMessage?.tone === "warning"
        ? recoveryMessage
        : (message ?? recoveryMessage);
    const surveyStatuses = Object.entries(recoveryStatuses).filter(([key]) =>
      key.startsWith("survey:"),
    );
    const liveSurvey =
      currentExitPulseId &&
      survey?.exit_pulse_instance_id === currentExitPulseId &&
      surveyStatuses.length > 0 &&
      surveyStatuses.every(([, status]) => status !== "recovering")
        ? survey
        : undefined;
    // A closed classroom-input activity is historical. It must not keep the
    // Display pinned over a newly-created Speed Networking activity.
    const loadedLivePollId =
      livePoll?.activity_kind === "live_poll"
        ? livePoll.live_poll_instance_id
        : undefined;
    const authoritativeLivePoll =
      loadedLivePollId === currentLivePollId ? livePoll : undefined;
    const teacherA1Snapshot =
      teacherA1Recovery.result.kind === "ready"
        ? teacherA1Recovery.result.snapshot
        : undefined;
    const activeTeacherA1 =
      teacherA1Snapshot?.state === "open" ||
      teacherA1Snapshot?.state === "paused"
        ? teacherA1Snapshot
        : undefined;
    const finalTeacherA1 =
      teacherA1Snapshot?.state === "closed" ? teacherA1Snapshot : undefined;
    const historicalV1Eligible =
      teacherA1Recovery.result.kind === "absent" ||
      teacherA1Snapshot?.state === "closed" ||
      teacherA1Snapshot?.state === "draft";
    const teacherA1Recovering =
      !isConfirmedRecoveryStatus(recoveryStatuses["class-session"]) ||
      !isConfirmedRecoveryStatus(recoveryStatuses["speed-networking-a1"]);
    const continuousSnapshot =
      continuousRecovery.kind === "ready"
        ? continuousRecovery.snapshot
        : undefined;
    const continuousVisible =
      continuousSnapshot && continuousSnapshot.state !== "draft"
        ? continuousSnapshot
        : undefined;
    const continuousRecovering =
      !isConfirmedRecoveryStatus(recoveryStatuses["class-session"]) ||
      !isConfirmedRecoveryStatus(
        recoveryStatuses["speed-networking-continuous"],
      );
    const profileGraphSnapshot =
      profileGraphRecovery.kind === "ready"
        ? profileGraphRecovery.snapshot
        : undefined;
    // Draft is a real, teacher-created activity state. Present its rules on
    // the display instead of falling through to an unrelated classroom view.
    const profileGraphVisible = profileGraphSnapshot;
    const profileGraphRecovering =
      !isConfirmedRecoveryStatus(recoveryStatuses["class-session"]) ||
      !isConfirmedRecoveryStatus(
        recoveryStatuses["speed-networking-profile-graph"],
      );
    const showEntryCorner = displayCheckInOpen(projection) && !!entryUrl;
    return (
      <AppShell role="display-live" className={styles.projectionShell ?? ""}>
        <div className={styles.displayToolbar}>
          <PulseBrand />
          <Button
            onClick={() => {
              revoke();
              setMode("setup");
            }}
            variant="secondary"
          >
            {t("display.device.exit")}
          </Button>
        </div>
        <div className={styles.projectedContent}>
          <TeachingConsoleDisplay
            key={`${authorized.generation}:${authorized.sessionId}`}
            sessionId={authorized.sessionId}
            grant={authorized.grant}
            onDenied={revoke}
            options={clientOptions}
            refreshVersion={projection.projection_version}
            entryCorner={
              showEntryCorner ? (
                <aside
                  className={styles.entryCorner}
                  aria-label={t("display.projection.studentEntry")}
                >
                  <a
                    href={entryUrl}
                    aria-label={t("display.projection.openStudentEntry")}
                  >
                    <StudentEntryQr value={entryUrl} />
                  </a>
                  <span>{t("display.projection.checkinPhase")}</span>
                  {accessCode ? <strong>{accessCode}</strong> : null}
                </aside>
              ) : null
            }
            checkIn={
              displayCheckInOpen(projection) && entryUrl ? (
                <QrEntry accessCode={accessCode} entryUrl={entryUrl} />
              ) : (
                <Notice>{t("operator.session.checkInClosed")}</Notice>
              )
            }
          >
            <div className={styles.displayStage}>
              <div className={styles.displayForeground}>
                {currentActivityKind === "live_poll" &&
                foregroundActivity &&
                authoritativeLivePoll ? (
                  <LivePollDisplay snapshot={authoritativeLivePoll} />
                ) : foregroundActivity &&
                  currentActivityKind === "live_poll" ? (
                  <section
                    className={styles.networking}
                    aria-busy="true"
                    aria-labelledby="display-loading-activity"
                  >
                    <h1 id="display-loading-activity">
                      {t("operator.activities.livePoll")}
                    </h1>
                    <Notice>{t("display.projection.activityLoading")}</Notice>
                  </section>
                ) : !foregroundActivity && profileGraphVisible ? (
                  <ProfileGraphDisplay
                    checkedInCount={projection.attendance.total}
                    onDeadlineElapsed={profileGraphRecovery.requestSnapshot}
                    recovering={profileGraphRecovering}
                    snapshot={profileGraphVisible}
                  />
                ) : !foregroundActivity &&
                  profileGraphRecovery.kind === "absent" &&
                  continuousVisible ? (
                  <ContinuousNetworkingDisplay
                    recovering={continuousRecovering}
                    snapshot={continuousVisible}
                  />
                ) : !foregroundActivity &&
                  profileGraphRecovery.kind === "absent" &&
                  continuousRecovery.kind === "absent" &&
                  activeTeacherA1 ? (
                  <SpeedNetworkingA1Display
                    assignment={teacherA1Recovery.assignment}
                    recovering={teacherA1Recovering}
                    snapshot={activeTeacherA1}
                  />
                ) : !foregroundActivity &&
                  profileGraphRecovery.kind === "absent" &&
                  networking?.state === "open" &&
                  historicalV1Eligible &&
                  continuousRecovery.kind === "absent" ? (
                  <SpeedNetworkingDisplay
                    message={liveMessage}
                    snapshot={networking}
                  />
                ) : !foregroundActivity &&
                  profileGraphRecovery.kind === "absent" &&
                  continuousRecovery.kind === "absent" &&
                  finalTeacherA1 ? (
                  <SpeedNetworkingA1Display
                    assignment={teacherA1Recovery.assignment}
                    recovering={teacherA1Recovering}
                    snapshot={finalTeacherA1}
                  />
                ) : !foregroundActivity &&
                  authoritativeLivePoll?.state === "closed" ? (
                  <LivePollDisplay snapshot={authoritativeLivePoll} />
                ) : (
                  <LiveProjection
                    accessCode={accessCode}
                    entryUrl={showEntryCorner ? "" : entryUrl}
                    exitPulseOpenFallback={
                      currentActivityKind === "exit_pulse" &&
                      projection.current_activity?.state === "open" &&
                      !liveSurvey
                    }
                    message={liveMessage}
                    now={now}
                    projection={projection}
                    survey={
                      currentActivityKind === "exit_pulse"
                        ? liveSurvey
                        : undefined
                    }
                  />
                )}
              </div>
            </div>
          </TeachingConsoleDisplay>
        </div>
      </AppShell>
    );
  }

  if (mode === "live" && authorized) {
    return (
      <AppShell role="display-live">
        <section
          aria-labelledby="display-recovery-title"
          className={styles.recovery}
        >
          <PulseBrand />
          <h1 id="display-recovery-title">
            {t("display.projection.networkRecovery")}
          </h1>
        </section>
      </AppShell>
    );
  }

  if (mode === "revoked") {
    return (
      <AppShell role="display-live">
        <section
          aria-labelledby="display-revoked-title"
          className={styles.recovery}
        >
          <PulseBrand />
          <h1 id="display-revoked-title">{t("display.projection.revoked")}</h1>
          <p>{t("display.projection.revokedRecovery")}</p>
          <Button
            onClick={() => {
              setMessage(undefined);
              setMode("setup");
            }}
            variant="secondary"
          >
            {t("display.projection.reconnect")}
          </Button>
        </section>
      </AppShell>
    );
  }

  return (
    <AppShell role="display-setup">
      <RoleHeader
        role="display"
        summaryKey="display.setup.intro"
        titleKey="display.setup.title"
      />
      <section className={styles.setup}>
        <TaskCard state="active" title={t("display.setup.authorizeScreen")}>
          <p>{t("display.setup.requirements")}</p>
          <form
            autoComplete="off"
            className={styles.setupForm}
            onSubmit={(event) => void submit(event)}
          >
            <label htmlFor="display-session">
              {t("display.setup.session")}
            </label>
            <input
              autoComplete="off"
              id="display-session"
              name="sessionId"
              onChange={(event) => {
                cancelAutomaticRestore();
                setSessionId(event.target.value);
              }}
              required
              value={sessionId}
            />
            <label htmlFor="display-grant">{t("display.setup.grant")}</label>
            <input
              autoComplete="one-time-code"
              data-1p-ignore
              data-lpignore="true"
              id="display-grant"
              name="displayGrant"
              onChange={(event) => {
                cancelAutomaticRestore();
                setGrant(event.target.value);
              }}
              required
              type="password"
              value={grant}
            />
            <label htmlFor="display-course">{t("display.setup.course")}</label>
            <input
              autoComplete="off"
              id="display-course"
              name="courseReference"
              onChange={(event) => {
                cancelAutomaticRestore();
                setCourseReference(event.target.value);
              }}
              required
              value={courseReference}
            />
            <Button
              pending={mode === "connecting"}
              pendingLabel={t("display.setup.connecting")}
              prominent
              type="submit"
            >
              {t("display.setup.authorize")}
            </Button>
          </form>
          {message ? (
            <Notice announce tone={message.tone}>
              {t(message.key)}
            </Notice>
          ) : null}
        </TaskCard>
        <Diagnostics summary={t("display.setup.diagnostics")}>
          <VersionStatus />
        </Diagnostics>
      </section>
    </AppShell>
  );
}

function LiveProjection({
  accessCode,
  entryUrl,
  exitPulseOpenFallback,
  message,
  now,
  projection,
  survey,
}: {
  readonly accessCode: string;
  readonly entryUrl: string;
  readonly exitPulseOpenFallback: boolean;
  readonly message: DisplayMessage | undefined;
  readonly now: number;
  readonly projection: DisplaySessionProjection;
  readonly survey: DisplaySurveyResult | undefined;
}) {
  const { formatNumber, t } = useI18n();
  const exitPulseOpen = survey?.state === "open" || exitPulseOpenFallback;
  const phaseKey = displayPhaseKey(projection, survey, exitPulseOpenFallback);
  const idleClass =
    projection.class_session.state === "active" &&
    !survey &&
    !exitPulseOpen &&
    !entryUrl;
  const timerDeadline =
    survey?.teacher_control?.timer_deadline ?? survey?.closes_at;
  const remainingSeconds =
    survey?.state !== "open"
      ? null
      : survey.teacher_control?.timer_paused
        ? Math.ceil(survey.teacher_control.timer_remaining_ms / 1_000)
        : timerDeadline
          ? Math.max(0, Math.ceil((Date.parse(timerDeadline) - now) / 1_000))
          : null;
  const aggregate =
    survey && canShowAggregate(survey)
      ? leadingAggregate(survey, t("display.projection.unknownOption"))
      : undefined;
  const checkedIn = t("display.projection.checkedIn", {
    count: formatNumber(projection.attendance.total),
  });

  if (survey && survey.questions.length > 0) {
    return (
      <SurveyWallDisplay
        historical={survey.historical}
        resultsVisible={surveyResultsPublished(survey)}
        teacherControl={survey.teacher_control}
        title={survey.title}
        phaseLabel={t(phaseKey)}
        responseCount={survey.response_count}
        questions={survey.questions}
        wall={survey.wall}
        open={survey.state === "open"}
        closesAt={survey.closes_at}
        serverTime={survey.wall?.server_time ?? projection.server_time}
        activityKind="exit_pulse"
      />
    );
  }

  return (
    <section
      aria-label={t("display.projection.authorizedLabel")}
      className={styles.live}
      data-display-live="true"
    >
      <header className={styles.liveHeader} data-display-layer="phase">
        <h1>{idleClass ? projection.class_session.title : t(phaseKey)}</h1>
        {!idleClass ? (
          <p className={styles.classTitle}>{projection.class_session.title}</p>
        ) : null}
      </header>

      <div className={styles.primaryLayer} data-display-layer="primary">
        {remainingSeconds !== null ? (
          <div className={styles.timer}>
            <strong
              aria-label={t("display.projection.remaining", {
                time: formatTimer(remainingSeconds),
              })}
            >
              {formatTimer(remainingSeconds)}
            </strong>
            <span>{t("display.projection.openPhase")}</span>
          </div>
        ) : exitPulseOpen ? (
          <p className={styles.primaryMessage}>
            {t("display.projection.openPhase")}
          </p>
        ) : displayCheckInOpen(projection) && entryUrl ? (
          <QrEntry accessCode={accessCode} entryUrl={entryUrl} />
        ) : aggregate ? (
          <div className={styles.resultFact}>
            <strong>{formatNumber(aggregate.count)}</strong>
            <span>{aggregate.label}</span>
          </div>
        ) : projection.class_session.state === "check_in_open" ? (
          <div className={styles.countFact}>
            <strong>{formatNumber(projection.attendance.total)}</strong>
            <span>{checkedIn}</span>
          </div>
        ) : (
          <p className={styles.primaryMessage}>
            {primaryMessage(projection, survey, t)}
          </p>
        )}
      </div>

      {survey?.participation_mode === "anonymous" ? (
        <section aria-label={t("operator.survey.anonymous")}>
          <p>
            {t("operator.survey.responseMode", {
              count: formatNumber(survey.response_count),
              mode: t("operator.survey.anonymous"),
            })}
          </p>
          {(survey.state === "closed" || survey.historical) &&
          survey.anonymous_answers ? (
            <SurveyResultBreakdown
              historical={survey.historical}
              questions={survey.questions}
              anonymousAnswers={survey.anonymous_answers}
            />
          ) : null}
        </section>
      ) : null}
      <footer className={styles.supportLayer} data-display-layer="support">
        <p className={styles.attendance}>{checkedIn}</p>
        {aggregate ? (
          <p className={styles.summary}>
            {aggregateSummary(survey!, aggregate, formatNumber, t)}
          </p>
        ) : remainingSeconds !== null ? (
          <p className={styles.summary}>{t("display.projection.openPhase")}</p>
        ) : exitPulseOpen ? (
          <p className={styles.summary}>{t("display.projection.openPhase")}</p>
        ) : projection.class_session.state === "check_in_open" ? (
          <p className={styles.summary}>
            {entryUrl
              ? t("display.projection.entryHint")
              : t("display.projection.noEntryHint")}
          </p>
        ) : projection.class_session.state === "active" && !survey ? null : (
          <p className={styles.summary}>{publicationMessage(survey, t)}</p>
        )}
        {message ? (
          <p className={styles.liveStatus} role="status">
            <StatusBadge
              tone={message.tone === "warning" ? "warning" : "success"}
            >
              {t(message.key)}
            </StatusBadge>
          </p>
        ) : null}
      </footer>
    </section>
  );
}

function QrEntry({
  accessCode,
  entryUrl,
}: {
  readonly accessCode: string;
  readonly entryUrl: string;
}) {
  const { t } = useI18n();
  return (
    <div className={styles.qrFact}>
      <a aria-label={t("display.projection.openStudentEntry")} href={entryUrl}>
        <StudentEntryQr value={entryUrl} className={styles.qr} />
      </a>
      <div>
        <h2>{t("display.projection.studentEntry")}</h2>
        {accessCode ? (
          <p className={styles.accessCode}>
            <span>{t("display.projection.accessCode")}</span>
            <strong>{accessCode}</strong>
          </p>
        ) : null}
        <a className={styles.entryLink} href={entryUrl}>
          {entryUrl}
        </a>
      </div>
    </div>
  );
}

type Aggregate = {
  readonly count: number;
  readonly kind: "ranking" | "response" | "text";
  readonly label: string;
  readonly prompt: string;
};

function leadingAggregate(
  survey: DisplaySurveyResult,
  unknownOption: string,
): Aggregate | undefined {
  const question = survey.questions[0];
  if (!question) return undefined;
  if (question.rankings) {
    const leading = Object.entries(question.rankings)
      .map(([optionId, counts]) => ({
        count: counts[0] ?? 0,
        label: optionLabel(question.options, optionId, unknownOption),
      }))
      .sort((left, right) => right.count - left.count)[0];
    return leading
      ? { ...leading, kind: "ranking", prompt: question.prompt }
      : undefined;
  }
  if (question.type === "free_text") {
    return {
      count: question.responses.answered ?? survey.response_count,
      kind: "text",
      label: question.prompt,
      prompt: question.prompt,
    };
  }
  const leading = Object.entries(question.responses)
    .map(([optionId, count]) => ({
      count,
      label: optionLabel(question.options, optionId, unknownOption),
    }))
    .sort((left, right) => right.count - left.count)[0];
  return leading
    ? { ...leading, kind: "response", prompt: question.prompt }
    : undefined;
}

function aggregateSummary(
  survey: DisplaySurveyResult,
  aggregate: Aggregate,
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string,
  t: (key: MessageKey, variables?: Record<string, string | number>) => string,
): string {
  if (aggregate.kind === "text") {
    return t("display.projection.textSummary", {
      count: formatNumber(aggregate.count),
      prompt: aggregate.prompt,
    });
  }
  const percent = formatNumber(
    survey.response_count === 0 ? 0 : aggregate.count / survey.response_count,
    { maximumFractionDigits: 0, style: "percent" },
  );
  return t(
    aggregate.kind === "ranking"
      ? "display.projection.rankingSummary"
      : "display.projection.responseSummary",
    {
      count: formatNumber(aggregate.count),
      option: aggregate.label,
      percent,
      prompt: aggregate.prompt,
    },
  );
}

function displayPhaseKey(
  projection: DisplaySessionProjection,
  survey: DisplaySurveyResult | undefined,
  exitPulseOpenFallback: boolean,
): MessageKey {
  if (projection.class_session.state === "completed") {
    return "display.projection.completed";
  }
  if (survey?.state === "open" || exitPulseOpenFallback)
    return "display.projection.openPhase";
  if (survey?.state === "locked" || survey?.state === "closed") {
    return "display.projection.lockedPhase";
  }
  if (projection.class_session.state === "check_in_open") {
    return displayCheckInOpen(projection)
      ? "display.projection.checkinPhase"
      : "operator.session.checkInClosed";
  }
  if (projection.class_session.state === "active")
    return "display.projection.classInProgress";
  return "display.projection.waitingPhase";
}

function primaryMessage(
  projection: DisplaySessionProjection,
  survey: DisplaySurveyResult | undefined,
  t: (key: MessageKey) => string,
): string {
  if (projection.class_session.state === "completed") {
    return t("display.projection.completed");
  }
  if (survey?.state === "locked" && survey.projection_status !== "ready") {
    return t("display.projection.reviewPending");
  }
  if (survey?.result_visibility === "operator") {
    return t("display.projection.private");
  }
  if (
    survey?.result_visibility === "reviewed_display" &&
    survey.review_decision === null
  ) {
    return t("display.projection.reviewPending");
  }
  if (
    survey?.result_visibility === "reviewed_display" &&
    survey.review_decision === "keep_private"
  ) {
    return t("display.projection.private");
  }
  if (projection.class_session.state === "active" && !survey)
    return t("display.projection.classInProgress");
  return t("display.projection.waitingMessage");
}

function publicationMessage(
  survey: DisplaySurveyResult | undefined,
  t: (key: MessageKey) => string,
): string {
  if (!survey) return t("display.projection.waitingMessage");
  if (canShowAggregate(survey)) return t("display.projection.published");
  if (
    survey.result_visibility === "operator" ||
    survey.review_decision === "keep_private"
  ) {
    return t("display.projection.private");
  }
  if (
    survey.result_visibility === "reviewed_display" &&
    survey.review_decision === null
  ) {
    return t("display.projection.reviewPending");
  }
  return t("display.projection.aggregateHidden");
}

function canShowAggregate(survey: DisplaySurveyResult): boolean {
  return survey.projection_status === "ready" && surveyResultsPublished(survey);
}

function optionLabel(
  options: readonly { readonly label: string; readonly option_id: string }[],
  optionId: string,
  unknownOption: string,
): string {
  return (
    options.find((option) => option.option_id === optionId)?.label ??
    unknownOption
  );
}

function formatTimer(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function isDisplayGrantDenied(error: unknown): boolean {
  return (
    error instanceof ApiClientError &&
    ["display_grant_expired", "forbidden"].includes(error.code ?? "")
  );
}

function isInvalidGrant(error: unknown): boolean {
  return (
    isDisplayGrantDenied(error) ||
    (error instanceof ApiClientError && error.code === "resource_not_found")
  );
}

function isSpeedNetworkingAbsent(error: unknown): boolean {
  return (
    error instanceof ApiClientError &&
    error.status === 404 &&
    error.code === "resource_not_found"
  );
}

async function readAuthorizedNetworkingProjection(
  credentials: Credentials,
  signal: AbortSignal,
): Promise<{
  readonly networking: NetworkingProjection;
  readonly reauthorization?: DisplaySessionProjection;
}> {
  try {
    const value = await loadSpeedNetworkingProjection(
      credentials.sessionId,
      credentials.grant,
      displayBearerOptions(signal),
    );
    return { networking: { kind: "ready", value } };
  } catch (error) {
    if (!isSpeedNetworkingAbsent(error)) throw error;
    // Networking absence and grant denial intentionally share a
    // non-enumerating 404. Absence is safe only after a fresh outer read with
    // the same bearer; its projection also supersedes the earlier read during
    // initial authorization.
    const reauthorization = await getDisplaySessionProjection(
      credentials.sessionId,
      credentials.grant,
      displayBearerOptions(signal),
    );
    return { networking: { kind: "absent" }, reauthorization };
  }
}

function displayBearerOptions(signal: AbortSignal): ApiClientOptions {
  const transport = globalThis.fetch;
  return {
    ...clientOptions,
    signal,
    fetch: (input, init) => transport(input, { ...init, credentials: "omit" }),
  };
}

function displayErrorKey(error: unknown): MessageKey {
  if (isInvalidGrant(error)) return "errors.displayGrantExpired";
  if (
    error instanceof ApiClientError &&
    error.code === "dependency_unavailable"
  ) {
    return "errors.dependencyUnavailable";
  }
  return "errors.unknownTransport";
}

function displayCheckInOpen(projection: DisplaySessionProjection): boolean {
  return checkInIsOpen(projection.class_session);
}
