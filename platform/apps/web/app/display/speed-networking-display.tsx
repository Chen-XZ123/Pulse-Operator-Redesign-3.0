import type { DisplaySpeedNetworkingSnapshot } from "@classroom-tool/api-client";

import { useI18n, type MessageKey } from "../_components/i18n";
import { StatusBadge } from "../_components/ui";
import styles from "./display.module.css";

export function SpeedNetworkingDisplay({
  message,
  snapshot,
}: {
  readonly message:
    | {
        readonly key: MessageKey;
        readonly tone: "error" | "info" | "success" | "warning";
      }
    | undefined;
  readonly snapshot: DisplaySpeedNetworkingSnapshot;
}) {
  const { formatNumber, t } = useI18n();
  return (
    <section
      aria-labelledby="display-speed-networking-heading"
      className={styles.networking}
    >
      <div className={styles.liveIdentity}>
        <p className={styles.productMark}>{t("display.networking.kicker")}</p>
      </div>
      <h1 id="display-speed-networking-heading">
        {t("display.networking.title")}
      </h1>
      <div className={styles.networkingLead}>
        <strong>
          {formatNumber(snapshot.aggregate.confirmed_connection_count)}
        </strong>
        <span>{t("display.networking.connections")}</span>
      </div>
      <dl className={styles.networkingFacts}>
        <div>
          <dt>{t("display.networking.participating")}</dt>
          <dd>
            {formatNumber(snapshot.aggregate.participating_participant_count)}
          </dd>
        </div>
        <div>
          <dt>{t("display.networking.pending")}</dt>
          <dd>{formatNumber(snapshot.aggregate.pending_intent_count)}</dd>
        </div>
        <div>
          <dt>{t("display.networking.nonparticipant")}</dt>
          <dd>{formatNumber(snapshot.aggregate.nonparticipant_count)}</dd>
        </div>
      </dl>
      {message ? (
        <p className={styles.liveStatus} role="status">
          <StatusBadge
            tone={
              message.tone === "error"
                ? "danger"
                : message.tone === "warning"
                  ? "warning"
                  : message.tone
            }
          >
            {t(message.key)}
          </StatusBadge>
        </p>
      ) : null}
    </section>
  );
}
