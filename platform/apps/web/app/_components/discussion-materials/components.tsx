"use client";
import { useEffect, useRef, useState } from "react";
import {
  ApiClientError,
  type MaterialReferenceInput,
  type MaterialReferenceView,
  type DiscussionMaterialSummary,
  type DiscussionMaterialPublicationCommand,
} from "@classroom-tool/api-client";
import { useSignedInSession } from "../auth";
import { useSessionWriteLease } from "../auth/use-write-lease";
import { subscribeSessionBoundary } from "../auth/session-boundary";
import { useI18n } from "../i18n";
import { Button, Notice } from "../ui";
import { materialsClient } from "./client";
import { buildMaterialHistoryHref, type DiscussionOrigin } from "./routes";
import styles from "../../student/learning.module.css";
const key = (v: MaterialReferenceInput) =>
  JSON.stringify([v.publication_id, v.locator]);
function useCatalog(activity: string, teacher = false) {
  const session = useSignedInSession();
  const [items, setItems] = useState<DiscussionMaterialSummary[]>();
  const [failed, setFailed] = useState(false);
  const [generation, reload] = useState(0);
  useEffect(() => {
    setItems(undefined);
    setFailed(false);
    if (!session) return;
    const controller = new AbortController();
    const clear = () => {
      controller.abort();
      setItems(undefined);
    };
    const off = subscribeSessionBoundary(clear);
    void materialsClient
      .list(session.account_id, activity, controller.signal, teacher)
      .then((v) => {
        if (!controller.signal.aborted) setItems(v.items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      off();
      controller.abort();
    };
  }, [session?.account_id, activity, teacher, generation]);
  return { items, failed, reload: () => reload((g) => g + 1) };
}
export function MaterialReferencePicker({
  activityId,
  value,
  onChange,
  disabled = false,
}: {
  activityId: string;
  value: MaterialReferenceInput[];
  onChange: (v: MaterialReferenceInput[]) => void;
  disabled?: boolean;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const { items, failed, reload } = useCatalog(activityId);
  return (
    <fieldset disabled={disabled} className={styles.reader}>
      <legend>{zh ? "引用课堂资料" : "Reference classroom materials"}</legend>
      {failed ? (
        <Notice tone="error">
          {zh
            ? "资料列表未能加载，已选引用保留。"
            : "Materials could not be loaded. Your selections are kept."}
          <Button onClick={reload}>{zh ? "重试" : "Retry"}</Button>
        </Notice>
      ) : !items ? (
        <p role="status">{zh ? "正在加载资料…" : "Loading materials…"}</p>
      ) : !items.length ? (
        <p>
          {zh
            ? "暂无公开的实际授课材料，可继续发表。"
            : "No taught materials are public. You can still post."}
        </p>
      ) : (
        items.map((item) => (
          <label key={item.publication_id}>
            {item.title}
            <select
              aria-label={`${zh ? "引用" : "Reference"} ${item.title}`}
              value=""
              onChange={(e) => {
                if (!e.target.value) return;
                const option = item.locators[Number(e.target.value)];
                if (!option || !item.publication_id) return;
                const next = {
                  publication_id: item.publication_id,
                  locator: option.locator,
                };
                if (!value.some((v) => key(v) === key(next)))
                  onChange([...value, next]);
              }}
            >
              <option value="">
                {zh
                  ? "选择整份或页 / 题"
                  : "Choose whole material or page / question"}
              </option>
              {item.locators.map((o, i) => (
                <option value={i} key={i}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        ))
      )}
      {items ? (
        <Button variant="secondary" onClick={reload}>
          {zh ? "刷新资料列表" : "Refresh materials"}
        </Button>
      ) : null}
      <ul>
        {value.map((v, i) => (
          <li key={key(v)}>
            {items?.find((m) => m.publication_id === v.publication_id)?.title ??
              (zh ? "已选资料" : "Selected material")}{" "}
            ·{" "}
            {v.locator.kind === "whole"
              ? zh
                ? "整份"
                : "Whole"
              : v.locator.kind === "deck_page"
                ? v.locator.slide_id
                : v.locator.question_id}
            <Button
              variant="secondary"
              onClick={() => onChange(value.filter((_, n) => n !== i))}
            >
              {zh ? "移除引用" : "Remove reference"}
            </Button>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
export function MaterialReferenceLinks({
  activityId,
  references,
  origin,
}: {
  activityId: string;
  references: MaterialReferenceView[];
  origin: DiscussionOrigin;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  return (
    <ul>
      {references.map((r) => (
        <li key={r.reference_id}>
          {r.availability === "available" ? (
            <a href={buildMaterialHistoryHref(activityId, r, origin)}>
              {r.title} · {r.locator_label} —{" "}
              {zh ? "去历史课堂查看" : "View in classroom history"}
            </a>
          ) : (
            <span>
              {r.title} · {r.locator_label} —{" "}
              {r.availability === "not_public"
                ? zh
                  ? "材料已停止公开"
                  : "Material is no longer public"
                : zh
                  ? "材料不可用"
                  : "Material unavailable"}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
export function MaterialPublicationManager({
  activityId,
}: {
  activityId: string;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  const lease = useSessionWriteLease();
  const { items, failed, reload } = useCatalog(activityId, true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const pending = useRef<
    | {
        body: DiscussionMaterialPublicationCommand;
        key: string;
      }
    | undefined
  >(undefined);
  const abort = useRef(new AbortController());
  useEffect(() => {
    abort.current = new AbortController();
    const clear = () => {
      abort.current.abort();
      pending.current = undefined;
      setBusy(false);
      setError("");
    };
    const off = subscribeSessionBoundary(clear);
    return () => {
      off();
      clear();
    };
  }, [activityId]);
  async function publish(item?: DiscussionMaterialSummary) {
    if (busy) return;
    if (!pending.current && item)
      pending.current = {
        body: {
          material_kind: item.material_kind,
          source_id: item.source_id,
          expected_version: item.version,
          public: !item.public,
        },
        key: crypto.randomUUID(),
      };
    const command = pending.current;
    if (!command) return;
    setBusy(true);
    setError("");
    setMessage("");
    const signal = abort.current.signal;
    try {
      await materialsClient.publish(
        lease,
        activityId,
        command.body,
        command.key,
        signal,
      );
      if (signal.aborted) return;
      pending.current = undefined;
      reload();
      setMessage(zh ? "公开设置已保存。" : "Publication settings saved.");
    } catch (e) {
      if (signal.aborted) return;
      if (
        e instanceof ApiClientError &&
        [400, 401, 403, 404, 409, 422].includes(e.status)
      ) {
        pending.current = undefined;
        reload();
        setError(
          zh
            ? "权限或材料状态已变化，请刷新后重新选择。"
            : "Access or material state changed. Refresh and choose again.",
        );
      } else
        setError(
          zh
            ? "保存结果尚未确认，请重试原操作。"
            : "The result is unconfirmed. Retry the original action.",
        );
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  return (
    <section className={styles.reader}>
      <h2>{zh ? "公开课堂材料" : "Public classroom materials"}</h2>
      <p>
        {zh
          ? "仅公开已实际使用的固定版本；停止公开后，旧引用保留标签。"
          : "Publish a fixed version used in class. References keep their labels after publication is stopped."}
      </p>
      {message ? <p role="status">{message}</p> : null}
      {failed || error ? (
        <Notice tone="error">
          {error ||
            (zh
              ? "资料未能加载，请重试。"
              : "Materials could not be loaded. Retry.")}
          <Button
            disabled={busy}
            onClick={() => (pending.current ? void publish() : reload())}
          >
            {zh ? "重试" : "Retry"}
          </Button>
        </Notice>
      ) : null}
      {!items && !failed ? (
        <p role="status">{zh ? "正在加载…" : "Loading…"}</p>
      ) : null}
      <ul>
        {items?.map((item) => (
          <li key={`${item.material_kind}:${item.source_id}`}>
            <strong>{item.title}</strong> ·{" "}
            {item.actual_version_status === "unconfirmed"
              ? zh
                ? "尚无可确认的实际授课版本"
                : "No confirmed taught version"
              : item.public
                ? zh
                  ? "已公开"
                  : "Public"
                : zh
                  ? "未公开"
                  : "Not public"}
            {item.actual_version_status === "confirmed" ? (
              <Button
                variant="secondary"
                disabled={busy || !!pending.current}
                onClick={() => void publish(item)}
              >
                {item.public
                  ? zh
                    ? "停止公开"
                    : "Stop publication"
                  : zh
                    ? "公开此版本"
                    : "Publish this version"}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
