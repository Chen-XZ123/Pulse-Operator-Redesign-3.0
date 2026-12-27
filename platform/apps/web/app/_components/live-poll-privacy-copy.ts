type LivePollActivityKind = "live_poll" | "learning_signal";
type ParticipationMode = "identified" | "pseudonymous";
type PrivacyAudience = "operator" | "student";

const privacyCopy: Record<
  LivePollActivityKind,
  Record<ParticipationMode, Record<PrivacyAudience, string>>
> = {
  live_poll: {
    identified: {
      operator:
        "Identified mode may show course identity in the operator result view. The classroom display shows aggregate counts only. / 署名模式可在教师操作端结果中显示课程身份。课堂大屏只显示汇总数量。",
      student:
        "Identified mode links your response to your course identity. Your teacher may see that link in the operator result view. The classroom display shows aggregate counts only. / 署名模式会将回答关联到你的课程身份。教师可在操作端结果中查看该关联。课堂大屏只显示汇总数量。",
    },
    pseudonymous: {
      operator:
        "Pseudonymous mode keeps a controlled link to course identity. The operator result view and classroom display show aggregate counts only. / 化名模式仍保留与课程身份的受控关联。教师操作端结果和课堂大屏只显示汇总数量。",
      student:
        "Pseudonymous mode keeps a controlled link to your course identity. The operator result view and classroom display show aggregate counts only. / 化名模式仍保留与你课程身份的受控关联。教师操作端结果和课堂大屏只显示汇总数量。",
    },
  },
  learning_signal: {
    identified: {
      operator:
        "Learning Signal keeps a controlled link to course identity, including in Identified mode. The operator and classroom display receive aggregate counts only. / 学习困难信号会保留与课程身份的受控关联，包括署名模式。教师操作端和课堂大屏都只接收汇总数量。",
      student:
        "Learning Signal keeps a controlled link to your course identity, including in Identified mode. The operator and classroom display receive aggregate counts only. / 学习困难信号会保留与你课程身份的受控关联，包括署名模式。教师操作端和课堂大屏都只接收汇总数量。",
    },
    pseudonymous: {
      operator:
        "Learning Signal keeps a controlled link to course identity in Pseudonymous mode. The operator and classroom display receive aggregate counts only. / 学习困难信号在化名模式下仍保留与课程身份的受控关联。教师操作端和课堂大屏都只接收汇总数量。",
      student:
        "Learning Signal keeps a controlled link to your course identity in Pseudonymous mode. The operator and classroom display receive aggregate counts only. / 学习困难信号在化名模式下仍保留与你课程身份的受控关联。教师操作端和课堂大屏都只接收汇总数量。",
    },
  },
};

const participationOptionCopy: Record<
  LivePollActivityKind,
  Record<ParticipationMode, string>
> = {
  live_poll: {
    identified: "Identified (operator identity view) / 署名（操作端可见身份）",
    pseudonymous:
      "Pseudonymous (controlled identity link) / 化名（保留受控身份关联）",
  },
  learning_signal: {
    identified:
      "Identified (controlled identity link; aggregate results) / 署名（保留受控身份关联；仅汇总结果）",
    pseudonymous:
      "Pseudonymous (controlled identity link; aggregate results) / 化名（保留受控身份关联；仅汇总结果）",
  },
};

export function getLivePollPrivacyCopy(
  activityKind: LivePollActivityKind,
  participationMode: ParticipationMode,
  audience: PrivacyAudience,
) {
  return privacyCopy[activityKind][participationMode][audience];
}

export function getLivePollParticipationOptionCopy(
  activityKind: LivePollActivityKind,
  participationMode: ParticipationMode,
) {
  return participationOptionCopy[activityKind][participationMode];
}
