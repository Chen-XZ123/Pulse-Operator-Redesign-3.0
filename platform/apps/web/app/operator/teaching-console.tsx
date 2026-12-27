"use client";
import { SlideResource } from "./slide-resource";
import { ClassroomMaterialsEntry } from "../_components/classroom-materials";
import { useSessionWriteLease } from "../_components/auth/use-write-lease";

import { useCommandRecovery } from "./use-command-recovery";
import {
  useCallback,
  useMemo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ApiClientError,
  readTeachingConsole,
  controlTeachingConsole,
  controlTeachingConsoleMedia,
  readTeachingConsoleAsset,
  type TeachingConsoleMediaCommand,
  type ClassSessionView,
  type ClassroomPreparation,
  type TeachingConsoleSnapshot,
  type TeachingConsoleControl,
  type TeachingConsolePublicState,
  type DeckLanguage,
} from "@classroom-tool/api-client";
import {
  teachingConsoleStamp,
  isOlderTeachingConsole,
  type TeachingConsoleStamp,
} from "../../lib/teaching-console/snapshot";
import { createTeachingConsoleReadCoordinator } from "../../lib/teaching-console/read-coordinator";
import {
  runStoredIdempotentCommand,
  readStoredIdempotentCommands,
} from "../_components/auth/session-client";
import {
  deckLanguageContent,
  deckLanguages,
  deckLanguageLabel,
} from "../../lib/teaching-console/deck-language";
import { ActivityWorkbench, type ActivityRequest } from "./activity-workbench";

import localStyles from "./course-deck.module.css";
import railStyles from "./teacher-classroom-rail.module.css";
import {
  TeacherPanels,
  TeacherPanel,
} from "../_components/teaching-console/teacher-panel";
import layout from "./teaching-workspace.module.css";
import { ToolDisclosure, ToolIcon } from "./teacher-tools";
import { TeacherVideoControls } from "./teacher-video-controls";
import {
  TeachingConsolePublicStage,
  type TeachingConsoleMediaProgress,
} from "../_components/teaching-console/public-stage";
import { useI18n } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";
import { clientOptions } from "./operator-client";
import styles from "../_components/teaching-console/teaching-console.module.css";

type ConsoleCommand =
  | { kind: "control"; body: TeachingConsoleControl }
  | { kind: "media"; body: TeachingConsoleMediaCommand };

export function TeachingConsole(
  props: Parameters<typeof TeachingConsoleSession>[0],
) {
  return (
    <TeacherPanels>
      <TeachingConsoleSession {...props} />
    </TeacherPanels>
  );
}

