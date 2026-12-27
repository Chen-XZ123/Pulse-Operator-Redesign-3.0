"use client";
import { sessionWriteFetch } from "../_components/auth/write-lease";

import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import {
  ApiClientError,
  decideProfileGraphInvitation,
  getStudentProfileGraphNetworking,
  inviteProfileGraphParticipant,
  pokeProfileGraphParticipant,
  saveProfileGraphProfile,
  type ProfileGraphInvitation,
  type ProfileGraphProfile,
  type ProfileGraphProfileRequest,
  type ProfileGraphStudentSnapshot,
} from "@classroom-tool/api-client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  ProfileGraph,
  ProfileGraphDeadline,
  type ProfileGraphNodeView,
} from "../_components/profile-graph";
import { readSessionCsrfToken } from "../_components/auth/session-client";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { useI18n } from "../_components/i18n";
import { Button, Notice, StatusBadge, TaskCard } from "../_components/ui";
import { useProfileGraphRecovery } from "../../lib/realtime/use-profile-graph-recovery";
import {
  nextProfileGraphInvitationAttempt,
  profileGraphCommandReached,
  type ProfileGraphPendingCommand,
} from "./profile-graph-command-recovery";
import styles from "./student.module.css";

const injectedBaseUrl =
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim();
const clientOptions = {
  ...(injectedBaseUrl ? { baseUrl: injectedBaseUrl } : {}),
  fetch: sessionWriteFetch,
};
const storagePrefix = "classroom-tool.profile-graph.student.v1:";

type Gender = "not_disclosed" | "male" | "female";
type Province =
  | "guangdong"
  | "guangxi"
  | "henan"
  | "hunan"
  | "hubei"
  | "hong_kong_macao";
type ProfileDraft = {
  readonly gender: Gender;
  readonly province: Province | "";
  readonly locality: string;
  readonly interest: string;
  readonly goal: string;
  readonly disclosure: boolean;
};
type ObservationDraft = {
  readonly realName: string;
  readonly province: Province | "";
  readonly gender: Gender | "";
  readonly locality: string;
  readonly interest: string;
  readonly goal: string;
};
const provinces: readonly Province[] = [
  "guangdong",
  "guangxi",
  "henan",
  "hunan",
  "hubei",
  "hong_kong_macao",
];
const genders: readonly Gender[] = ["not_disclosed", "male", "female"];
const emptyProfile: ProfileDraft = {
  gender: "not_disclosed",
  province: "",
  locality: "",
  interest: "",
  goal: "",
  disclosure: false,
};
const emptyObservation: ObservationDraft = {
  realName: "",
  province: "",
  gender: "",
  locality: "",
  interest: "",
  goal: "",
};

