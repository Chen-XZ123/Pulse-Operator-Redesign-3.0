"use client";

import { useI18n } from "./i18n";
import { localizeLearningSignalQuestion } from "./learning-signal-copy";

type ResultOption = {
  readonly label: string;
  readonly option_id: string;
};
type ResultQuestion = {
  readonly options: readonly ResultOption[];
  readonly prompt: string;
  readonly question_id: string;
  readonly rankings?: Readonly<Record<string, readonly number[]>>;
  readonly responses: Readonly<Record<string, number>>;
  readonly type: string;
};
type IdentifiedResultRespondent = {
  readonly answers: Readonly<Record<string, unknown>>;
  readonly display_name: string;
  readonly roster_member_id: string;
  readonly submitted_at: string;
};
type PseudonymousResultRespondent = {
  readonly answers: Readonly<Record<string, unknown>>;
  readonly display_name: string;
  readonly response_reference: string;
};
type ResultRespondent =
  | IdentifiedResultRespondent
  | PseudonymousResultRespondent;

export function SurveyResultBreakdown({
  activityKind,
  historical = false,
  questions,
  respondents,
  anonymousAnswers,
  showRespondents = false,
}: {
  readonly historical?: boolean | undefined;
  readonly activityKind?: "learning_signal" | "live_poll";
  readonly questions: readonly ResultQuestion[];
  readonly anonymousAnswers?:
    | readonly Readonly<Record<string, unknown>>[]
    | undefined;
  readonly respondents?: readonly ResultRespondent[] | undefined;
  readonly showRespondents?: boolean;
}) {
  const { locale, t } = useI18n();
  const visibleQuestions =
    activityKind === "learning_signal"
      ? questions.map((question) =>
          localizeLearningSignalQuestion(question, locale),
        )
      : questions;
  const copy =
    locale === "zh-CN"
      ? {
          answered: "已回答",
          rank: (value: number) => `第 ${value} 名`,
          identified: "实名回答",
          pseudonymous: "化名回答",
          identifiedHelp: "仅当前课程教师可查看实名对应。",
          pseudonymousHelp: "化名回答不显示花名册身份。",
          scale: "量表",
        }
      : {
          answered: "Answered",
          rank: (value: number) => `Rank ${value}`,
          identified: "Identified responses",
          pseudonymous: "Pseudonymous responses",
          identifiedHelp:
            "Only the current Course teacher can view real-name mappings.",
          pseudonymousHelp:
            "Display-name responses do not show roster identities.",
          scale: "Scale",
        };
  const byId = new Map(
    visibleQuestions.map((question) => [question.question_id, question]),
  );
  return (
    <>
      {historical ? (
        <p role="status">{t("teacherControl.historical")}</p>
      ) : null}
      <div aria-live="polite">
        {visibleQuestions.map((question) => (
          <section key={question.question_id}>
            <h5>{question.prompt}</h5>
            {question.type === "free_text" ? (
              <p>
                {copy.answered}:
                <strong>{question.responses.answered ?? 0}</strong>
              </p>
            ) : question.type === "ranking" ? (
              <ul>
                {question.options.map((option) => (
                  <li key={option.option_id}>
                    <span>{option.label}</span>
                    <span>
                      {(question.rankings?.[option.option_id] ?? []).map(
                        (count, index) => (
                          <span key={index}>
                            {" "}
                            {copy.rank(index + 1)}:<strong>{count}</strong>
                          </span>
                        ),
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <ul>
                {responseEntries(question, copy.scale).map(
                  ({ count, key, label }) => (
                    <li key={key}>
                      <span>{label}</span> <strong>{count}</strong>
                    </li>
                  ),
                )}
              </ul>
            )}
          </section>
        ))}
      </div>
      {anonymousAnswers ? (
        <details>
          <summary>
            {historical
              ? locale === "zh-CN"
                ? "此前公布的匿名回答（顺序已打乱）"
                : "Previously published anonymous responses (shuffled)"
              : locale === "zh-CN"
                ? "最终匿名回答（顺序已打乱）"
                : "Final anonymous responses (shuffled)"}
            （{anonymousAnswers.length}）
          </summary>
          <ul>
            {anonymousAnswers.map((answers, index) => (
              <li key={index}>
                <ul>
                  {Object.entries(answers).map(([questionId, answer]) => (
                    <li key={questionId}>
                      {byId.get(questionId)?.prompt ?? questionId}：
                      {formatAnswer(byId.get(questionId), answer)}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {showRespondents && respondents ? (
        <details>
          <summary>
            {respondents.every((item) => "roster_member_id" in item)
              ? copy.identified
              : copy.pseudonymous}
            （{respondents.length}）
          </summary>
          <p>
            {respondents.every((item) => "roster_member_id" in item)
              ? copy.identifiedHelp
              : copy.pseudonymousHelp}
          </p>
          <ul>
            {respondents.map((respondent) => (
              <li
                key={
                  "roster_member_id" in respondent
                    ? respondent.roster_member_id
                    : respondent.response_reference
                }
              >
                <strong>{respondent.display_name}</strong>
                {"submitted_at" in respondent ? (
                  <time dateTime={respondent.submitted_at}>
                    {" "}
                    {new Date(respondent.submitted_at).toLocaleString(locale)}
                  </time>
                ) : null}
                <ul>
                  {Object.entries(respondent.answers).map(
                    ([questionId, answer]) => (
                      <li key={questionId}>
                        {byId.get(questionId)?.prompt ?? questionId}：
                        {formatAnswer(byId.get(questionId), answer)}
                      </li>
                    ),
                  )}
                </ul>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}

function responseEntries(question: ResultQuestion, scaleLabel: string) {
  const optionLabels = new Map(
    question.options.map((option) => [option.option_id, option.label]),
  );
  return Object.entries(question.responses)
    .filter(([key]) => key !== "answered")
    .map(([key, count]) => ({
      count,
      key,
      label:
        optionLabels.get(key) ??
        (question.type === "scale" ? `${scaleLabel}: ${key}` : key),
    }));
}

function formatAnswer(
  question: ResultQuestion | undefined,
  answer: unknown,
): string {
  if (!question) return String(answer);
  const labels = new Map(
    question.options.map((option) => [option.option_id, option.label]),
  );
  if (Array.isArray(answer)) {
    return answer
      .map((value) => labels.get(String(value)) ?? String(value))
      .join(" → ");
  }
  return labels.get(String(answer)) ?? String(answer);
}