function TeachingConsoleSession({
  directoryOpen: directory,
  onToggleDirectory,
  accountId,
  courseId,
  classSessionId,
  completed,
  preparationEditable = !completed,
  handRaise,
  discussion,
  deckSelection,
  onImportDeck,
  workspaceMode = "class",
  session,
  preparation,
  checkIn,
  classSessionBusy = false,
  onToggleCheckIn,
  activityRequest,
  onExitPulse,
  canPreviewInClass,
  onPreviewInClass,
  slideViewRequest,
  deckSelectionRevision,
  onSnapshot,
  onOpenTemplates,
  onOpenReports,
  onPreparationChanged,
  onPreparationBusyChange,
  onCommandBusyChange,
}: {
  readonly directoryOpen: boolean;
  readonly onToggleDirectory: () => void;
  readonly onCommandBusyChange?: (busy: boolean) => void;
  readonly onPreparationChanged?: () => Promise<void>;
  readonly onPreparationBusyChange?: (saving: boolean) => void;
  readonly accountId: string;
  readonly courseId: string;
  readonly classSessionId: string;
  readonly completed: boolean;
  readonly preparationEditable?: boolean;
  readonly handRaise?: ReactNode;
  readonly discussion?: ReactNode;
  readonly deckSelection?: ReactNode;
  readonly onImportDeck: () => void;
  readonly workspaceMode?: "class" | "prep" | "config";
  readonly session: ClassSessionView;
  readonly checkIn: ReactNode;
  readonly classSessionBusy?: boolean;
  readonly onToggleCheckIn: () => void;
  readonly preparation?: ClassroomPreparation | undefined;
  readonly activityRequest?: ActivityRequest | undefined;
  readonly onExitPulse: () => void;
  readonly canPreviewInClass: boolean;
  readonly onPreviewInClass: () => void;
  readonly slideViewRequest?: number;
  readonly deckSelectionRevision?: number;
  readonly onSnapshot?: (snapshot: TeachingConsoleSnapshot | undefined) => void;
  readonly onOpenTemplates: (kind: "exit_pulse" | "live_poll" | "quiz") => void;
  readonly onOpenReports: () => void;
}) {
  const writeLease = useSessionWriteLease();

  const { t, locale } = useI18n();
  const zh = locale === "zh-CN";
  const isPrep = workspaceMode === "prep";
  const [previewReload, setPreviewReload] = useState(0);
  const [previewFailure, setPreviewFailure] = useState<string | null>(null);
  const previewApplied = useCallback(
    (_revision: number, reason: string | null) => setPreviewFailure(reason),
    [],
  );
  const assetLoader = useCallback(
    (
      deckId: string,
      assetId: string,
      signal: AbortSignal,
      onProgress: () => void,
    ) =>
      readTeachingConsoleAsset(courseId, classSessionId, deckId, assetId, {
        ...clientOptions,
        signal,
        onProgress,
      }),
    [courseId, classSessionId],
  );
  const gridRef = useRef<HTMLDivElement>(null);
  const fitStage = useCallback(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const height = `${Math.max(200, window.innerHeight - Math.max(0, grid.getBoundingClientRect().top) - 16)}px`;
    if (grid.style.getPropertyValue("--console-available-height") !== height)
      grid.style.setProperty("--console-available-height", height);
  }, []);
  useLayoutEffect(fitStage);
  useEffect(() => {
    const observer = new ResizeObserver(fitStage);
    const main = gridRef.current?.closest("main");
    if (main) observer.observe(main);
    window.addEventListener("resize", fitStage);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fitStage);
    };
  }, [fitStage]);
  const [mediaProgress, setMediaProgress] = useState<
    Record<string, TeachingConsoleMediaProgress>
  >({});
  const onMediaProgress = useCallback(
    (value: TeachingConsoleMediaProgress) =>
      setMediaProgress((previous) => ({
        ...previous,
        [value.media_id]: value,
      })),
    [],
  );

  const [resourceTab, setResourceTab] = useState<"slides" | "activities">(
    "slides",
  );
  const [activityListTarget, setActivityListTarget] =
    useState<HTMLDivElement | null>(null);
  const activityDialog = useRef<HTMLDialogElement>(null);
  const modalOpen = resourceTab === "activities";
  useLayoutEffect(() => {
    const dialog = activityDialog.current;
    if (!dialog) return;
    if (modalOpen && !dialog.open) dialog.showModal();
    if (!modalOpen && dialog.open) dialog.close();
  }, [modalOpen]);
  useEffect(() => { setResourceTab("slides"); }, [workspaceMode, classSessionId]);
  const [activityBusy, setActivityBusy] = useState(false);
  const [comparing, setComparing] = useState(false);

  useEffect(() => {
    if (activityRequest && workspaceMode === "class") setResourceTab("activities");
  }, [activityRequest]);
  useEffect(() => {
    if (slideViewRequest) {
      setResourceTab("slides");
      setPrepared(null);
    }
  }, [slideViewRequest]);
  useEffect(() => {
    if (deckSelectionRevision) void refresh.current();
  }, [deckSelectionRevision]);
  const [search, setSearch] = useState("");
  const [snapshot, setSnapshot] = useState<TeachingConsoleSnapshot>();
  const [prepared, setPrepared] = useState<{
    deckId: string;
    slideId: string;
    step: number;
  } | null>(null);
  useEffect(() => {
    if (!prepared || isPrep) setComparing(false);
  }, [isPrep, prepared]);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<ConsoleCommand | null>(null);
  const commandLock = useRef(false);
  const commandStorageKey = `teaching-console:${accountId}:${courseId}:${classSessionId}:pending`;
  const currentPending = readStoredIdempotentCommands(commandStorageKey).find(
    (command) => command.storageKey === commandStorageKey,
  );
  const ownedPending = !!pending && currentPending?.leaseId === writeLease?.id;
  useEffect(() => {
    const saved = readStoredIdempotentCommands(commandStorageKey).find(
      (r) => r.storageKey === commandStorageKey,
    );
    if (saved) setPending(saved.payload as ConsoleCommand);
  }, [commandStorageKey]);
  useEffect(() => {
    onCommandBusyChange?.(busy || ownedPending || activityBusy);
    return () => onCommandBusyChange?.(false);
  }, [busy, ownedPending, activityBusy, onCommandBusyChange]);
  const [message, setMessage] = useState<
    "failure" | "conflict" | "imported" | null
  >(null);
  const watermark = useRef<TeachingConsoleStamp | undefined>(undefined);
  const refresh = useRef<(requireSuccess?: boolean) => Promise<void>>(
    async () => {},
  );
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    watermark.current = undefined;
    setSnapshot(undefined);
    onSnapshot?.(undefined);
    const reads = createTeachingConsoleReadCoordinator({
      current: () => !stopped && !writeLease?.signal.aborted,
      read: (signal, onResponse) =>
        readTeachingConsole(courseId, classSessionId, {
          ...clientOptions,
          signal: writeLease
            ? AbortSignal.any([signal, writeLease.signal])
            : signal,
          onResponse: (response) => onResponse(response.status),
        }),
      accept: (next) => {
        if (isOlderTeachingConsole(watermark.current, next.public))
          return false;
        watermark.current = teachingConsoleStamp(next.public);
        setSnapshot(next);
        onSnapshot?.(next);
        return true;
      },
      unavailable: () => {
        setSnapshot(undefined);
        onSnapshot?.(undefined);
        setMessage("failure");
      },
    });
    refresh.current = reads.read;
    const authEnded = () => {
      if (stopped) return;
      reads.stop();
      setSnapshot(undefined);
      setPrepared(null);
      onSnapshot?.(undefined);
    };
    writeLease?.signal.addEventListener("abort", authEnded, { once: true });
    const poll = async () => {
      await reads.read();
      if (!stopped && !writeLease?.signal.aborted)
        timer = setTimeout(() => void poll(), 2000);
    };
    if (writeLease?.signal.aborted) authEnded();
    else void poll();
    return () => {
      stopped = true;
      alive.current = false;
      writeLease?.signal.removeEventListener("abort", authEnded);
      reads.stop();
      clearTimeout(timer);
    };
  }, [accountId, courseId, classSessionId, onSnapshot, writeLease]);
  const execute = async (command: ConsoleCommand) => {
    if (commandLock.current || activityBusy) return false;
    commandLock.current = true;
    setBusy(true);
    setPending(command);
    setMessage(null);
    try {
      await runStoredIdempotentCommand(
        writeLease,
        commandStorageKey,
        command,
        (csrf, key) =>
          command.kind === "control"
            ? controlTeachingConsole(
                courseId,
                classSessionId,
                command.body,
                csrf,
                key,
                clientOptions,
              )
            : controlTeachingConsoleMedia(
                courseId,
                classSessionId,
                command.body,
                csrf,
                key,
                clientOptions,
              ),
        () => readTeachingConsole(courseId, classSessionId, clientOptions),
      );
      if (alive.current) setPending(null);
      return true;
    } catch (error) {
      if (alive.current) {
        if (
          error instanceof ApiClientError &&
          error.status >= 400 &&
          error.status < 500
        )
          setPending(null);
        setMessage(
          error instanceof ApiClientError && error.status === 409
            ? "conflict"
            : "failure",
        );
      }
      return false;
    } finally {
      commandLock.current = false;
      if (alive.current) {
        await refresh.current();
        setBusy(false);
      }
    }
  };
  useCommandRecovery(
    currentPending?.leaseId === writeLease?.id ? pending : null,
    busy || activityBusy,
    execute,
  );
  const control = async (
    input: Omit<TeachingConsoleControl, "expected_revision">,
    publishedPreparation?: typeof prepared,
  ) => {
    if (!snapshot || pending) return;
    const confirmed = await execute({
      kind: "control",
      body: { ...input, expected_revision: snapshot.public.revision },
    });
    if (confirmed && alive.current && publishedPreparation)
      setPrepared((value) => (value === publishedPreparation ? null : value));
  };
  const retryDisplayCommand = async () => {
    if (!pending) return;
    const command = pending;
    const selection = prepared;
    const confirmed = await execute(command);
    if (
      confirmed &&
      alive.current &&
      selection &&
      command.kind === "control" &&
      command.body.mode === "slides" &&
      command.body.position?.deck_id === selection.deckId &&
      command.body.position.slide_id === selection.slideId &&
      command.body.position.step === selection.step
    )
      setPrepared((current) => (current === selection ? null : current));
  };
  const mediaCommand = async (
    input: Omit<TeachingConsoleMediaCommand, "expected_revision">,
  ) => {
    if (!snapshot || pending) return;
    await execute({
      kind: "media",
      body: { ...input, expected_revision: snapshot.public.revision },
    });
  };
  const [previewLanguages, setPreviewLanguages] = useState<
    Record<string, DeckLanguage>
  >({});
  const current = snapshot?.public;
  const shown = current?.deck;
  const chosenBase =
    snapshot?.decks.find(
      (deck) => deck.deck_id === (prepared?.deckId ?? current?.deck_id),
    ) ?? snapshot?.decks[0];
  const chosenLanguage = chosenBase
    ? ((workspaceMode === "class" &&
      !prepared &&
      shown?.deck_id === chosenBase.deck_id
        ? shown.language
        : previewLanguages[chosenBase.deck_id]) ??
      chosenBase.primary_language ??
      "zh-CN")
    : "zh-CN";
  const chosen = chosenBase
    ? {
        ...deckLanguageContent(
          { ...chosenBase, pages: chosenBase.pages ?? [] },
          chosenLanguage,
        ),
      }
    : undefined;

  const preparedState: TeachingConsolePublicState | undefined =
    chosen &&
    current &&
    (prepared || workspaceMode === "prep" || current.mode !== "slides")
      ? {
          ...current,
          mode: "slides",
          activity: null,
          deck_id: chosen.deck_id,
          deck: {
            deck_id: chosen.deck_id,
            package: chosen.package,
            language: chosenLanguage,
            pages: chosen.pages ?? [],
            slide_id:
              prepared?.slideId ??
              chosen.slide_id ??
              chosen.package.slides[0]!.id,
            step: prepared?.step ?? 0,
            media: chosen.media ?? [],
          },
        }
      : undefined;
  const previewDeck = preparedState?.deck ?? shown;
  const localView = isPrep || !!preparedState;
  const blocked = busy || !!pending || activityBusy || classSessionBusy || completed;

  // A page turn in teacher preview only changes local selection. The explicit
  // presentation action below remains the sole way to publish this selection.
  const presentSelection = () => {
    if (!prepared || blocked) return;
    void control({
      mode: "slides",
      position: {
        deck_id: prepared.deckId,
        slide_id: prepared.slideId,
        step: prepared.step,
        language: chosenLanguage,
      },
      activity_kind: null,
    }, prepared);
  };
  const returnToSlides = () => {
    setResourceTab("slides");
    if (isPrep || current?.mode === "slides" || (!current?.deck_id && !chosen)) return;
    void control({
      mode: "slides",
      position: current?.deck_id
        ? null
        : {
            deck_id: chosen!.deck_id,
            slide_id: chosen!.slide_id ?? chosen!.package.slides[0]!.id,
            step: chosen!.step ?? 0,
            language: chosenLanguage,
          },
      activity_kind: null,
    });
  };
  const move = (direction: number, preview = false) => {
    const deck = preview ? previewDeck : shown;
    if (!deck || (!preview && (isPrep || blocked))) return;
    const slides = deck.package.slides;
    const index = slides.findIndex((slide) => slide.id === deck.slide_id);
    const slide = slides[index];
    if (!slide) return;
    let step = deck.step + direction;
    let slideId = slide.id;
    if (step > slide.steps) {
      if (index === slides.length - 1) return;
      slideId = slides[index + 1]!.id;
      step = 0;
    } else if (step < 0) {
      if (index === 0) return;
      slideId = slides[index - 1]!.id;
      step = slides[index - 1]!.steps;
    }
    if (preview) {
      setPrepared({ deckId: deck.deck_id, slideId, step });
      return;
    }
    void control({
      mode: "slides",
      position: { deck_id: deck.deck_id, slide_id: slideId, step },
      activity_kind: null,
    });
  };
  const pager = (preview: boolean) => {
    const deck = preview ? previewDeck : shown;
    if (!deck) return null;
    const index = deck.package.slides.findIndex((s) => s.id === deck.slide_id);
    const slide = deck.package.slides[index];
    if (!slide) return null;
    const backStep = deck.step > 0;
    const forwardStep = deck.step < slide.steps;
    const disabled = preview ? busy || activityBusy : blocked;
    return (
      <div className={layout.pager} role="group" data-preview={preview}
        aria-label={preview ? zh ? "预览翻页" : "Preview navigation" : zh ? "授课翻页" : "Class navigation"}>
        <Button variant="secondary" disabled={disabled || (!backStep && index === 0)}
          onClick={() => move(-1, preview)}>
          <ToolIcon name="left" />
          {backStep ? zh ? "上一步" : "Previous step" : zh ? "上一页" : "Previous"}
        </Button>
        <span aria-live="polite" aria-atomic="true">
          {index + 1} / {deck.package.slides.length}
          {slide.steps > 0 && <> · {t("teachingConsole.step")} {deck.step}</>}
        </span>
        <Button variant={preview ? "secondary" : "primary"}
          disabled={disabled || (!forwardStep && index === deck.package.slides.length - 1)}
          onClick={() => move(1, preview)}>
          {forwardStep ? zh ? "下一步" : "Next step" : zh ? "下一页" : "Next"}
          <ToolIcon name="right" />
        </Button>
      </div>
    );
  };
  const keyboardNavigation =
    workspaceMode === "class" &&
    current?.mode === "slides" &&
    resourceTab === "slides" &&
    !preparedState &&
    !busy &&
    !pending &&
    !activityBusy &&
    !classSessionBusy &&
    !completed;
  const navigateKey = (key: string) => {
    if (
      !keyboardNavigation ||
      commandLock.current ||
      writeLease?.signal.aborted ||
      [...document.querySelectorAll('dialog[open], [role="dialog"]')].some(
        (dialog) => dialog.getClientRects().length > 0,
      ) ||
      gridRef.current?.closest("[hidden]") ||
      document.activeElement?.closest("details[open]")
    )
      return false;
    if (key === "ArrowLeft") move(-1);
    if (key === "ArrowRight") move(1);
    return true;
  };
  useEffect(() => {
    if (!keyboardNavigation) return;
    const keyboard = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.shiftKey ||
        !["ArrowLeft", "ArrowRight"].includes(event.key) ||
        (event.target instanceof Element &&
          event.target.closest(
            'input, textarea, select, [contenteditable]:not([contenteditable="false"]), video, audio, [role="slider"], [role="tablist"], [role="menu"], [role="listbox"]',
          ))
      )
        return;
      if (navigateKey(event.key)) event.preventDefault();
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  });
  const activeReceipts =
    snapshot?.receipts.filter(
      (receipt) => Date.now() - Date.parse(receipt.received_at) < 8000,
    ) ?? [];
  const deckDialog = useRef<HTMLDialogElement>(null);
  const deckEditable = !completed;
  const deckLabel = !deckEditable
    ? zh ? "课件详情" : "Deck details"
    : snapshot?.decks.length
      ? zh ? "重新选择课件" : "Change decks"
      : zh ? "选择课件" : "Select decks";
  const resourceControls = (
    <div className={layout.resourceTabs}>
      <Button variant="secondary"
        aria-label={directory ? zh ? "收起目录" : "Hide outline" : zh ? "展开目录" : "Show outline"}
        title={directory ? zh ? "收起目录" : "Hide outline" : zh ? "展开目录" : "Show outline"}
        aria-expanded={directory}
        aria-controls="teaching-console-directory"
        onClick={onToggleDirectory}>
        <ToolIcon name="directory" />
        <span className={layout.outlineLabel}>{zh ? "目录" : "Outline"}</span>
      </Button>
      {isPrep ? (
        <Button variant="secondary" aria-haspopup="dialog"
          disabled={!snapshot || (deckEditable && !preparationEditable)}
          onClick={() => deckDialog.current?.showModal()}>
          {deckLabel}
        </Button>
      ) : (
      <Button
        variant="secondary"
        aria-current={resourceTab === "slides" ? "page" : undefined}
        onClick={() => {
          if (resourceTab === "slides") return;
          setResourceTab("slides");
          if (current?.mode !== "slides" && chosen)
            setPrepared({
              deckId: chosen.deck_id,
              slideId: chosen.slide_id ?? chosen.package.slides[0]!.id,
              step: chosen.step ?? 0,
            });
        }}
      >
        {zh ? "课件" : "Slides"}
      </Button>
      )}
      <button type="button"
        aria-haspopup="dialog"
        onClick={() => setResourceTab("activities")}>
        {isPrep ? zh ? "本堂活动" : "Activities" : zh ? "课堂活动" : "Class activities"}
      </button>
      {!isPrep && resourceTab === "slides" && (
        <button type="button" disabled={activityBusy} onClick={onExitPulse}>
          {zh ? "离场反馈" : "Exit Pulse"}
        </button>
      )}
      {workspaceMode === "class" && (
        <ClassroomMaterialsEntry
          source={{
            kind: "class",
            accountId,
            courseId,
            classId: classSessionId,
            canPresent: session.state === "active",
          }}
          uploadDeck={
            chosen
              ? { deckId: chosen.deck_id }
              : undefined
          }
          disabled={classSessionBusy}
        />
      )}
    </div>
  );
  const workbench = (
    <ActivityWorkbench
      preparing={isPrep}
      accountId={accountId}
      courseId={courseId}
      session={session}
      snapshot={snapshot}
      preparation={preparation}
      visible={modalOpen}
      listTarget={isPrep ? activityListTarget : null}
      request={activityRequest}
      onRefresh={async () => {
        await refresh.current();
        await onPreparationChanged?.();
      }}
      onOpenTemplates={kind => { setResourceTab("slides"); onOpenTemplates(kind); }}
      checkIn={checkIn}
      onToggleCheckIn={onToggleCheckIn}
      onOpenReports={() => { setResourceTab("slides"); onOpenReports(); }}
      onBusyChange={setActivityBusy}
      externalBusy={busy || ownedPending || classSessionBusy}
      onReturnSlides={returnToSlides}
    />
  );
  return (
    <section
      className={`${styles.console} ${layout.console}`}
      aria-labelledby="teaching-console-heading"
    >
      <h2 id="teaching-console-heading" className={styles.srOnly}>
        {t("teachingConsole.title")}
      </h2>
      {message ? (
        <Notice
          transient
          announce
          tone={message === "imported" ? "success" : "error"}
        >
          {t(`teachingConsole.${message}`)}
        </Notice>
      ) : null}
      {pending ? (
        <Notice tone="warning">
          {locale === "zh-CN"
            ? "大屏操作尚未确认，请重试同一操作。"
            : "The display action is unconfirmed. Retry the same action."}
          <Button disabled={busy} onClick={() => void retryDisplayCommand()}>
            {locale === "zh-CN" ? "重试大屏操作" : "Retry display action"}
          </Button>
        </Notice>
      ) : null}
      {activeReceipts.some(
        (r) =>
          r.revision === current?.revision && r.error === "autoplay_blocked",
      ) ? (
        <Notice tone="warning">
          {locale === "zh-CN"
            ? "大屏浏览器阻止了有声自动播放，请在大屏点击启用声音。"
            : "The display blocked autoplay with sound. Click Enable audio on the display."}
        </Notice>
      ) : null}
      <div
        ref={gridRef}
        className={`${styles.consoleGrid} ${localStyles.consoleGrid} ${layout.grid}`}
        data-directory={directory}
        data-hands={
          Boolean(handRaise || current || discussion) &&
          workspaceMode === "class"
        }
        data-mode={workspaceMode}
        data-resource="slides"
      >
        <aside
          id="teaching-console-directory"
          className={styles.directory}
          hidden={!directory}
          data-folded={!directory}
        >
          <div
            id="teaching-console-resource-body"
            className={styles.resourceBody}
            hidden={!directory}
          >
            <h3 className={layout.outlineTitle}>{t("teachingConsole.directory")}</h3>
            {!!snapshot?.decks.length && <div className={layout.lookup}>
            <label className={styles.search}>
              <input
                id="teaching-console-search"
                aria-label={zh ? "搜索页码或标题" : "Search page or title"}
                placeholder={zh ? "页码或标题" : "Page or title"}
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <Button
              variant="secondary"
              title={zh ? "定位当前页" : "Locate current slide"}
              aria-label={zh ? "定位当前页" : "Locate current slide"}
              onClick={() => {
                setSearch("");
                requestAnimationFrame(() => {
                  const slide = document.querySelector<HTMLElement>(
                    "[data-current-slide='true']",
                  );
                  const deck = slide?.closest("details");
                  if (deck) deck.open = true;
                  slide?.focus();
                });
              }}
            >
              <ToolIcon name="locate" />
            </Button>
            </div>}
            {!snapshot?.decks.length ? (
              isPrep ? null : <p>{zh ? "本堂未选课件，可在「课堂活动」中授课。" : "No deck selected. Open class activities to teach."}</p>
            ) : (
              snapshot.decks.map((base) => {
                const deck = deckLanguageContent(
                  { ...base, pages: base.pages ?? [] },
                  previewLanguages[base.deck_id] ??
                    base.primary_language ??
                    "zh-CN",
                );
                return (
                  <details open key={deck.deck_id}>
                    <summary title={deck.package.title}>
                      <span className={layout.directoryTitle}>
                        {deck.package.title}
                      </span>
                    </summary>
                    {workspaceMode === "class" && !completed &&
                    (shown?.deck_id !== deck.deck_id || current?.mode !== "slides") && (
                      <Button
                        variant="secondary"
                        disabled={
                          busy ||
                          !!pending ||
                          activityBusy ||
                          classSessionBusy ||
                          completed
                        }
                        onClick={() => {
                          const selection = prepared;
                          void execute({
                            kind: "control",
                            body: {
                              expected_revision: snapshot.public.revision,
                              mode: "slides",
                              position: {
                                deck_id: deck.deck_id,
                                slide_id:
                                  deck.slide_id ?? deck.package.slides[0]!.id,
                                step: deck.step ?? 0,
                                language:
                                  deck.display_language ??
                                  deck.primary_language ??
                                  "zh-CN",
                              },
                              activity_kind: null,
                            },
                          }).then((confirmed) => {
                            if (confirmed && alive.current)
                              setPrepared((value) =>
                                value === selection ? null : value,
                              );
                          });
                        }}
                      >
                        {zh ? "展示此课件" : "Present this deck"}
                      </Button>
                    )}
                    <ol>
                      {deck.package.slides.map((slide, index) => (
                        <li
                          key={slide.id}
                          hidden={
                            Boolean(search.trim()) &&
                            !`${index + 1} ${slide.title}`
                              .toLocaleLowerCase()
                              .includes(search.trim().toLocaleLowerCase())
                          }
                        >
                          <button
                            type="button"
                            title={`${index + 1}. ${slide.title}`}
                            data-current-slide={
                              previewDeck?.deck_id === deck.deck_id &&
                              previewDeck.slide_id === slide.id
                            }
                            aria-pressed={
                              previewDeck?.deck_id === deck.deck_id &&
                              previewDeck.slide_id === slide.id
                            }
                            onClick={() => {
                              setPrepared({
                                deckId: deck.deck_id,
                                slideId: slide.id,
                                step: 0,
                              });
                            }}
                          >
                            <span className={layout.thumbnail} aria-hidden="true">
                            {"thumbnail" in slide &&
                            typeof slide.thumbnail === "string" ? (
                              <SlideResource
                                courseId={courseId}
                                sessionId={classSessionId}
                                deckId={deck.deck_id}
                                source={slide.thumbnail}
                              />
                            ) : (
                              <SlideMiniature html={deck.package.html} id={slide.id} title={slide.title} />
                            )}
                            </span>
                            <span className={layout.directoryTitle}>
                              {index + 1}. {slide.title}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ol>
                  </details>
                );
              })
            )}
          </div>
        </aside>
        <div className={`${styles.center} ${layout.center}`} data-slides="true">
          {isPrep && (
            <dialog ref={deckDialog} className={layout.deckDialog} aria-labelledby="deck-dialog-title"
              onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
              <div className={layout.activityWindow}>
                <header>
                  <h2 id="deck-dialog-title">{deckLabel}</h2>
                  <Button variant="quiet" aria-label={zh ? "关闭" : "Close"} onClick={() => deckDialog.current?.close()}>×</Button>
                </header>
                <div className={layout.binding}>{deckSelection}</div>
                <footer>
                  {deckEditable && (
                    <Button variant="secondary" disabled={!preparationEditable} onClick={() => {
                      deckDialog.current?.close();
                      onImportDeck();
                    }}>{zh ? "导入课件" : "Import deck"}</Button>
                  )}
                  <Button onClick={() => deckDialog.current?.close()}>{zh ? "完成" : "Done"}</Button>
                </footer>
              </div>
            </dialog>
          )}
            <dialog ref={activityDialog} className={layout.activityDialog} aria-labelledby="class-activity-title"
              onCancel={event => {event.preventDefault(); setResourceTab("slides");}}
              onClick={event => {if(event.target===event.currentTarget) setResourceTab("slides");}}>
              <div className={layout.activityWindow}>
                <header>
                  <h2 id="class-activity-title">{isPrep ? zh ? "本堂活动" : "Lesson activities" : zh ? "课堂活动" : "Class activities"}</h2>
                  <Button variant="quiet" onClick={() => setResourceTab("slides")}>
                    {zh ? "关闭" : "Close"} ×
                  </Button>
                </header>
                <div className={layout.activityBody} data-preparing={isPrep}>
                  {isPrep && <div className={layout.activityList} ref={setActivityListTarget} />}
                  <div className={layout.activityContent}>{workbench}</div>
                </div>
              </div>
            </dialog>
          <div
            className={`${styles.slidesCenter} ${layout.slides}`}
          >
            <div className={layout.slideControlRow}>
              {resourceControls}
              {localView && (
                <span className={layout.previewLabel} role="status">
                  <ToolIcon name="eye" />
                  {zh ? "仅教师预览" : "Teacher preview"}
                </span>
              )}
              {isPrep && prepared && (
                <ToolDisclosure label={zh ? "预览选项" : "Preview options"}>
                  <Button variant="secondary" data-dismiss-tool onClick={() => setPrepared(null)}>
                    {zh ? "回到原页" : "Reset preview"}
                  </Button>
                  {!completed && (
                    <Button variant="secondary" disabled={blocked || !canPreviewInClass}
                      data-dismiss-tool onClick={onPreviewInClass}>
                      {zh ? "带此页进入上课预览" : "Preview this slide in class"}
                    </Button>
                  )}
                </ToolDisclosure>
              )}
              {chosenBase &&
                deckLanguages({
                  ...chosenBase,
                  pages: chosenBase.pages ?? [],
                }).length > 1 ? (
                  <label className={localStyles.languageControl}>
                    {workspaceMode === "prep" || prepared
                      ? locale === "zh-CN"
                        ? "预览语言"
                        : "Preview language"
                      : locale === "zh-CN"
                        ? "大屏语言"
                        : "Display language"}
                    <select
                      aria-label={
                        locale === "zh-CN" ? "课件语言" : "Deck language"
                      }
                      value={previewDeck?.language ?? chosenLanguage}
                      disabled={
                        busy ||
                        !!pending ||

                        activityBusy ||
                        completed
                      }
                      onChange={(event) => {
                        const language = event.target.value as DeckLanguage;
                        if (workspaceMode === "class" && !prepared && shown)
                          void control({
                            mode: "slides",
                            position: {
                              deck_id: shown.deck_id,
                              slide_id: shown.slide_id,
                              step: shown.step,
                              language,
                            },
                            activity_kind: null,
                          });
                        else
                          setPreviewLanguages((previous) => ({
                            ...previous,
                            [chosenBase.deck_id]: language,
                          }));
                      }}
                    >
                      {deckLanguages({
                        ...chosenBase,
                        pages: chosenBase.pages ?? [],
                      }).map((value) => (
                        <option key={value} value={value}>
                          {deckLanguageLabel(value)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              <div className={layout.slideNavigation}>
                {!isPrep && current?.mode === "slides" && shown && (
                  <Button variant="secondary" disabled={blocked}
                    title={zh ? "重新加载展示课件" : "Reload displayed deck"}
                    aria-label={zh ? "重新加载展示课件" : "Reload displayed deck"}
                    onClick={() => void control({ mode: "slides", position: null, activity_kind: null, reload: true })}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M20 5v6h-6M20 11a8 8 0 1 0-2 6" />
                    </svg>
                  </Button>
                )}
                {pager(localView)}
              </div>
            </div>
            <div
              data-stage={(preparedState ?? current)?.mode}
              className={`${styles.publicPreview} ${(preparedState ?? current)?.mode === "slides" ? localStyles.consolePreview : ""}`}
            >
              {workspaceMode === "prep" && !previewDeck ? (
                <div className={styles.prepEmpty}>
                  <h3>
                    {locale === "zh-CN"
                      ? "准备教学内容"
                      : "Prepare teaching content"}
                  </h3>
                  <p>
                    {locale === "zh-CN"
                      ? "点击左上角「选择课件」，或从「资源库」添加问卷或 Quiz，然后确认备课。"
                      : "Use Select decks in the toolbar, then choose a page to preview."}
                  </p>
                </div>
              ) : current ? (
                <TeachingConsolePublicStage
                  checkIn={checkIn}
                  state={preparedState ?? current}
                  assetLoader={assetLoader}
                  role="teacher"
                  localPreview={workspaceMode === "prep" || !!preparedState}
                  {...(keyboardNavigation ? { onPreviewKey: navigateKey } : {})}
                  {...(workspaceMode === "class" && !prepared
                    ? {
                        attachmentSource: {
                          kind: "class" as const,
                          accountId,
                          courseId,
                          classId: classSessionId,
                        },
                      }
                    : {})}
                  onMediaProgress={onMediaProgress}
                />
              ) : (
                <Notice>{t("teachingConsole.loading")}</Notice>
              )}
            </div>
            <div className={layout.slideFooter}>
              {prepared && !isPrep && (
                <div className={layout.previewActions}>
                  {!completed && (
                    <ToolDisclosure wide label={zh ? "对照大屏" : "Compare display"} onOpenChange={setComparing}>
                      {comparing && current && (
                        <TeachingConsolePublicStage
                          state={current}
                          checkIn={checkIn}
                          assetLoader={assetLoader}
                          role="teacher"
                          attachmentSource={{ kind: "class", accountId, courseId, classId: classSessionId }}
                          attachmentReadOnly
                        />
                      )}
                      {current?.mode === "slides" ? (
                        <>
                          <strong>{zh ? "控制当前大屏" : "Control the live display"}</strong>
                          {pager(false)}
                        </>
                      ) : (
                        <Button disabled={blocked || (!current?.deck_id && !chosen)} onClick={returnToSlides}>
                          {t("teachingConsole.return")}
                        </Button>
                      )}
                    </ToolDisclosure>
                  )}
                  <Button variant="secondary" onClick={() => setPrepared(null)}>
                    {zh ? "退出预览" : "Exit preview"}
                  </Button>
                  {!completed && (
                    <Button disabled={blocked} onClick={presentSelection}>
                      {zh ? "展示到大屏" : "Show on display"}
                    </Button>
                  )}
                </div>
              )}
              {!isPrep && !prepared && current?.mode !== "slides" && (
                <Button disabled={blocked || (!current?.deck_id && !chosen)} onClick={returnToSlides}>
                  {t("teachingConsole.return")}
                </Button>
              )}
            </div>
            {current?.mode === "slides" &&
            !preparedState &&
            workspaceMode === "class" ? (
              <TeacherVideoControls
                key={`${current.deck?.deck_id}:${current.deck?.slide_id}`}
                state={current}
                progress={mediaProgress}
                disabled={busy || !!pending || activityBusy || completed}
                onCommand={mediaCommand}
              />
            ) : null}
          </div>
        </div>
        <div className={layout.rightColumn}>
          {handRaise || current || discussion ? (
            <aside
              className={`${styles.classroomRail} ${railStyles.rail} ${layout.rail}`}
              data-teacher-classroom-rail
              hidden={workspaceMode !== "class"}
              aria-label={locale === "zh-CN" ? "课堂侧栏" : "Classroom sidebar"}
            >
              {current ? (
                <LiveDisplayPreview
                  state={current}
                  feedback={
                    previewFailure ? (
                      <div className={railStyles.previewFeedback} role="status">
                        <p>
                          {locale === "zh-CN"
                            ? "此处预览加载失败，请单独检查实际大屏。"
                            : "This preview failed to load. Check the actual display separately."}
                        </p>
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setPreviewFailure(null);
                            setPreviewReload((value) => value + 1);
                          }}
                        >
                          {locale === "zh-CN"
                            ? "重新加载此预览"
                            : "Reload this preview"}
                        </Button>
                      </div>
                    ) : null
                  }
                >
                  <TeachingConsolePublicStage
                    checkIn={checkIn}
                    state={current}
                    assetLoader={assetLoader}
                    key={previewReload}
                    onApplied={previewApplied}
                    role="display"
                    localPreview
                    attachmentSource={{
                      kind: "class",
                      accountId,
                      courseId,
                      classId: classSessionId,
                    }}
                    attachmentReadOnly
                  />
                </LiveDisplayPreview>
              ) : null}
              {handRaise ? (
                <div className={`${styles.handRail} ${railStyles.handRaise}`}>
                  {handRaise}
                </div>
              ) : null}
              {session.state === "active" && discussion ? (
                <div className={railStyles.discussionSlot} data-discussion-slot>
                  {discussion}
                </div>
              ) : null}
            </aside>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function LiveDisplayPreview({
  state,
  children,
  feedback,
}: {
  state: TeachingConsolePublicState;
  children: ReactNode;
  feedback?: ReactNode;
}) {
  const { locale } = useI18n();
  const viewport = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setScale(entry!.contentRect.width / 1280),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const title =
    state.mode === "slides"
      ? state.deck?.package.slides.find(
          (slide) => slide.id === state.deck?.slide_id,
        )?.title
      : state.activity?.kind === "networking"
        ? "Speed Networking"
        : state.activity?.kind === "quiz"
          ? state.activity.snapshot.title[locale]
          : state.activity?.snapshot.title;
  return (
    <TeacherPanel
      panel="preview"
      title={locale === "zh-CN" ? "大屏预览" : "Display preview"}
      summary={
        title ?? (locale === "zh-CN" ? "等待展示" : "Waiting for content")
      }
    >
      <div
        ref={viewport}
        className={styles.liveDisplayViewport}
        aria-hidden="true"
        inert
      >
        <div
          className={styles.liveDisplayCanvas}
          style={{ transform: `scale(${scale})` }}
        >
          {children}
        </div>
      </div>
      {feedback}
    </TeacherPanel>
  );
}

function SlideMiniature({ html, id, title }: { html: string; id: string; title: string }) {
  // Read only text from the synthetic HTML deck. Never mount deck markup in the toolbar.
  const lines = useMemo(() => {
    const template = document.createElement("template");
    template.innerHTML = html;
    const page = template.content.querySelector('[data-slide-id="' + CSS.escape(id) + '"]');
    return [page?.querySelector("small")?.textContent, page?.querySelector("p")?.textContent,
      page?.querySelector("small:last-child")?.textContent];
  }, [html, id]);
  return (
    <svg viewBox="0 0 800 450" focusable="false" fill="#173d31">
      <rect width="800" height="450" fill="#f3f5ec" />
      <text x="56" y="96" fontSize="16">{lines[0]}</text>
      <rect x="56" y="129" width="70" height="5" fill="#f29b67" />
      <text x="56" y="221" fontWeight="700" fontSize="40">{title}</text>
      <text x="56" y="302" fontSize="19">{lines[1]}</text>
      <text x="56" y="359" fontSize="16">{lines[2]}</text>
    </svg>
  );
}
