import type {
  ProfileGraphInvitationDecisionRequest,
  ProfileGraphInvitationRequest,
  ProfileGraphProfileRequest,
  ProfileGraphStudentSnapshot,
} from "@classroom-tool/api-client";

export type ProfileGraphPendingCommand =
  | {
      readonly recordVersion: 1;
      readonly scope: string;
      readonly operation: "profile";
      readonly activityId: string;
      readonly idempotencyKey: string;
      readonly body: ProfileGraphProfileRequest;
    }
  | {
      readonly recordVersion: 1;
      readonly scope: string;
      readonly operation: "poke";
      readonly activityId: string;
      readonly idempotencyKey: string;
      readonly body: {
        readonly class_session_id: string;
        readonly expected_activity_version: number;
        readonly target_node_id: string;
      };
    }
  | {
      readonly recordVersion: 1;
      readonly scope: string;
      readonly operation: "invite";
      readonly activityId: string;
      readonly idempotencyKey: string;
      readonly expectedAttempt: 1 | 2;
      readonly body: ProfileGraphInvitationRequest;
    }
  | {
      readonly recordVersion: 1;
      readonly scope: string;
      readonly operation: "decision";
      readonly activityId: string;
      readonly invitationId: string;
      readonly idempotencyKey: string;
      readonly body: ProfileGraphInvitationDecisionRequest;
    };

export function profileGraphCommandReached(
  command: ProfileGraphPendingCommand,
  snapshot: ProfileGraphStudentSnapshot,
): boolean {
  if (command.activityId !== snapshot.activity.profile_graph_activity_id)
    return false;
  if (command.operation === "profile") return snapshot.profile !== null;
  if (command.operation === "poke")
    return snapshot.sent_poke_node_ids.includes(command.body.target_node_id);
  if (command.operation === "invite") {
    const matchesAttempt = (invitation: {
      readonly attempt: number;
      readonly counterpart_node_id: string;
      readonly direction: "incoming" | "outgoing";
    }) =>
      invitation.direction === "outgoing" &&
      invitation.counterpart_node_id === command.body.target_node_id &&
      invitation.attempt === command.expectedAttempt;
    return (
      (snapshot.outgoing_invitation !== null &&
        matchesAttempt(snapshot.outgoing_invitation)) ||
      snapshot.invitation_history.some(matchesAttempt)
    );
  }

  const invitation = snapshot.invitation_history.find(
    ({ invitation_id }) => invitation_id === command.invitationId,
  );
  const terminalStatus =
    command.body.decision === "accept" ? "accepted" : "rejected";
  if (!invitation || invitation.status !== terminalStatus) return false;
  return (
    command.body.decision === "reject" ||
    (snapshot.profile !== null &&
      snapshot.connections.some(
        ({ lower_node_id, upper_node_id }) =>
          (lower_node_id === snapshot.profile!.node_id &&
            upper_node_id === invitation.counterpart_node_id) ||
          (upper_node_id === snapshot.profile!.node_id &&
            lower_node_id === invitation.counterpart_node_id),
      ))
  );
}

export function nextProfileGraphInvitationAttempt(
  snapshot: ProfileGraphStudentSnapshot,
  targetNodeId: string,
): 1 | 2 {
  const priorAttempts = [
    ...snapshot.invitation_history,
    ...(snapshot.outgoing_invitation === null
      ? []
      : [snapshot.outgoing_invitation]),
  ]
    .filter(
      (invitation) =>
        invitation.direction === "outgoing" &&
        invitation.counterpart_node_id === targetNodeId,
    )
    .map(({ attempt }) => attempt);
  return Math.max(0, ...priorAttempts) >= 1 ? 2 : 1;
}