export function ProfileGraphNetworkingPanel({
  accountId,
  classSessionId,
  courseReference,
  onPresentationStateChange,
  onActivityChange,
  hideEnded = false,
  realName,
}: {
  readonly accountId: string;
  readonly classSessionId: string;
  readonly courseReference: string;
  readonly hideEnded?: boolean;
  readonly onActivityChange?: (id: string) => void;
  readonly onPresentationStateChange?: (
    state: "absent" | "loading" | "present" | "ended" | "unauthorized",
  ) => void;
  readonly realName: string;
}) {
  const writeLease = useSessionWriteLease();

  const { locale, t } = useI18n();
  const scope = `${accountId}\u0000${courseReference}\u0000${classSessionId}`;
  const storageKey = `${storagePrefix}${scope}`;
  const readSnapshot = useCallback(
    (signal: AbortSignal) =>
      getStudentProfileGraphNetworking(classSessionId, {
        ...clientOptions,
        signal,
      }),
    [classSessionId],
  );
  const recovery = useProfileGraphRecovery({
    accountId,
    classSessionId,
    courseReference,
    readSnapshot,
  });
  const snapshot =
    recovery.state.kind === "ready" ? recovery.state.snapshot : undefined;
  const activeActivityId = useRef<string | undefined>(undefined);
  if (snapshot)
    activeActivityId.current = snapshot.activity.profile_graph_activity_id;
  const activityId = activeActivityId.current;
  const presentationState =
    recovery.state.kind === "absent"
      ? "absent"
      : recovery.state.kind === "unauthorized"
        ? "unauthorized"
        : recovery.state.kind === "ready"
          ? recovery.state.snapshot.activity.state === "ended"
            ? "ended"
            : "present"
          : "loading";
  const [profileDraft, setProfileDraft] = useState<ProfileDraft>(emptyProfile);
  const restoredProfile = useRef<string | undefined>(undefined);
  const [selectedNodeId, setSelectedNodeId] = useState<string>();
  const [observationTarget, setObservationTarget] = useState<string>();
  const [reviewInvitationId, setReviewInvitationId] = useState<string>();
  const [observation, setObservation] =
    useState<ObservationDraft>(emptyObservation);
  const [pending, setPending] = useState<ProfileGraphPendingCommand>();
  const [failure, setFailure] = useState<
    "blocked" | "generic" | "name" | "province" | "unknown"
  >();
  const [feedback, setFeedback] = useState<"connection" | "saved">();
  const [now, setNow] = useState(() => Date.now());
  const activeScope = useRef(scope);
  activeScope.current = scope;

  useEffect(() => {
    onActivityChange?.(activityId ?? "");
  }, [activityId, onActivityChange]);

  useEffect(
    () => onPresentationStateChange?.(presentationState),
    [onPresentationStateChange, presentationState],
  );

  useEffect(() => {
    clearOtherCommands(storageKey);
    setPending(undefined);
    setFailure(undefined);
    setFeedback(undefined);
    setProfileDraft(emptyProfile);
    restoredProfile.current = undefined;
    setSelectedNodeId(undefined);
    setObservationTarget(undefined);
    setReviewInvitationId(undefined);
    setObservation(emptyObservation);
  }, [activityId, storageKey]);

  useEffect(
    () =>
      subscribeSessionBoundary(() => {
        clearAllCommands();
        setPending(undefined);
        setFailure(undefined);
        recovery.deny();
      }),
    [recovery.deny],
  );

  useEffect(() => {
    if (recovery.state.kind !== "ready") return;
    const restored = readStoredCommand(storageKey, scope);
    if (
      restored &&
      restored.activityId !==
        recovery.state.snapshot.activity.profile_graph_activity_id
    ) {
      window.sessionStorage.removeItem(storageKey);
      return;
    }
    if (restored) {
      setPending(restored);
      setFailure("unknown");
    }
  }, [activityId, recovery.state.kind, scope, storageKey]);

  useEffect(() => {
    if (!snapshot?.profile) return;
    const key = `${snapshot.profile.node_id}:${snapshot.profile.revision}`;
    if (restoredProfile.current === key) return;
    restoredProfile.current = key;
    setProfileDraft(profileToDraft(snapshot.profile));
  }, [snapshot?.profile]);

  useEffect(() => {
    if (!pending || !snapshot || !profileGraphCommandReached(pending, snapshot))
      return;
    window.sessionStorage.removeItem(storageKey);
    setPending(undefined);
    setFailure(undefined);
    if (pending.operation === "profile") setFeedback("saved");
    if (pending.operation === "decision" && pending.body.decision === "accept")
      setFeedback("connection");
    if (pending.operation === "invite" || pending.operation === "decision") {
      setObservationTarget(undefined);
      setReviewInvitationId(undefined);
      setObservation(emptyObservation);
    }
  }, [pending, snapshot, storageKey]);

  useEffect(() => {
    if (!snapshot?.received_pokes.length) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [snapshot?.received_pokes]);

  const execute = useCallback(
    async (command: ProfileGraphPendingCommand) => {
      if (activeActivityId.current !== command.activityId) return;
      setPending(command);
      setFailure(undefined);
      setFeedback(undefined);
      writeStoredCommand(storageKey, command);
      try {
        const csrf = readSessionCsrfToken(writeLease);
        if (command.operation === "profile")
          await saveProfileGraphProfile(
            command.activityId,
            command.body,
            csrf,
            command.idempotencyKey,
            clientOptions,
          );
        else if (command.operation === "poke")
          await pokeProfileGraphParticipant(
            command.activityId,
            command.body,
            csrf,
            command.idempotencyKey,
            clientOptions,
          );
        else if (command.operation === "invite")
          await inviteProfileGraphParticipant(
            command.activityId,
            command.body,
            csrf,
            command.idempotencyKey,
            clientOptions,
          );
        else
          await decideProfileGraphInvitation(
            command.activityId,
            command.invitationId,
            command.body,
            csrf,
            command.idempotencyKey,
            clientOptions,
          );
        if (
          activeScope.current !== scope ||
          activeActivityId.current !== command.activityId
        )
          return;
        window.sessionStorage.removeItem(storageKey);
        setPending(undefined);
        setFailure(undefined);
        if (command.operation === "profile") setFeedback("saved");
        if (
          command.operation === "decision" &&
          command.body.decision === "accept"
        )
          setFeedback("connection");
        if (
          command.operation === "invite" ||
          command.operation === "decision"
        ) {
          setObservationTarget(undefined);
          setReviewInvitationId(undefined);
          setObservation(emptyObservation);
        }
        recovery.requestSnapshot();
      } catch (error) {
        if (
          activeScope.current !== scope ||
          activeActivityId.current !== command.activityId
        )
          return;
        if (error instanceof ApiClientError && error.status < 500) {
          window.sessionStorage.removeItem(storageKey);
          setPending(undefined);
          setFailure(
            error.code === "profile_name_mismatch"
              ? "name"
              : error.code === "profile_province_mismatch"
                ? "province"
                : error.code === "invitation_pair_blocked"
                  ? "blocked"
                  : "generic",
          );
          if (error.status === 403) {
            clearAllCommands();
            recovery.deny();
          }
        } else setFailure("unknown");
        recovery.requestSnapshot();
      }
    },
    [recovery, scope, storageKey],
  );

  // The recovery remains mounted so a teacher-created activity appears
  // automatically, but no Speed Networking UI is shown before it exists.
  if (recovery.state.kind === "absent" || recovery.state.kind === "loading")
    return null;
  if (recovery.state.kind === "unauthorized")
    return (
      <TaskCard title={t("student.networking.profileGraph.section")}>
        <Notice tone="warning">
          {t("student.networking.profileGraph.denied")}
        </Notice>
      </TaskCard>
    );
  if (!snapshot)
    return (
      <TaskCard
        state="error"
        title={t("student.networking.profileGraph.section")}
      >
        <Notice tone="warning">
          {t("student.networking.profileGraph.recovery")}
        </Notice>
      </TaskCard>
    );

  // Keep recovery mounted for the next activity while the Survey owns its receipt.
  if (hideEnded && snapshot.activity.state === "ended") return null;

  const activity = snapshot.activity;
  const profilePhase =
    activity.state === "profile_open" || activity.state === "profile_paused";
  const activePhase =
    activity.state === "active" ||
    activity.state === "active_paused" ||
    activity.state === "ended";
  const needsProfile =
    profilePhase || (snapshot.profile === null && activity.state === "active");
  const selected = snapshot.profiles.find(
    ({ node_id }) => node_id === selectedNodeId,
  );
  const livePokes = snapshot.received_pokes.filter(
    ({ expires_at }) => Date.parse(expires_at) > now,
  );
  const currentPoke = livePokes.at(-1);
  const reviewInvitation = snapshot.incoming_invitations.find(
    ({ invitation_id }) => invitation_id === reviewInvitationId,
  );
  const target = snapshot.profiles.find(
    ({ node_id }) => node_id === observationTarget,
  );
  const graphNodes = adaptNodes(snapshot.profiles);
  const graphEdges = snapshot.connections.map(
    ({ lower_node_id, upper_node_id }) => ({
      sourceNodeId: lower_node_id,
      targetNodeId: upper_node_id,
    }),
  );

  return (
    <TaskCard
      state={pending ? "pending" : "default"}
      title={
        needsProfile
          ? t("student.networking.profileGraph.profileHeading")
          : t("student.networking.profileGraph.section")
      }
    >
      {failure ? (
        <Notice tone={failure === "unknown" ? "warning" : "error"}>
          {t(
            failure === "unknown"
              ? "student.networking.profileGraph.unknown"
              : failure === "name"
                ? "student.networking.profileGraph.nameMismatch"
                : failure === "province"
                  ? "student.networking.profileGraph.provinceMismatch"
                  : failure === "blocked"
                    ? "student.networking.profileGraph.invitationBlocked"
                    : "student.networking.profileGraph.error",
          )}
          {failure === "unknown" && pending ? (
            <Button onClick={() => void execute(pending)} variant="secondary">
              {t("student.networking.profileGraph.retrySame")}
            </Button>
          ) : null}
        </Notice>
      ) : null}
      {feedback ? (
        <Notice announce tone="success">
          {t(
            feedback === "saved"
              ? "student.networking.profileGraph.joined"
              : "student.networking.profileGraph.connectionAdded",
          )}
        </Notice>
      ) : null}
      {currentPoke ? (
        <p
          className={styles.pokeToast}
          data-profile-graph-poke-notice
          key={`${currentPoke.sender_node_id}:${currentPoke.expires_at}`}
          role="status"
        >
          {t("student.networking.profileGraph.pokedYou", {
            name: currentPoke.sender_name,
          })}
        </p>
      ) : null}
      {activity.state === "draft" ? (
        <Notice>{t("student.networking.profileGraph.notStarted")}</Notice>
      ) : null}
      {activity.state !== "draft" && activity.state !== "ended" ? (
        <ProfileGraphDeadline
          closesAt={activity.profile_closes_at}
          teacherControl={activity.teacher_control}
          confirmingLabel={t("student.networking.profileGraph.confirmingTime")}
          label={t("student.networking.profileGraph.remaining")}
          onElapsed={recovery.requestSnapshot}
          pausedRemainingMs={activity.profile_remaining_ms}
          serverTime={activity.server_time}
        />
      ) : null}
      {profilePhase ? (
        <>
          <p>
            {t("student.networking.profileGraph.progress", {
              joined: snapshot.aggregate.profile_count,
            })}
          </p>
        </>
      ) : null}
      {needsProfile ? (
        <>
          {activity.state === "active" ? (
            <Notice>{t("student.networking.profileGraph.lateProfile")}</Notice>
          ) : null}
          {snapshot.profile && activity.state === "profile_open" ? (
            <Notice tone="success">
              {t("student.networking.profileGraph.waiting")}
            </Notice>
          ) : null}
          <ProfileForm
            activityPaused={activity.state === "profile_paused"}
            classSessionId={classSessionId}
            draft={profileDraft}
            onChange={setProfileDraft}
            onSubmit={(body) =>
              void execute({
                recordVersion: 1,
                scope,
                operation: "profile",
                activityId: activity.profile_graph_activity_id,
                idempotencyKey: crypto.randomUUID(),
                body,
              })
            }
            pending={pending?.operation === "profile"}
            realName={realName}
            snapshot={snapshot}
          />
        </>
      ) : profilePhase ? (
        <Notice
          tone={activity.state === "profile_paused" ? "warning" : "success"}
        >
          {t(
            activity.state === "profile_paused"
              ? "student.networking.profileGraph.paused"
              : "student.networking.profileGraph.waiting",
          )}
        </Notice>
      ) : null}
      {activePhase && snapshot.profile ? (
        <div className={styles.profileGraphWorkspace}>
          {activity.state === "active_paused" ? (
            <Notice tone="warning">
              {t("student.networking.profileGraph.paused")}
            </Notice>
          ) : null}
          {activity.state === "ended" ? (
            <Notice>{t("student.networking.profileGraph.ended")}</Notice>
          ) : null}
          <ProfileGraph
            edges={graphEdges}
            locale={locale}
            mode="student"
            nodes={graphNodes}
            onSelectedNodeChange={setSelectedNodeId}
            pokingNodeIds={
              currentPoke === undefined ? [] : [currentPoke.sender_node_id]
            }
            selectedNodeId={selectedNodeId ?? null}
          />
          {selected ? (
            <ProfileCard
              active={activity.state === "active"}
              connected={areConnected(
                snapshot.connections,
                snapshot.profile.node_id,
                selected.node_id,
              )}
              inviteBlocked={snapshot.outgoing_invitation !== null}
              pairBlocked={
                snapshot.invitation_history.filter(
                  (invitation) =>
                    invitation.counterpart_node_id === selected.node_id &&
                    invitation.status === "rejected",
                ).length >= 2
              }
              onInvite={() => {
                setObservationTarget(selected.node_id);
                setReviewInvitationId(undefined);
                setObservation(observationFromProfile(selected));
              }}
              onPoke={() =>
                void execute({
                  recordVersion: 1,
                  scope,
                  operation: "poke",
                  activityId: activity.profile_graph_activity_id,
                  idempotencyKey: crypto.randomUUID(),
                  body: {
                    class_session_id: classSessionId,
                    expected_activity_version: activity.version,
                    target_node_id: selected.node_id,
                  },
                })
              }
              poked={snapshot.sent_poke_node_ids.includes(selected.node_id)}
              profile={selected}
              self={selected.node_id === snapshot.profile.node_id}
            />
          ) : null}
          {target ? (
            <ObservationForm
              disabled={activity.state === "active_paused"}
              draft={observation}
              heading={t("student.networking.profileGraph.inviteHeading", {
                name: target.real_name,
              })}
              onCancel={() => {
                setObservationTarget(undefined);
                setObservation(emptyObservation);
              }}
              onChange={setObservation}
              onSubmit={() =>
                void execute({
                  recordVersion: 1,
                  scope,
                  operation: "invite",
                  activityId: activity.profile_graph_activity_id,
                  idempotencyKey: crypto.randomUUID(),
                  expectedAttempt: nextProfileGraphInvitationAttempt(
                    snapshot,
                    target.node_id,
                  ),
                  body: {
                    class_session_id: classSessionId,
                    expected_activity_version: activity.version,
                    target_node_id: target.node_id,
                    observation: observationBody(observation),
                  },
                })
              }
              pending={pending?.operation === "invite"}
              submitLabel={t("student.networking.profileGraph.sendInvite")}
            />
          ) : null}
          <IncomingInvitations
            disabled={activity.state === "active_paused"}
            invitations={snapshot.incoming_invitations}
            onReview={(invitation) => {
              setReviewInvitationId(invitation.invitation_id);
              setObservationTarget(undefined);
              setObservation({
                ...emptyObservation,
                realName: invitation.counterpart_name,
              });
            }}
          />
          {reviewInvitation ? (
            <ObservationForm
              disabled={activity.state === "active_paused"}
              draft={observation}
              heading={t("student.networking.profileGraph.reviewHeading", {
                name: reviewInvitation.counterpart_name,
              })}
              onCancel={() => {
                setReviewInvitationId(undefined);
                setObservation(emptyObservation);
              }}
              onChange={setObservation}
              onReject={() =>
                void execute({
                  recordVersion: 1,
                  scope,
                  operation: "decision",
                  activityId: activity.profile_graph_activity_id,
                  invitationId: reviewInvitation.invitation_id,
                  idempotencyKey: crypto.randomUUID(),
                  body: {
                    class_session_id: classSessionId,
                    expected_activity_version: activity.version,
                    expected_invitation_version: reviewInvitation.version,
                    decision: "reject",
                    observation: null,
                  },
                })
              }
              onSubmit={() =>
                void execute({
                  recordVersion: 1,
                  scope,
                  operation: "decision",
                  activityId: activity.profile_graph_activity_id,
                  invitationId: reviewInvitation.invitation_id,
                  idempotencyKey: crypto.randomUUID(),
                  body: {
                    class_session_id: classSessionId,
                    expected_activity_version: activity.version,
                    expected_invitation_version: reviewInvitation.version,
                    decision: "accept",
                    observation: observationBody(observation),
                  },
                })
              }
              pending={pending?.operation === "decision"}
              submitLabel={t("student.networking.profileGraph.accept")}
            />
          ) : null}
          <AlreadyMet
            connections={snapshot.connections}
            ownNodeId={snapshot.profile.node_id}
            profiles={snapshot.profiles}
          />
        </div>
      ) : null}
    </TaskCard>
  );
}

function ProfileForm({
  activityPaused,
  classSessionId,
  draft,
  onChange,
  onSubmit,
  pending,
  realName,
  snapshot,
}: {
  readonly activityPaused: boolean;
  readonly classSessionId: string;
  readonly draft: ProfileDraft;
  readonly onChange: (draft: ProfileDraft) => void;
  readonly onSubmit: (body: ProfileGraphProfileRequest) => void;
  readonly pending: boolean;
  readonly realName: string;
  readonly snapshot: ProfileGraphStudentSnapshot;
}) {
  const { t } = useI18n();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (
      !draft.province ||
      !draft.locality.trim() ||
      !draft.interest.trim() ||
      !draft.disclosure
    )
      return;
    onSubmit({
      class_session_id: classSessionId,
      expected_activity_version: snapshot.activity.version,
      gender: draft.gender,
      province: draft.province,
      locality: draft.locality.trim(),
      non_academic_interest: draft.interest.trim(),
      learning_goal: draft.goal.trim() || null,
      disclosure_confirmed: true,
    });
  };
  return (
    <form className={styles.profileForm} onSubmit={submit}>
      {activityPaused ? (
        <Notice tone="warning">
          {t("student.networking.profileGraph.paused")}
        </Notice>
      ) : null}
      <label>
        {t("student.networking.profileGraph.realName")}
        <input disabled readOnly value={realName} />
      </label>
      <fieldset className={styles.profileChoice}>
        <legend>{t("student.networking.profileGraph.gender")}</legend>
        {genders.map((gender) => (
          <label key={gender}>
            <input
              checked={draft.gender === gender}
              disabled={activityPaused}
              name="profile-gender"
              onChange={() => onChange({ ...draft, gender })}
              type="radio"
            />
            {t(`student.networking.profileGraph.genderValue.${gender}`)}
          </label>
        ))}
      </fieldset>
      <label>
        {t("student.networking.profileGraph.province")}
        <select
          disabled={activityPaused}
          onChange={(event) =>
            onChange({
              ...draft,
              province: event.currentTarget.value as Province | "",
            })
          }
          required
          value={draft.province}
        >
          <option value="">
            {t("student.networking.profileGraph.chooseProvince")}
          </option>
          {provinces.map((province) => (
            <option key={province} value={province}>
              {t(`student.networking.profileGraph.provinceValue.${province}`)}
            </option>
          ))}
        </select>
      </label>
      <BoundedField
        draft={draft}
        disabled={activityPaused}
        field="locality"
        label={t("student.networking.profileGraph.locality")}
        limit={20}
        onChange={onChange}
        required
      />
      <BoundedField
        draft={draft}
        disabled={activityPaused}
        field="interest"
        label={t("student.networking.profileGraph.interest")}
        limit={40}
        onChange={onChange}
        required
      />
      <BoundedField
        draft={draft}
        disabled={activityPaused}
        field="goal"
        label={t("student.networking.profileGraph.goal")}
        limit={80}
        onChange={onChange}
      />
      <label className={styles.disclosure}>
        <input
          checked={draft.disclosure}
          disabled={activityPaused}
          onChange={(event) =>
            onChange({ ...draft, disclosure: event.currentTarget.checked })
          }
          required
          type="checkbox"
        />
        {t("student.networking.profileGraph.disclosure")}
      </label>
      <Button
        disabled={activityPaused || !draft.disclosure}
        pending={pending}
        type="submit"
      >
        {t("student.networking.profileGraph.save")}
      </Button>
    </form>
  );
}

