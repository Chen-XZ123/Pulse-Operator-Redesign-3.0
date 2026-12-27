"use client";

import { getVersion } from "@classroom-tool/api-client";
import { useEffect, useRef, useState } from "react";

import { useI18n } from "./i18n";
import styles from "./ui/ui.module.css";

type Version = Awaited<ReturnType<typeof getVersion>>;
type RequestState =
  | { status: "loading" }
  | { status: "success"; version: Version }
  | { status: "unavailable" }
  | { status: "error"; code: string };

const injectedBaseUrl =
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_API_BASE_URL?.trim();

function getCommonErrorCode(error: unknown) {
  if (!(error instanceof Error)) {
    return undefined;
  }

  return /^getVersion failed with HTTP \d+: (.+)$/.exec(error.message)?.[1];
}

export function VersionStatus() {
  const { t } = useI18n();
  const [requestSequence, setRequestSequence] = useState(0);
  const [state, setState] = useState<RequestState>({ status: "loading" });
  const statusHeadingRef = useRef<HTMLHeadingElement>(null);
  const restoreFocusAfterRetry = useRef(false);

  useEffect(() => {
    let active = true;

    setState({ status: "loading" });
    void getVersion(injectedBaseUrl ? { baseUrl: injectedBaseUrl } : {})
      .then((nextVersion) => {
        if (active) {
          setState({ status: "success", version: nextVersion });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          const code = getCommonErrorCode(error);
          setState(
            code ? { status: "error", code } : { status: "unavailable" },
          );
        }
      });

    return () => {
      active = false;
    };
  }, [requestSequence]);

  useEffect(() => {
    if (!restoreFocusAfterRetry.current) {
      return;
    }

    restoreFocusAfterRetry.current = false;
    statusHeadingRef.current?.focus();
  }, [requestSequence]);

  function retry() {
    restoreFocusAfterRetry.current = true;
    setRequestSequence((sequence) => sequence + 1);
  }

  const heading =
    state.status === "unavailable"
      ? t("diagnostics.unavailableHeading")
      : state.status === "error"
        ? t("diagnostics.errorHeading")
        : t("diagnostics.versionHeading");

  return (
    <section
      aria-busy={state.status === "loading"}
      aria-labelledby="service-status-heading"
      className="version-status"
      data-state={state.status}
    >
      <span
        className={styles.srOnly}
        role={state.status === "error" ? "alert" : "status"}
      >
        {state.status === "loading"
          ? t("diagnostics.loading")
          : state.status === "success"
            ? t("diagnostics.ready")
            : t("common.actionFailed")}
      </span>
      <h2 id="service-status-heading" ref={statusHeadingRef} tabIndex={-1}>
        {heading}
      </h2>
      {state.status === "success" ? (
        <dl>
          <div>
            <dt>{t("diagnostics.service")}</dt>
            <dd>{state.version.service}</dd>
          </div>
          <div>
            <dt>{t("diagnostics.apiVersion")}</dt>
            <dd>{state.version.apiVersion}</dd>
          </div>
          <div>
            <dt>{t("diagnostics.buildCommit")}</dt>
            <dd>{state.version.buildCommit}</dd>
          </div>
        </dl>
      ) : state.status === "loading" ? (
        <p>{t("diagnostics.loading")}</p>
      ) : (
        <>
          {state.status === "unavailable" ? (
            <p>{t("diagnostics.unavailable")}</p>
          ) : (
            <>
              <p>{t("diagnostics.error")}</p>
              <dl>
                <div>
                  <dt>{t("diagnostics.errorCode")}</dt>
                  <dd>{state.code}</dd>
                </div>
              </dl>
            </>
          )}
          <button onClick={retry} type="button">
            {t("common.retry")}
          </button>
        </>
      )}
    </section>
  );
}
