import type { NetworkingCommand } from "@classroom-tool/api-client/networking-student";

type Intent = { payload: NetworkingCommand; key: string };
type Journal = { current: Intent | undefined };
// Private intent lives only in this tab and this exact lease. SPA route changes
// may unmount the view, but session invalidation always erases the payload.
const journals = new WeakMap<AbortSignal, Journal>();
export function networkingIntent(signal?: AbortSignal): Journal {
  if (!signal || signal.aborted) return { current: undefined };
  const existing = journals.get(signal);
  if (existing) return existing;
  let intent: Intent | undefined;
  const warn = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = "";
  };
  const journal: Journal = {
    get current() {
      return intent;
    },
    set current(value) {
      intent = signal.aborted ? undefined : value;
      if (typeof window !== "undefined") {
        window.removeEventListener("beforeunload", warn);
        if (intent) window.addEventListener("beforeunload", warn);
      }
    },
  };
  journals.set(signal, journal);
  signal.addEventListener(
    "abort",
    () => {
      journal.current = undefined;
      journals.delete(signal);
    },
    { once: true },
  );
  return journal;
}