function BoundedField({
  draft,
  disabled,
  field,
  label,
  limit,
  onChange,
  required = false,
}: {
  readonly draft: ProfileDraft;
  readonly disabled: boolean;
  readonly field: "locality" | "interest" | "goal";
  readonly label: string;
  readonly limit: number;
  readonly onChange: (draft: ProfileDraft) => void;
  readonly required?: boolean;
}) {
  const { t } = useI18n();
  const value = draft[field];
  return (
    <label>
      {label}
      <input
        disabled={disabled}
        onChange={(event) =>
          onChange({
            ...draft,
            [field]: limitCodePoints(event.currentTarget.value, limit),
          })
        }
        required={required}
        value={value}
      />
      <small>
        {t("student.networking.profileGraph.characterCount", {
          used: codePointLength(value),
          max: limit,
        })}
      </small>
    </label>
  );
}

function ProfileCard({
  active,
  connected,
  inviteBlocked,
  pairBlocked,
  onInvite,
  onPoke,
  poked,
  profile,
  self,
}: {
  readonly active: boolean;
  readonly connected: boolean;
  readonly inviteBlocked: boolean;
  readonly pairBlocked: boolean;
  readonly onInvite: () => void;
  readonly onPoke: () => void;
  readonly poked: boolean;
  readonly profile: ProfileGraphProfile;
  readonly self: boolean;
}) {
  const { t } = useI18n();
  if (self) return null;
  return (
    <section
      className={styles.profileCard}
      aria-labelledby={`profile-card-${profile.node_id}`}
    >
      <h3 id={`profile-card-${profile.node_id}`}>{profile.real_name}</h3>
      <dl>
        <div>
          <dt>{t("student.networking.profileGraph.gender")}</dt>
          <dd>
            {t(`student.networking.profileGraph.genderValue.${profile.gender}`)}
          </dd>
        </div>
        <div>
          <dt>{t("student.networking.profileGraph.province")}</dt>
          <dd>
            {t(
              `student.networking.profileGraph.provinceValue.${profile.province}`,
            )}
          </dd>
        </div>
        <div>
          <dt>{t("student.networking.profileGraph.locality")}</dt>
          <dd>{profile.locality}</dd>
        </div>
        <div>
          <dt>{t("student.networking.profileGraph.interest")}</dt>
          <dd>{profile.non_academic_interest}</dd>
        </div>
        {profile.learning_goal ? (
          <div>
            <dt>{t("student.networking.profileGraph.goal")}</dt>
            <dd>{profile.learning_goal}</dd>
          </div>
        ) : null}
      </dl>
      {connected ? (
        <StatusBadge tone="success">
          {t("student.networking.profileGraph.alreadyMet")}
        </StatusBadge>
      ) : (
        <>
          <Button
            disabled={!active || poked}
            onClick={onPoke}
            variant="secondary"
          >
            {t(
              poked
                ? "student.networking.profileGraph.poked"
                : "student.networking.profileGraph.poke",
            )}
          </Button>
          <Button
            disabled={!active || inviteBlocked || pairBlocked}
            onClick={onInvite}
          >
            {t("student.networking.profileGraph.invite")}
          </Button>
          {inviteBlocked ? (
            <p>{t("student.networking.profileGraph.inviteBlocked")}</p>
          ) : null}
          {pairBlocked ? (
            <p>{t("student.networking.profileGraph.invitationBlocked")}</p>
          ) : null}
        </>
      )}
    </section>
  );
}

