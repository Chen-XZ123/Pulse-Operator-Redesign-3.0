import type { SessionWriteLease } from "../_components/auth/write-lease";
import * as api from "@classroom-tool/api-client";
import {
  readSessionCsrfToken,
  StoredCommandConflictError,
} from "../_components/auth/session-client";
import { clientOptions } from "./operator-client";

export type ActivityItem = NonNullable<
  api.TeachingConsoleSnapshot["activities"]
>[number];
export type ActivityKind = ActivityItem["activity_kind"];
export type WorkbenchOperation =
  | "wall"
  | "finish-other"
  | "materialize"
  | "create"
  | "configure"
  | "prepare-configure"
  | "open"
  | "present"
  | "teacher"
  | "lock"
  | "close"
  | "review"
  | "publish"
  | "network-start"
  | "network-pause"
  | "network-resume"
  | "network-end"
  | "network-restart";
/** A persisted, exact phase. Each confirmed response advances it before the next write. */
export type WorkbenchCommand = {
  /** Non-secret session identity; old sessions must reconcile before replay. */
  leaseId?: string | undefined;
  key: string;
  operation: WorkbenchOperation;
  kind: ActivityKind;
  target: string;
  version: number;
  mode: "identified" | "pseudonymous" | "anonymous";
  visibility: "operator" | "display" | "reviewed_display";
  duration: number;
  action?:
    | api.TeacherControlSurveyRequest["action"]
    | api.TeacherControlNetworkingRequest["action"];
  seconds?: number | undefined;
  presentation?: "activity" | "results" | "slides";
  decision?: "keep_private" | "publish_aggregate";
  follow?: "start" | "show" | undefined;
  revision?: number | undefined;
  continuation?: WorkbenchCommand;
  wallControl?: api.SurveyWallControlRequest;
  preparedItem?: Pick<api.PreparationItem, "title" | "teacher_instructions">;
};
export async function advanceWorkbenchCommand(
  writeLease: SessionWriteLease | undefined,
  courseId: string,
  session: api.ClassSessionView,
  command: WorkbenchCommand,
  explicitSessionRecovery = false,
): Promise<WorkbenchCommand | null> {
  const c = command,
    csrf = readSessionCsrfToken(writeLease),
    opts = clientOptions;
  if (c.leaseId !== writeLease?.id) {
    if (!explicitSessionRecovery)
      throw new StoredCommandConflictError("activity-workbench");
    await api.readTeachingConsole(courseId, session.class_session_id, opts);
    readSessionCsrfToken(writeLease);
  }
  const transition = { expected_version: c.version };
  const network = { ...transition, class_session_id: session.class_session_id };
  const next = (patch: Partial<WorkbenchCommand>): WorkbenchCommand => ({
    ...c,
    ...patch,
    leaseId: writeLease?.id,
    key: crypto.randomUUID(),
  });
  const show = async () => {
    const snapshot = await api.readTeachingConsole(
      courseId,
      session.class_session_id,
      opts,
    );
    return next({
      operation: "present",
      revision: snapshot.public.revision,
      presentation: c.presentation ?? "activity",
      follow: undefined,
    });
  };
  if (c.operation === "wall") {
    if (
      (c.kind !== "live_poll" && c.kind !== "exit_pulse") ||
      !c.wallControl ||
      c.wallControl.activity_kind !== c.kind ||
      !["focus", "show_all"].includes(c.wallControl.action)
    )
      throw new Error("Invalid original result target");
    if (
      c.continuation &&
      (c.continuation.target !== c.target ||
        c.continuation.kind !== c.kind ||
        c.continuation.presentation !== "results" ||
        !["teacher", "present"].includes(c.continuation.operation))
    )
      throw new Error("Changed result presentation target");
    await api.controlSurveyWall(
      courseId,
      c.target,
      c.wallControl,
      csrf,
      c.key,
      opts,
    );
    if (!c.continuation) return null;
    const snapshot = await api.readTeachingConsole(
      courseId,
      session.class_session_id,
      opts,
    );
    return { ...c.continuation, revision: snapshot.public.revision };
  }
  if (c.operation === "finish-other") {
    if (!c.continuation) throw new Error("Missing next activity");
    if (c.kind === "networking")
      await api.endProfileGraphNetworking(
        courseId,
        c.target,
        { ...network, confirmed: true },
        csrf,
        c.key,
        opts,
      );
    else {
      const close =
        c.kind === "exit_pulse"
          ? api.closeExitPulse
          : c.kind === "live_poll"
            ? api.closeLivePoll
            : api.closeLearningSignal;
      await close(courseId, c.target, transition, csrf, c.key, opts);
    }
    return c.continuation;
  }
  if (c.kind === "learning_signal")
    throw new api.ApiClientError("retiredLearningSignal", 410, "invalid_state");
  if (c.operation === "prepare-configure") {
    if (c.kind !== "exit_pulse" && c.kind !== "live_poll")
      throw new api.ApiClientError(
        "configurePreparation",
        409,
        "invalid_state",
      );
    if (!c.preparedItem)
      throw new Error("Missing original preparation content");
    await api.changeClassroomPreparation(
      courseId,
      session.class_session_id,
      {
        action: "update_item",
        expected_revision: c.version,
        preparation_item_id: c.target,
        title: c.preparedItem.title,
        teacher_instructions: c.preparedItem.teacher_instructions,
        configuration: {
          participation_mode: c.mode,
          duration_seconds: c.duration,
          result_visibility:
            c.kind === "live_poll" && c.visibility === "reviewed_display"
              ? "display"
              : c.visibility,
        },
      },
      csrf,
      c.key,
      opts,
    );
    return null;
  }
  if (c.operation === "materialize" || c.operation === "create") {
    let id = c.target;
    if (c.operation === "materialize") {
      const value = await api.materializeClassroomPreparation(
        courseId,
        session.class_session_id,
        { preparation_item_id: c.target },
        csrf,
        c.key,
        opts,
      );
      id = value.activity_id;
    } else if (c.kind === "networking") {
      const value = await api.createProfileGraphNetworking(
        courseId,
        session.class_session_id,
        { expected_class_session_version: c.version },
        csrf,
        c.key,
        opts,
      );
      id = value.profile_graph_activity_id;
    } else throw new Error("Choose a saved template first");
    const snapshot = await api.readTeachingConsole(
      courseId,
      session.class_session_id,
      opts,
    );
    const item = snapshot.activities?.find((i) => i.activity_id === id);
    if (!item) throw new Error("Activity snapshot is pending");
    return next({
      operation: c.kind === "networking" ? "open" : "configure",
      target: id,
      version: item.version,
    });
  }
  if (c.operation === "configure") {
    const body = {
      expected_version: c.version,
      participation_mode: c.mode,
      result_visibility: c.visibility,
    };
    const result =
      c.kind === "exit_pulse"
        ? await api.configureExitPulseLobby(
            courseId,
            c.target,
            body,
            csrf,
            c.key,
            opts,
          )
        : await api.configureLivePollLobby(
            courseId,
            c.target,
            {
              ...body,
              result_visibility:
                c.visibility === "operator" ? "operator" : "display",
            },
            csrf,
            c.key,
            opts,
          );
    return c.follow === "start"
      ? next({ operation: "open", version: result.version })
      : null;
  }
  if (c.operation === "open") {
    const body = { ...transition, duration_seconds: c.duration };
    if (c.kind === "networking")
      await api.openProfileGraphNetworking(
        courseId,
        c.target,
        network,
        csrf,
        c.key,
        opts,
      );
    else if (c.kind === "exit_pulse")
      await api.openExitPulse(courseId, c.target, body, csrf, c.key, opts);
    else if (c.kind === "live_poll")
      await api.openLivePoll(courseId, c.target, body, csrf, c.key, opts);

    return show();
  }
  if (c.operation === "present") {
    if (c.revision === undefined)
      throw new Error("Missing presentation revision");
    await api.controlTeachingConsole(
      courseId,
      session.class_session_id,
      {
        expected_revision: c.revision,
        mode: c.presentation ?? "activity",
        position: null,
        activity_kind: c.presentation === "slides" ? null : c.kind,
        activity_id: c.presentation === "slides" ? null : c.target,
      },
      csrf,
      c.key,
      opts,
    );
  } else if (c.operation === "teacher") {
    if (!c.action) throw new Error("Missing action");
    if (
      c.continuation &&
      (c.action !== "reveal" ||
        c.continuation.operation !== "wall" ||
        c.continuation.target !== c.target ||
        c.continuation.kind !== c.kind ||
        (c.kind !== "exit_pulse" && c.kind !== "live_poll") ||
        !c.continuation.wallControl ||
        c.continuation.wallControl.activity_kind !== c.kind ||
        !["focus", "show_all"].includes(c.continuation.wallControl.action) ||
        (c.continuation.continuation &&
          (c.continuation.continuation.operation !== "present" ||
            c.continuation.continuation.presentation !== "results" ||
            c.continuation.continuation.target !== c.target ||
            c.continuation.continuation.kind !== c.kind)))
    )
      throw new Error("Changed original result target");
    const seconds = c.seconds === undefined ? {} : { seconds: c.seconds };
    if (c.kind === "networking")
      await api.teacherControlProfileGraphNetworking(
        courseId,
        c.target,
        {
          ...network,
          ...seconds,
          action: c.action as api.TeacherControlNetworkingRequest["action"],
        },
        csrf,
        c.key,
        opts,
      );
    else
      await api.teacherControlSurveyActivity(
        courseId,
        c.target,
        {
          ...transition,
          ...seconds,
          activity_kind: c.kind,
          action: c.action as api.TeacherControlSurveyRequest["action"],
        },
        csrf,
        c.key,
        opts,
      );
    if (c.continuation) {
      const result = await (
        c.kind === "exit_pulse"
          ? api.getExitPulseResults
          : api.getLivePollResults
      )(courseId, c.target, opts);
      if (!result.wall) throw new Error("Result presentation is not ready");
      return {
        ...c.continuation,
        wallControl: {
          ...c.continuation.wallControl!,
          expected_revision: result.wall.revision,
        },
      };
    }
    if (c.follow === "show") return show();
  } else if (c.operation === "lock") {
    const lock =
      c.kind === "exit_pulse" ? api.lockDueExitPulse : api.lockDueLivePoll;
    await lock(courseId, c.target, transition, csrf, c.key, opts);
  } else if (c.operation === "close") {
    const close =
      c.kind === "exit_pulse"
        ? api.closeExitPulse
        : c.kind === "live_poll"
          ? api.closeLivePoll
          : api.closeLearningSignal;
    await close(courseId, c.target, transition, csrf, c.key, opts);
  } else if (c.operation === "review") {
    await api.reviewExitPulse(
      courseId,
      c.target,
      { ...transition, decision: c.decision ?? "keep_private" },
      csrf,
      c.key,
      opts,
    );
  } else if (c.operation === "publish") {
    await api.publishExitPulseResults(
      courseId,
      c.target,
      transition,
      csrf,
      c.key,
      opts,
    );
  } else if (c.operation === "network-start")
    await api.startProfileGraphNetworking(
      courseId,
      c.target,
      network,
      csrf,
      c.key,
      opts,
    );
  else if (c.operation === "network-pause")
    await api.pauseProfileGraphNetworking(
      courseId,
      c.target,
      network,
      csrf,
      c.key,
      opts,
    );
  else if (c.operation === "network-resume")
    await api.resumeProfileGraphNetworking(
      courseId,
      c.target,
      network,
      csrf,
      c.key,
      opts,
    );
  else if (c.operation === "network-end")
    await api.endProfileGraphNetworking(
      courseId,
      c.target,
      { ...network, confirmed: true },
      csrf,
      c.key,
      opts,
    );
  else if (c.operation === "network-restart")
    await api.restartProfileGraphNetworking(
      courseId,
      c.target,
      { ...network, confirmed: true },
      csrf,
      c.key,
      opts,
    );
  return null;
}
