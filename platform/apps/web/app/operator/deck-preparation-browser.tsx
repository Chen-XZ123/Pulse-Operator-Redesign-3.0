"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { TeachingConsolePublicState } from "@classroom-tool/api-client";
import type { TeachingConsoleAssetLoader } from "../../lib/teaching-console/assets";
import { TeachingConsolePublicStage } from "../_components/teaching-console/public-stage";
import { useI18n } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";
import { SlideResource } from "./slide-resource";
import styles from "./deck-preparation-browser.module.css";

export function DeckPreparationBrowser({
  state,
  versionId,
  assetLoader,
  onPosition,
  notes,
  dirty,
}: {
  state: TeachingConsolePublicState;
  versionId: string;
  assetLoader: TeachingConsoleAssetLoader;
  onPosition: (slideId: string, step: number) => boolean;
  notes: ReactNode;
  dirty: boolean;
}) {
  const { locale } = useI18n(),
    zh = locale === "zh-CN";
  const root = useRef<HTMLDivElement>(null),
    directoryRef = useRef<HTMLElement>(null),
    readingRef = useRef<HTMLDivElement>(null);
  const [directory, setDirectory] = useState(true),
    [reading, setReading] = useState(false),
    [notesOpen, setNotesOpen] = useState(true);
  useEffect(() => {
    const compact = window.matchMedia(
      "(max-width: 700px), (max-height: 540px) and (pointer: coarse)",
    );
    if (compact.matches) setDirectory(false);
  }, []);
  const [search, setSearch] = useState(""),
    [reload, setReload] = useState(0),
    [fullscreen, setFullscreen] = useState(false),
    [fullscreenFailed, setFullscreenFailed] = useState(false);
  const deck = state.deck!;
  const slides = deck.package.slides;
  const index = slides.findIndex((slide) => slide.id === deck.slide_id);
  const [pageInput, setPageInput] = useState(String(index + 1));
  useEffect(() => setPageInput(String(index + 1)), [index]);
  const thumbnailLoader = useCallback(
    (assetId: string, signal: AbortSignal) =>
      assetLoader(deck.deck_id, assetId, signal, () => {}),
    [assetLoader, deck.deck_id],
  );
  function navigate(nextIndex: number, step = 0, scroll = true) {
    const slide = slides[nextIndex];
    if (!slide || !onPosition(slide.id, step)) return;
    if (reading && scroll)
      readingRef.current
        ?.querySelector<HTMLElement>(`[data-reading-page="${nextIndex}"]`)
        ?.scrollIntoView({ block: "start" });
    if (window.matchMedia("(max-width: 700px)").matches) setDirectory(false);
  }
  function move(direction: number) {
    const slide = slides[index]!;
    if (!reading && direction < 0 && deck.step > 0)
      navigate(index, deck.step - 1);
    else if (!reading && direction > 0 && deck.step < slide.steps)
      navigate(index, deck.step + 1);
    else navigate(index + direction);
  }
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement === root.current)
        await document.exitFullscreen();
      else {
        setDirectory(false);
        setNotesOpen(false);
        await root.current?.requestFullscreen();
      }
      setFullscreenFailed(false);
    } catch {
      setFullscreenFailed(true);
    }
  }
  useEffect(() => {
    const changed = () =>
      setFullscreen(document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  function previewKey(key: string) {
    if (["ArrowRight", "PageDown"].includes(key)) move(1);
    else if (["ArrowLeft", "PageUp"].includes(key)) move(-1);
    else if (key === "Home" || key === "End")
      navigate(key === "Home" ? 0 : slides.length - 1);
    else if (key.toLowerCase() === "f") void toggleFullscreen();
    else if (key.toLowerCase() === "r") setReading((value) => !value);
  }
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        (event.target instanceof Element &&
          event.target.closest(
            "input,textarea,select,[contenteditable=true],button,summary",
          ))
      )
        return;
      const direction = ["ArrowRight", "PageDown"].includes(event.key)
        ? 1
        : ["ArrowLeft", "PageUp"].includes(event.key)
          ? -1
          : 0;
      if (direction) {
        event.preventDefault();
        move(direction);
      } else if (event.key === "Home" || event.key === "End") {
        event.preventDefault();
        navigate(event.key === "Home" ? 0 : slides.length - 1);
      } else if (event.key.toLowerCase() === "f") {
        event.preventDefault();
        void toggleFullscreen();
      } else if (event.key.toLowerCase() === "r") {
        event.preventDefault();
        setReading((value) => !value);
      }
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  });
  // Continuous reading follows the page nearest the viewport centre. Never discard an editing draft on scroll.
  useEffect(() => {
    const viewport = readingRef.current;
    if (!reading || !viewport || dirty) return;
    let timer: ReturnType<typeof setTimeout>;
    const track = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const bounds = viewport.getBoundingClientRect();
        const pages = [
          ...viewport.querySelectorAll<HTMLElement>("[data-reading-page]"),
        ];
        const target = pages.find((page) => {
          const box = page.getBoundingClientRect();
          return (
            box.top <= bounds.top + bounds.height / 2 &&
            box.bottom > bounds.top + bounds.height / 2
          );
        });
        if (target) {
          const page = slides[Number(target.dataset.readingPage)];
          if (page && page.id !== deck.slide_id)
            onPosition(page.id, page.steps);
        }
      }, 120);
    };
    viewport.addEventListener("scroll", track, { passive: true });
    return () => {
      clearTimeout(timer);
      viewport.removeEventListener("scroll", track);
    };
  }, [reading, dirty, slides, deck.slide_id, onPosition]);
  useEffect(() => {
    if (!reading) return;
    readingRef.current
      ?.querySelector<HTMLElement>(`[data-reading-page="${index}"]`)
      ?.scrollIntoView({ block: "start" });
  }, [reading]);
  const locate = () => {
    setSearch("");
    setDirectory(true);
    requestAnimationFrame(() =>
      directoryRef.current
        ?.querySelector<HTMLButtonElement>('[aria-current="page"]')
        ?.focus({ preventScroll: false }),
    );
  };
  return (
    <div
      ref={root}
      className={styles.browser}
      data-directory={directory}
      data-reading={reading}
    >
      <nav
        className={styles.toolbar}
        aria-label={zh ? "备课阅读控制" : "Preparation controls"}
      >
        <Button
          variant="secondary"
          aria-expanded={directory}
          aria-controls="preparation-directory"
          onClick={() => setDirectory((value) => !value)}
        >
          {zh ? (directory ? "收起目录" : "展开目录") : "Contents"}
        </Button>
        <Button
          variant="secondary"
          disabled={index === 0 && (reading || deck.step === 0)}
          onClick={() => move(-1)}
        >
          {zh ? "上一页 / 步" : "Previous"}
        </Button>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            navigate(Number(pageInput) - 1);
          }}
        >
          <label>
            {zh ? "页码" : "Page"}
            <input
              aria-label={zh ? "跳转页码" : "Go to page"}
              type="number"
              min={1}
              max={slides.length}
              value={pageInput}
              onChange={(event) => setPageInput(event.target.value)}
            />
          </label>
          <span>/ {slides.length}</span>
          <Button type="submit" variant="quiet">
            {zh ? "跳转" : "Go"}
          </Button>
        </form>
        <Button
          variant="secondary"
          disabled={
            index === slides.length - 1 &&
            (reading || deck.step === slides[index]!.steps)
          }
          onClick={() => move(1)}
        >
          {zh ? "下一页 / 步" : "Next"}
        </Button>
        <Button
          variant="secondary"
          aria-pressed={reading}
          onClick={() => setReading((value) => !value)}
        >
          {zh
            ? reading
              ? "切换演示视图"
              : "连续阅读"
            : reading
              ? "Presentation view"
              : "Continuous reading"}
        </Button>
        <Button variant="quiet" onClick={() => setReload((value) => value + 1)}>
          {zh ? "重新加载课件" : "Reload preview"}
        </Button>
        <Button
          variant="quiet"
          aria-pressed={fullscreen}
          onClick={() => void toggleFullscreen()}
        >
          {zh
            ? fullscreen
              ? "退出全屏"
              : "全屏"
            : fullscreen
              ? "Exit fullscreen"
              : "Fullscreen"}
        </Button>
        <Button
          variant="quiet"
          aria-expanded={notesOpen}
          aria-controls="preparation-notes"
          onClick={() => setNotesOpen((value) => !value)}
        >
          {zh ? (notesOpen ? "隐藏教师备注" : "显示教师备注") : "Speaker notes"}
        </Button>
      </nav>
      {fullscreenFailed ? (
        <Notice tone="warning">
          {zh
            ? "浏览器未允许全屏，可以继续在此窗口阅读。"
            : "Fullscreen is unavailable. Continue reading in this window."}
        </Notice>
      ) : null}
      <div className={styles.layout}>
        <aside
          ref={directoryRef}
          id="preparation-directory"
          className={styles.directory}
          hidden={!directory}
          aria-label={zh ? "课件缩略图目录" : "Slide thumbnails"}
        >
          <div className={styles.search}>
            <label>
              {zh ? "搜索页码或标题" : "Search page or title"}
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <Button variant="quiet" onClick={locate}>
              {zh ? "定位当前页" : "Locate current page"}
            </Button>
          </div>
          <ol>
            {slides.map((slide, slideIndex) => {
              const visible =
                !search.trim() ||
                `${slideIndex + 1} ${slide.title}`
                  .toLocaleLowerCase()
                  .includes(search.trim().toLocaleLowerCase());
              return (
                <li key={slide.id} hidden={!visible}>
                  <button
                    type="button"
                    aria-current={
                      slide.id === deck.slide_id ? "page" : undefined
                    }
                    onClick={() => navigate(slideIndex)}
                  >
                    {"thumbnail" in slide &&
                    typeof slide.thumbnail === "string" ? (
                      <SlideResource
                        courseId=""
                        sessionId=""
                        deckId={deck.deck_id}
                        source={slide.thumbnail}
                        assetLoader={thumbnailLoader}
                      />
                    ) : (
                      <span
                        className={styles.pagePlaceholder}
                        aria-hidden="true"
                      >
                        {slideIndex + 1}
                      </span>
                    )}
                    <span>
                      {slideIndex + 1}. {slide.title}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </aside>
        <div className={styles.content}>
          {reading ? (
            <div
              ref={readingRef}
              className={styles.reading}
              aria-label={zh ? "连续阅读课件" : "Read all slides"}
            >
              {slides.map((slide, slideIndex) => (
                <div
                  key={slide.id}
                  data-reading-page={slideIndex}
                  className={styles.readingPage}
                >
                  <h3>
                    {slideIndex + 1}. {slide.title}
                  </h3>
                  <LazyReadingSlide
                    state={{
                      ...state,
                      deck: { ...deck, slide_id: slide.id, step: slide.steps },
                    }}
                    assetLoader={assetLoader}
                    generation={`${versionId}:${reload}`}
                    onPreviewKey={previewKey}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className={styles.preview}>
              <TeachingConsolePublicStage
                key={`${versionId}:${reload}`}
                state={state}
                assetLoader={assetLoader}
                role="teacher"
                localPreview
                onPreviewKey={previewKey}
              />
            </div>
          )}
          <section
            id="preparation-notes"
            hidden={!notesOpen}
            className={styles.notes}
            aria-label={
              zh ? "当前页教师备注与摘要" : "Current page notes and summary"
            }
          >
            <h3>
              {index + 1}. {slides[index]?.title}
            </h3>
            {notes}
          </section>
        </div>
      </div>
    </div>
  );
}

function LazyReadingSlide({
  state,
  assetLoader,
  generation,
  onPreviewKey,
}: {
  state: TeachingConsolePublicState;
  assetLoader: TeachingConsoleAssetLoader;
  generation: string;
  onPreviewKey: (key: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null),
    [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => setVisible(entries.some((entry) => entry.isIntersecting)),
      { rootMargin: "400px" },
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className={styles.readingFrame}>
      {visible ? (
        <TeachingConsolePublicStage
          key={generation}
          state={state}
          assetLoader={assetLoader}
          role="teacher"
          localPreview
          onPreviewKey={onPreviewKey}
        />
      ) : null}
    </div>
  );
}
