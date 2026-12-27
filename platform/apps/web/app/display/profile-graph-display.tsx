"use client";

import type { ProfileGraphDisplaySnapshot } from "@classroom-tool/api-client";

import {
  ProfileGraph,
  ProfileGraphDeadline,
} from "../_components/profile-graph";
import { useI18n } from "../_components/i18n";
import { Metric, Notice } from "../_components/ui";
import styles from "./display.module.css";

export function ProfileGraphDisplay({
  checkedInCount,
  onDeadlineElapsed,
  recovering,
  snapshot,
}: {
  readonly checkedInCount: number;
  readonly onDeadlineElapsed: () => void;
  readonly recovering: boolean;
  readonly snapshot: ProfileGraphDisplaySnapshot;
}) {
  const { locale, t } = useI18n();
  const profilePhase =
    snapshot.state === "profile_open" || snapshot.state === "profile_paused";
  const rulesPhase = snapshot.state === "draft" || profilePhase;
  const showGraph =
    !rulesPhase || (profilePhase && snapshot.aggregate.profile_count > 0);
  return (
    <main className={styles.profileGraphDisplay}>
      <header className={styles.profileGraphHeader}>
        <div>
          <p className={styles.kicker}>
            {t("display.networking.profileGraph.kicker")}
          </p>
          <h1>
            {t(
              profilePhase
                ? "display.networking.profileGraph.profileTitle"
                : "display.networking.profileGraph.title",
            )}
          </h1>
        </div>
        <div className={styles.profileGraphMetrics}>
          <Metric
            label={t("display.networking.profileGraph.joined")}
            value={snapshot.aggregate.profile_count}
          />
          {profilePhase ? (
            <Metric
              label={t("display.networking.profileGraph.checkedIn")}
              value={checkedInCount}
            />
          ) : null}
          <Metric
            label={t("display.networking.profileGraph.connections")}
            value={snapshot.aggregate.connection_count}
          />
        </div>
      </header>
      {recovering ? (
        <Notice tone="warning">
          {t("display.networking.profileGraph.recovery")}
        </Notice>
      ) : null}
      {snapshot.state !== "draft" && snapshot.state !== "ended" ? (
        <ProfileGraphDeadline
          closesAt={snapshot.profile_closes_at}
          teacherControl={snapshot.teacher_control}
          confirmingLabel={t("display.networking.profileGraph.confirmingTime")}
          label={t("display.networking.profileGraph.remaining")}
          onElapsed={onDeadlineElapsed}
          serverTime={snapshot.server_time}
        />
      ) : null}
      {snapshot.state === "profile_paused" ||
      snapshot.state === "active_paused" ? (
        <Notice tone="warning">
          {t("display.networking.profileGraph.paused")}
        </Notice>
      ) : null}
      {snapshot.state === "ended" ? (
        <Notice>{t("display.networking.profileGraph.ended")}</Notice>
      ) : null}
      {rulesPhase ? (
        <section className={styles.profileGraphRules}>
          <h2>{t("display.networking.profileGraph.rulesTitle")}</h2>
          <ol>
            <li>{t("display.networking.profileGraph.ruleProfile")}</li>
            <li>{t("display.networking.profileGraph.ruleDot")}</li>
            <li>{t("display.networking.profileGraph.ruleMeet")}</li>
            <li>{t("display.networking.profileGraph.ruleConnect")}</li>
            <li>{t("display.networking.profileGraph.ruleDuration")}</li>
          </ol>
        </section>
      ) : null}
      {showGraph ? (
        <ProfileGraph
          edges={snapshot.edges.map((edge) => ({
            sourceNodeId: edge.source_node_id,
            targetNodeId: edge.target_node_id,
          }))}
          locale={locale}
          mode="display"
          nodes={snapshot.nodes.map((node) => ({
            nodeId: node.node_id,
            realName: node.real_name,
          }))}
        />
      ) : null}
    </main>
  );
}
