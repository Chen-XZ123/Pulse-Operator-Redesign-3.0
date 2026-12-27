import type { TeachingConsoleResourcePackage } from "@classroom-tool/api-client";
export type TeachingConsoleAssetLoader = (
  deckId: string,
  assetId: string,
  signal: AbortSignal,
  onProgress: () => void,
) => Promise<Blob>;
/** A deck-scoped private cache. Revocation/unmount aborts pending reads and releases every cached resource. */
export class TeachingConsoleAssetCache {
  private readonly urls = new Map<string, Blob>();
  private readonly pending = new Map<string, Promise<Blob>>();
  private readonly requests = new Map<string, AbortController>();
  private retained = new Set<string>();
  private preloadQueue: string[] = [];
  private preloadRunning = false;
  private currentIds = new Set<string>();
  private abort = new AbortController();
  private disposed = false;
  constructor(
    private readonly deckId: string,
    private readonly manifest: TeachingConsoleResourcePackage,
    private readonly load: TeachingConsoleAssetLoader,
    private readonly maxBytes = 96 * 1024 * 1024,
  ) {}
  async forSlide(slideId: string): Promise<Record<string, Blob>> {
    const ids =
      this.manifest.slides.find((slide) => slide.id === slideId)?.asset_ids ??
      [];
    // Current page is never held behind speculative work.
    const assets: Record<string, Blob> = {};
    for (let offset = 0; offset < ids.length; offset += 2)
      await Promise.all(
        ids.slice(offset, offset + 2).map(async (id) => {
          assets[id] = await this.resource(id);
        }),
      );
    this.trim(new Set(ids));
    return assets;
  }
  /** Student ±radius and teacher ±1, deduplicated. Videos/audio are always demand-loaded. */
  prefetchWindow(
    studentSlide: string,
    teacherSlide?: string,
    radius = 2,
  ): void {
    const slides = this.manifest.slides;
    const pages = new Set<number>();
    const add = (id: string | undefined, distance: number) => {
      const index = slides.findIndex((slide) => slide.id === id);
      if (index < 0) return;
      for (
        let i = Math.max(0, index - distance);
        i <= Math.min(slides.length - 1, index + distance);
        i++
      )
        pages.add(i);
    };
    add(studentSlide, Math.max(0, Math.min(5, Math.floor(radius))));
    add(teacherSlide, 1);
    const current = new Set(
      slides.find((slide) => slide.id === studentSlide)?.asset_ids ?? [],
    );
    this.currentIds = current;
    this.retained = new Set(current);
    let budget = [...current].reduce(
      (sum, id) =>
        sum + (this.manifest.assets.find((a) => a.id === id)?.size ?? 0),
      0,
    );
    const queue: string[] = [];
    for (const page of pages)
      for (const id of slides[page]!.asset_ids) {
        if (this.retained.has(id)) continue;
        const asset = this.manifest.assets.find((a) => a.id === id);
        if (
          !asset ||
          /^(video|audio)\//.test(asset.media_type) ||
          budget + asset.size > this.maxBytes
        )
          continue;
        budget += asset.size;
        this.retained.add(id);
        queue.push(id);
      }
    for (const [id, request] of this.requests)
      if (!this.retained.has(id)) request.abort();
    this.trim(current);
    // One speculative worker across successive window changes.
    this.preloadQueue = queue;
    if (this.preloadRunning) return;
    this.preloadRunning = true;
    void (async () => {
      try {
        while (this.preloadQueue.length && !this.disposed) {
          const id = this.preloadQueue.shift()!;
          try {
            await this.resource(id);
          } catch {
            /* A failed prefetch cannot blank the current page. */
          }
          this.trim(this.currentIds);
        }
      } finally {
        this.preloadRunning = false;
      }
    })();
  }

  private trim(protectedIds: Set<string>) {
    let bytes = [...this.urls.values()].reduce(
      (sum, blob) => sum + blob.size,
      0,
    );
    for (const [id, blob] of this.urls) {
      if (protectedIds.has(id)) continue;
      if (
        (this.retained.size > 0 && !this.retained.has(id)) ||
        bytes > this.maxBytes
      ) {
        this.urls.delete(id);
        bytes -= blob.size;
      }
    }
  }
  async resource(id: string): Promise<Blob> {
    if (this.disposed) throw new Error("deck_unmounted");
    const url = this.urls.get(id);
    if (url) {
      this.urls.delete(id);
      this.urls.set(id, url);
      return url;
    }
    const active = this.pending.get(id);
    if (active) return active;
    const metadata = this.manifest.assets.find((asset) => asset.id === id);
    if (!metadata) throw new Error("deck_asset_missing");
    const requestAbort = new AbortController();
    this.requests.set(id, requestAbort);
    const owner = this.abort;
    const abort = () => requestAbort.abort(owner.signal.reason);
    owner.signal.addEventListener("abort", abort, { once: true });
    let timer: ReturnType<typeof setTimeout>;
    const progress = () => {
      if (requestAbort.signal.aborted) return;
      clearTimeout(timer);
      timer = setTimeout(
        () =>
          requestAbort.abort(
            new DOMException("Deck asset read stalled", "TimeoutError"),
          ),
        30000,
      );
    };
    const deadline = new Promise<never>((_resolve, reject) => {
      requestAbort.signal.addEventListener(
        "abort",
        () => reject(requestAbort.signal.reason),
        { once: true },
      );
      progress();
    });
    // A stalled fetch must leave the pending map so the player's bounded retry
    // can issue a fresh request. A late response from it must never enter this cache.
    const loading = Promise.resolve()
      .then(() => {
        requestAbort.signal.throwIfAborted();
        return this.load(this.deckId, id, requestAbort.signal, progress);
      })
      .then(async (blob) => {
        requestAbort.signal.throwIfAborted();
        clearTimeout(timer);
        if (blob.size !== metadata.size || blob.type !== metadata.media_type)
          throw new Error("deck_asset_invalid");
        const digest = [
          ...new Uint8Array(
            await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()),
          ),
        ]
          .map((byte) => byte.toString(16).padStart(2, "0"))
          .join("");
        requestAbort.signal.throwIfAborted();
        if (digest !== id) throw new Error("deck_asset_invalid");
        this.urls.set(id, blob);
        return blob;
      });
    const request = Promise.race([loading, deadline]).finally(() => {
      clearTimeout(timer);
      owner.signal.removeEventListener("abort", abort);
      if (this.pending.get(id) === request) this.pending.delete(id);
      if (this.requests.get(id) === requestAbort) this.requests.delete(id);
    });
    this.pending.set(id, request);
    return request;
  }
  /** Stop a hidden player's unfinished reads, retaining only verified resources. */
  cancelPending() {
    this.preloadQueue = [];
    this.requests.clear();
    this.abort.abort();
    this.abort = new AbortController();
    this.pending.clear();
  }
  dispose() {
    this.disposed = true;
    this.cancelPending();
    this.urls.clear();
  }
}
