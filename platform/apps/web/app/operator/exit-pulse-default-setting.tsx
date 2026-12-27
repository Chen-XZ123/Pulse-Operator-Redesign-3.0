"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  ApiClientError,
  readExitPulseDefault,
  changeExitPulseDefault,
  type ExitPulseDefault,
  type ExitPulseDefaultCommand,
  type SurveyDefinition,
} from "@classroom-tool/api-client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";
import {
  readStoredIdempotentCommands,
  runStoredIdempotentCommand,
} from "../_components/auth/session-client";
import { useI18n } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";
import { clientOptions, listSurveyTemplates } from "./operator-client";

export function ExitPulseDefaultSetting({
  courseId,
  accountId,
  refreshVersion,
  disabled,
  onLock,
}: {
  courseId: string;
  accountId: string;
  refreshVersion?: number;
  disabled: boolean;
  onLock: (locked: boolean) => void;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN",
    lease = useSessionWriteLease();
  const id = useId(),
    mounted = useRef(true),
    running = useRef(false);
  const key = `exit-pulse-default:v1:${accountId}:${courseId}`;
  const metadataKey = `${key}:pending`;
  const epoch = useRef(0);
  const [setting, setSetting] = useState<ExitPulseDefault>();
  const [templates, setTemplates] = useState<readonly SurveyDefinition[]>([]);
  const [choice, setChoice] = useState("");
  const [pending, setPending] = useState<ExitPulseDefaultCommand>();
  const [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false),
    [saved, setSaved] = useState(false);
  const refresh = useCallback(async () => {
    const requestEpoch = ++epoch.current;
    const [current, library] = await Promise.all([
      readExitPulseDefault(courseId, clientOptions),
      listSurveyTemplates(courseId),
    ]);
    if (mounted.current && requestEpoch === epoch.current) {
      setSetting(current);
      setChoice(current.survey_definition_id ?? "");
      setTemplates(
        library.surveys.filter((x) => x.preset_kind === null && !x.archived_at),
      );
      setFailed(false);
    }
    return current;
  }, [courseId]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const original = readStoredIdempotentCommands(key).find(
      (x) => x.storageKey === key && x.ownerAccount === accountId,
    );
    if (original) setPending(original.payload as ExitPulseDefaultCommand);
    else {
      try {
        const metadata = JSON.parse(
          sessionStorage.getItem(metadataKey) ?? "null",
        ) as ExitPulseDefaultCommand | null;
        if (
          metadata &&
          typeof metadata.survey_definition_id === "string" &&
          Number.isInteger(metadata.expected_revision)
        )
          setPending(metadata);
      } catch {
        /* Unavailable recovery storage never authorizes a new write. */
      }
    }
    void refresh().catch(() => {
      if (mounted.current) setFailed(true);
    });
  }, [refresh, refreshVersion, key, metadataKey, accountId]);
  useEffect(() => {
    onLock(busy || !!pending);
    return () => onLock(false);
  }, [busy, pending, onLock]);
  async function save(
    command = pending ??
      (setting
        ? { expected_revision: setting.revision, survey_definition_id: choice }
        : undefined),
  ) {
    if (!command || running.current || disabled) return;
    running.current = true;
    setBusy(true);
    setFailed(false);
    setSaved(false);
    epoch.current++;
    let dispatched = false;
    try {
      sessionStorage.setItem(metadataKey, JSON.stringify(command));
      const result = await runStoredIdempotentCommand(
        lease,
        key,
        command,
        (csrf, token) => {
          dispatched = true;
          return changeExitPulseDefault(
            courseId,
            command,
            csrf,
            token,
            clientOptions,
          );
        },
        () => readExitPulseDefault(courseId, clientOptions),
        { requireRecoveryStorage: true, requireExistingRecord: !!pending },
      );
      try {
        sessionStorage.removeItem(metadataKey);
      } catch {
        /* Canonical response already confirms this operation. */
      }
      if (!mounted.current) return;
      setPending(undefined);
      setSetting(result);
      setChoice(result.survey_definition_id ?? "");
      setSaved(true);
    } catch (error) {
      const original = readStoredIdempotentCommands(key).find(
        (x) => x.storageKey === key && x.ownerAccount === accountId,
      );
      const definite =
        error instanceof ApiClientError &&
        error.status >= 400 &&
        error.status < 500 &&
        ![401, 403].includes(error.status);
      const retained =
        (original?.payload as ExitPulseDefaultCommand | undefined) ??
        (!definite && (pending || dispatched) ? command : undefined);
      if (!retained) {
        try {
          sessionStorage.removeItem(metadataKey);
        } catch {
          /* A failed preflight sent no write. */
        }
      }
      if (!mounted.current) return;
      setPending(retained);
      setFailed(true);
      if (error instanceof ApiClientError && error.code === "stale_version")
        await refresh().catch(() => {});
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <fieldset disabled={disabled || busy}>
      <legend>
        {zh ? "默认 Exit Pulse 问卷" : "Default Exit Pulse questionnaire"}
      </legend>
      <p>
        {zh
          ? "新课堂默认引用此问卷。课前可为单堂课堂更换，已建课堂保持原样。"
          : "New classes use this questionnaire. Replace it for an individual class before teaching; existing classes keep their copies."}
      </p>
      {!setting ? (
        <Notice tone={failed ? "error" : "info"}>
          {zh
            ? failed
              ? "默认设置读取失败，请重试。"
              : "正在读取默认设置…"
            : failed
              ? "Could not load the default. Retry."
              : "Loading the default…"}
        </Notice>
      ) : !setting.available ? (
        <Notice tone="warning">
          {zh
            ? setting.survey_definition_id
              ? "默认问卷已删除或归档，请重新选择。"
              : "尚未设置默认问卷。新课堂需要在课前选择 Exit Pulse 模板。"
            : setting.survey_definition_id
              ? "The default was deleted or archived. Choose another questionnaire."
              : "No default is set. Choose an Exit Pulse template before teaching each new class."}
        </Notice>
      ) : (
        <p>
          {zh ? "当前默认：" : "Current default: "}
          {setting.title}
        </p>
      )}
      <label htmlFor={id}>
        {zh ? "选择问卷库中的问卷" : "Choose a library questionnaire"}
      </label>{" "}
      <select
        id={id}
        value={choice}
        disabled={!setting || !!pending}
        onChange={(event) => {
          setChoice(event.target.value);
          setSaved(false);
        }}
      >
        <option value="">{zh ? "请选择问卷" : "Choose a questionnaire"}</option>
        {templates.map((template) => (
          <option
            key={template.survey_definition_id}
            value={template.survey_definition_id}
          >
            {template.title}
          </option>
        ))}
      </select>{" "}
      <Button
        disabled={
          !setting ||
          !choice ||
          !!pending ||
          (choice === setting.survey_definition_id && setting.available)
        }
        onClick={() => void save()}
      >
        {zh ? "设为默认问卷" : "Set as default"}
      </Button>{" "}
      {pending ? (
        <Button onClick={() => void save(pending)}>
          {zh ? "重试原设置操作" : "Retry original setting"}
        </Button>
      ) : (
        <Button
          variant="quiet"
          onClick={() => void refresh().catch(() => setFailed(true))}
        >
          {zh ? "刷新默认设置" : "Refresh default"}
        </Button>
      )}
      {failed ? (
        <Notice tone="error" announce>
          {zh
            ? pending
              ? "设置结果尚未确认，请重试原操作。"
              : "设置未完成，请核对选择后重试。"
            : pending
              ? "The result is unconfirmed. Retry the original action."
              : "Could not save. Review the selection and retry."}
        </Notice>
      ) : null}
      {saved ? (
        <Notice tone="success" announce>
          {zh
            ? "默认问卷已保存，仅用于之后新建的课堂。"
            : "Default saved for future classes."}
        </Notice>
      ) : null}
    </fieldset>
  );
}
