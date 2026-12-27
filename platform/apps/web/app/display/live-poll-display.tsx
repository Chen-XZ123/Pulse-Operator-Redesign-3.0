import { surveyResultsPublished } from "../../lib/surveys/presentation";
import { SurveyWallDisplay } from "./survey-wall-display";
import type { DisplayLivePollResult } from "@classroom-tool/api-client";

import { useI18n } from "../_components/i18n";
import { Metric, Notice, StatusBadge } from "../_components/ui";
import { SurveyResultBreakdown } from "../_components/survey-result-breakdown";
import { ServerDeadline } from "../_components/server-deadline";
import styles from "./display.module.css";

export function LivePollDisplay({
  snapshot,
}: {
  readonly snapshot: DisplayLivePollResult;
}) {
  const { locale } = useI18n();
  const copy =
    locale === "zh-CN"
      ? {
          livePoll: "即时投票",
          hidden: "结果仅对教师可见。",
          responses: "回答",
          open: "即时投票开放中",
          closed: "作答已截止",
        }
      : {
          livePoll: "Live poll",
          hidden: "Results are visible to the teacher only.",
          responses: "Responses",
          open: "Live poll open",
          closed: "Responses closed",
        };
  if (snapshot.activity_kind !== "live_poll") return null;
  const resultsHidden =
    snapshot.activity_kind === "live_poll" &&
    snapshot.result_visibility === "operator";
  if (snapshot.questions.length > 0) {
    return (
      <SurveyWallDisplay
        historical={snapshot.historical}
        resultsVisible={surveyResultsPublished(snapshot)}
        teacherControl={snapshot.teacher_control}
        title={snapshot.title}
        phaseLabel={snapshot.state === "open" ? copy.open : copy.closed}
        responseCount={snapshot.response_count}
        questions={snapshot.questions}
        wall={snapshot.wall}
        open={snapshot.state === "open"}
        closesAt={snapshot.closes_at}
        serverTime={snapshot.server_time}
        activityKind="live_poll"
      />
    );
  }
  return (
    <section
      aria-labelledby="display-live-poll-heading"
      className={styles.networking}
      data-display-live="true"
      data-activity-state={snapshot.state}
    >
      <StatusBadge tone={snapshot.state === "open" ? "accent" : "info"}>
        {copy.livePoll}
      </StatusBadge>
      <h1 id="display-live-poll-heading">{snapshot.title}</h1>
      <ServerDeadline
        teacherControl={snapshot.teacher_control}
        closesAt={snapshot.closes_at}
        open={snapshot.state === "open"}
        serverTime={snapshot.server_time}
      />
      {resultsHidden ? (
        <Notice>{copy.hidden}</Notice>
      ) : (
        <>
          <Metric
            label={copy.responses}
            value={String(snapshot.response_count)}
          />
          <SurveyResultBreakdown
            historical={snapshot.historical}
            activityKind={snapshot.activity_kind}
            questions={snapshot.questions}
            anonymousAnswers={snapshot.anonymous_answers}
          />
        </>
      )}
    </section>
  );
}
