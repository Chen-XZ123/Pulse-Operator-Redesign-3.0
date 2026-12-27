"use client";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import { useEffect, useRef, useState } from "react";
import {
  ApiClientError,
  readTeachingConsole,
  saveTeachingConsoleNotes,
  type TeachingConsoleNotesCommand,
  type TeachingConsoleSnapshot,
  type DeckLanguage,
} from "@classroom-tool/api-client";
import {
  runStoredIdempotentCommand,
  readStoredIdempotentCommands,
} from "../_components/auth/session-client";
import { subscribeSessionBoundary } from "../_components/auth/session-boundary";
import { useI18n } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";
import { clientOptions } from "./operator-client";

type Draft = { text: string; revision: number };
export function TeacherNotesEditor({
  accountId,
  courseId,
  classSessionId,
  deck,
  language,
  slideId,
  editable,
  onSaved,
  onSavingChange,
}: {
  accountId: string;
  courseId: string;
  classSessionId: string;
  deck: TeachingConsoleSnapshot["decks"][number] | undefined;
  language?: DeckLanguage | undefined;
  slideId: string | undefined;
  editable: boolean;
  onSaved: () => Promise<void>;
  onSavingChange?: (saving: boolean) => void;
}) {
  const writeLease = useSessionWriteLease();

  const { locale, t } = useI18n();
  const zh = locale === "zh-CN";
  const draftStorageKey = `classroom-tool.notes-draft.v1:${accountId}:${courseId}:${classSessionId}`;
  const commandPrefix = `notes:${accountId}:${courseId}:${classSessionId}:`;
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [pending, setPending] = useState<{
    body: TeachingConsoleNotesCommand;
    storageKey: string;
  } | null>(null);
  const loaded = useRef(false),
    alive = useRef(true),
    lock = useRef(false);
  useEffect(() => {
    alive.current = true;
    try {
      const stored = sessionStorage.getItem(draftStorageKey);
      if (stored) setDrafts(JSON.parse(stored) as Record<string, Draft>);
      const command = readStoredIdempotentCommands(commandPrefix)[0];
      if (command)
        setPending({
          body: command.payload as TeachingConsoleNotesCommand,
          storageKey: command.storageKey,
        });
    } catch {}
    loaded.current = true;
    const remove = subscribeSessionBoundary(() => {
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const k = sessionStorage.key(i);
        if (k?.startsWith("classroom-tool.notes-draft.v1:"))
          sessionStorage.removeItem(k);
      }
      setDrafts({});
      setPending(null);
    });
    return () => {
      alive.current = false;
      remove();
    };
  }, [draftStorageKey, commandPrefix]);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      if (Object.keys(drafts).length)
        sessionStorage.setItem(draftStorageKey, JSON.stringify(drafts));
      else sessionStorage.removeItem(draftStorageKey);
    } catch {}
  }, [drafts, draftStorageKey]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    onSavingChange?.(busy || !!pending || Object.keys(drafts).length > 0);
    return () => onSavingChange?.(false);
  }, [busy, pending, drafts, onSavingChange]);
  const [failed, setFailed] = useState(false);
  const draftPrefix = deck
    ? `${deck.deck_id}:${language ? `${language}:` : ""}`
    : "";
  const key = deck && slideId ? `${draftPrefix}${slideId}` : "";
  const draft = drafts[key];
  const persisted = deck && slideId ? (deck.notes[slideId] ?? "") : "";
  const otherDraftPages = deck?.package.slides.flatMap((slide, index) =>
    slide.id !== slideId && drafts[draftPrefix + slide.id] ? [index + 1] : [],
  ) ?? [];
  useEffect(() => {
    if (!Object.keys(drafts).length) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [drafts]);
  useEffect(() => {
    if (!deck) return;
    setDrafts((previous) => {
      const next = Object.fromEntries(
        Object.entries(previous).filter(
          ([id, draft]) =>
            !id.startsWith(draftPrefix) ||
            id.slice(draftPrefix.length).includes(":") ||
            draft.text !== (deck.notes[id.slice(draftPrefix.length)] ?? ""),
        ),
      );
      return Object.keys(next).length === Object.keys(previous).length
        ? previous
        : next;
    });
  }, [deck, draftPrefix]);
  async function save() {
    if (!deck || !slideId || !draft || busy || pending) return;
    const body = {
      deck_id: deck.deck_id,
      slide_id: slideId,
      expected_revision: draft.revision,
      notes: draft.text,
      ...(language ? { language } : {}),
    };
    await execute({
      body,
      storageKey: `${commandPrefix}${key}:${draft.revision}`,
    });
  }
  async function execute(command: {
    body: TeachingConsoleNotesCommand;
    storageKey: string;
  }) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setFailed(false);
    setPending(command);
    const { body } = command,
      savedKey = `${body.deck_id}:${body.language ? `${body.language}:` : ""}${body.slide_id}`;
    try {
      const result = await runStoredIdempotentCommand(
        writeLease,
        command.storageKey,
        body,
        (csrf, token) =>
          saveTeachingConsoleNotes(
            courseId,
            classSessionId,
            body,
            csrf,
            token,
            clientOptions,
          ),
        () => readTeachingConsole(courseId, classSessionId, clientOptions),
      );
      if (!alive.current) return;
      setPending(null);
      setDrafts((current) =>
        Object.fromEntries(
          Object.entries(current)
            .filter(
              ([id, value]) => id !== savedKey || value.text !== body.notes,
            )
            .map(([id, value]) => [
              id,
              id.startsWith(`${body.deck_id}:`) &&
              value.revision === body.expected_revision
                ? { ...value, revision: result.revision }
                : value,
            ]),
        ),
      );
      await onSaved();
    } catch (error) {
      if (alive.current) {
        setFailed(true);
        if (
          error instanceof ApiClientError &&
          error.status >= 400 &&
          error.status < 500
        )
          setPending(null);
      }
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return (
    <>
      {pending ? (
        <Notice tone="warning">
          {zh
            ? "保存结果尚未确认，请重试原来的讲稿保存。"
            : "The save is unconfirmed. Retry the same save."}
          <Button disabled={busy} onClick={() => void execute(pending)}>
            {zh ? "重试保存" : "Retry save"}
          </Button>
        </Notice>
      ) : null}
      {editable && deck && slideId ? (
        <>
          <label>
            {zh ? "本页讲稿" : "Notes for this slide"}
            <textarea
              aria-label={zh ? "本页讲稿" : "Notes for this slide"}
              value={draft?.text ?? persisted}
              maxLength={8000}
              rows={3}
              disabled={busy || !!pending}
              onChange={(event) => {
                const text = event.target.value;
                setDrafts((current) => ({
                  ...current,
                  [key]: {
                    text,
                    revision:
                      current[key]?.revision ?? deck.notes_revision ?? 0,
                  },
                }));
              }}
            />
          </label>
          <div>
            <Button
              variant="secondary"
              disabled={!draft || busy || !!pending}
              onClick={() => void save()}
            >
              {zh ? "保存讲稿" : "Save notes"}
            </Button>
            {draft ? (
              <span role="status"> {zh ? "未保存" : "Unsaved"}</span>
            ) : null}
          </div>
          {otherDraftPages.length > 0 && (
            <p role="status">
              {zh
                ? `第 ${otherDraftPages.join("、")} 页的讲稿尚未保存，请返回对应页保存。`
                : `Save the draft notes on slides ${otherDraftPages.join(", ")} before teaching.`}
            </p>
          )}
          {failed && !pending ? (
            <Notice announce tone="error">
              {zh
                ? "讲稿未保存。若其他窗口已修改，请核对最新内容后重试；你的草稿仍保留。"
                : "Notes were not saved. Review changes from other windows before retrying; your draft is retained."}
              <Button
                variant="quiet"
                onClick={() => {
                  setDrafts((current) => ({
                    ...current,
                    [key]: {
                      text: current[key]?.text ?? "",
                      revision: deck.notes_revision ?? 0,
                    },
                  }));
                  setFailed(false);
                }}
              >
                {zh
                  ? "保留草稿，使用最新版本重试"
                  : "Keep draft and retry against latest version"}
              </Button>
            </Notice>
          ) : null}
        </>
      ) : (
        <div>{persisted || t("teachingConsole.noNotes")}</div>
      )}
    </>
  );
}