function ObservationForm({
  disabled,
  draft,
  heading,
  onCancel,
  onChange,
  onReject,
  onSubmit,
  pending,
  submitLabel,
}: {
  readonly disabled: boolean;
  readonly draft: ObservationDraft;
  readonly heading: string;
  readonly onCancel: () => void;
  readonly onChange: (draft: ObservationDraft) => void;
  readonly onReject?: () => void;
  readonly onSubmit: () => void;
  readonly pending: boolean;
  readonly submitLabel: string;
}) {
  const { t } = useI18n();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!disabled && draft.realName.trim() && draft.province) onSubmit();
  };
  return (
    <form className={styles.observationForm} onSubmit={submit}>
      <h3>{heading}</h3>
      <label>
        {t("student.networking.profileGraph.observedName")}
        <input
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...draft, realName: event.currentTarget.value })
          }
          required
          value={draft.realName}
        />
      </label>
      <label>
        {t("student.networking.profileGraph.observedProvince")}
        <select
          disabled={disabled}
          onChange={(event) =>
            onChange({
              ...draft,
              province: event.currentTarget.value as Province | "",
            })
          }
          required
          value={draft.province}
        >
          <option value="">
            {t("student.networking.profileGraph.chooseProvince")}
          </option>
          {provinces.map((province) => (
            <option key={province} value={province}>
              {t(`student.networking.profileGraph.provinceValue.${province}`)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("student.networking.profileGraph.genderOptional")}
        <select
          disabled={disabled}
          onChange={(event) =>
            onChange({
              ...draft,
              gender: event.currentTarget.value as Gender | "",
            })
          }
          value={draft.gender}
        >
          <option value="">
            {t("student.networking.profileGraph.optional")}
          </option>
          {genders.map((gender) => (
            <option key={gender} value={gender}>
              {t(`student.networking.profileGraph.genderValue.${gender}`)}
            </option>
          ))}
        </select>
      </label>
      <ObservationField
        disabled={disabled}
        draft={draft}
        field="locality"
        label={t("student.networking.profileGraph.localityOptional")}
        limit={20}
        onChange={onChange}
      />
      <ObservationField
        disabled={disabled}
        draft={draft}
        field="interest"
        label={t("student.networking.profileGraph.interestOptional")}
        limit={40}
        onChange={onChange}
      />
      <ObservationField
        disabled={disabled}
        draft={draft}
        field="goal"
        label={t("student.networking.profileGraph.goalOptional")}
        limit={80}
        onChange={onChange}
      />
      <div className={styles.profileActions}>
        <Button onClick={onCancel} variant="secondary">
          {t("common.cancel")}
        </Button>
        {onReject ? (
          <Button
            disabled={disabled || pending}
            onClick={onReject}
            variant="destructive"
          >
            {t("student.networking.profileGraph.reject")}
          </Button>
        ) : null}
        <Button disabled={disabled} pending={pending} type="submit">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

function ObservationField({
  disabled,
  draft,
  field,
  label,
  limit,
  onChange,
}: {
  readonly disabled: boolean;
  readonly draft: ObservationDraft;
  readonly field: "locality" | "interest" | "goal";
  readonly label: string;
  readonly limit: number;
  readonly onChange: (draft: ObservationDraft) => void;
}) {
  return (
    <label>
      {label}
      <input
        disabled={disabled}
        onChange={(event) =>
          onChange({
            ...draft,
            [field]: limitCodePoints(event.currentTarget.value, limit),
          })
        }
        value={draft[field]}
      />
    </label>
  );
}

function IncomingInvitations({
  disabled,
  invitations,
  onReview,
}: {
  readonly disabled: boolean;
  readonly invitations: readonly ProfileGraphInvitation[];
  readonly onReview: (invitation: ProfileGraphInvitation) => void;
}) {
  const { t } = useI18n();
  return (
    <section className={styles.networkingSection}>
      <h3>{t("student.networking.profileGraph.incoming")}</h3>
      {invitations.length ? (
        <ul>
          {invitations.map((invitation) => (
            <li key={invitation.invitation_id}>
              <span>{invitation.counterpart_name}</span>{" "}
              <Button
                disabled={disabled}
                onClick={() => onReview(invitation)}
                variant="secondary"
              >
                {t("student.networking.profileGraph.review")}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p>{t("student.networking.profileGraph.noIncoming")}</p>
      )}
    </section>
  );
}

function AlreadyMet({
  connections,
  ownNodeId,
  profiles,
}: {
  readonly connections: ProfileGraphStudentSnapshot["connections"];
  readonly ownNodeId: string;
  readonly profiles: readonly ProfileGraphProfile[];
}) {
  const { t } = useI18n();
  const profileNames = new Map(
    profiles.map(({ node_id, real_name }) => [node_id, real_name]),
  );
  const peers = connections.flatMap(({ lower_node_id, upper_node_id }) => {
    const peerNodeId =
      lower_node_id === ownNodeId
        ? upper_node_id
        : upper_node_id === ownNodeId
          ? lower_node_id
          : undefined;
    const peerName = peerNodeId && profileNames.get(peerNodeId);
    return peerName ? [{ peerName, peerNodeId }] : [];
  });
  return (
    <section className={styles.networkingSection}>
      <h3>{t("student.networking.profileGraph.alreadyMet")}</h3>
      {peers.length ? (
        <ul>
          {peers.map(({ peerName, peerNodeId }) => (
            <li key={peerNodeId}>{peerName}</li>
          ))}
        </ul>
      ) : (
        <p>{t("student.networking.profileGraph.noneMet")}</p>
      )}
    </section>
  );
}

function areConnected(
  connections: ProfileGraphStudentSnapshot["connections"],
  leftNodeId: string,
  rightNodeId: string,
): boolean {
  return connections.some(
    ({ lower_node_id, upper_node_id }) =>
      (lower_node_id === leftNodeId && upper_node_id === rightNodeId) ||
      (lower_node_id === rightNodeId && upper_node_id === leftNodeId),
  );
}

function adaptNodes(
  profiles: readonly ProfileGraphProfile[],
): ProfileGraphNodeView[] {
  return profiles.map((profile) => ({
    nodeId: profile.node_id,
    realName: profile.real_name,
    gender: profile.gender,
    province: profile.province,
  }));
}

function observationFromProfile(
  profile: ProfileGraphProfile,
): ObservationDraft {
  return {
    realName: profile.real_name,
    province: profile.province,
    gender: profile.gender,
    locality: "",
    interest: "",
    goal: "",
  };
}

function observationBody(draft: ObservationDraft) {
  return {
    real_name: draft.realName.trim(),
    province: draft.province as Province,
    gender: draft.gender || null,
    locality: draft.locality.trim() || null,
    non_academic_interest: draft.interest.trim() || null,
    learning_goal: draft.goal.trim() || null,
  };
}

function profileToDraft(profile: ProfileGraphProfile): ProfileDraft {
  return {
    gender: profile.gender,
    province: profile.province,
    locality: profile.locality,
    interest: profile.non_academic_interest,
    goal: profile.learning_goal ?? "",
    disclosure: true,
  };
}

function codePointLength(value: string) {
  return Array.from(value).length;
}
function limitCodePoints(value: string, maximum: number) {
  return Array.from(value).slice(0, maximum).join("");
}

function readStoredCommand(
  key: string,
  scope: string,
): ProfileGraphPendingCommand | undefined {
  try {
    const parsed = JSON.parse(
      window.sessionStorage.getItem(key) ?? "null",
    ) as ProfileGraphPendingCommand | null;
    if (!parsed || parsed.recordVersion !== 1 || parsed.scope !== scope)
      return undefined;
    return parsed;
  } catch {
    window.sessionStorage.removeItem(key);
    return undefined;
  }
}
function writeStoredCommand(key: string, command: ProfileGraphPendingCommand) {
  window.sessionStorage.setItem(key, JSON.stringify(command));
}
function clearOtherCommands(keep: string) {
  for (let index = window.sessionStorage.length - 1; index >= 0; index -= 1) {
    const key = window.sessionStorage.key(index);
    if (key?.startsWith(storagePrefix) && key !== keep)
      window.sessionStorage.removeItem(key);
  }
}
function clearAllCommands() {
  for (let index = window.sessionStorage.length - 1; index >= 0; index -= 1) {
    const key = window.sessionStorage.key(index);
    if (key?.startsWith(storagePrefix)) window.sessionStorage.removeItem(key);
  }
}
