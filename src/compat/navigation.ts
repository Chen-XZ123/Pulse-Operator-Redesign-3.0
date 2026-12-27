import { useSyncExternalStore } from "react";
function subscribe(callback: () => void) {
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}
export function usePathname() {
  return useSyncExternalStore(subscribe, () => location.pathname);
}
export function useSearchParams() {
  return new URLSearchParams(
    useSyncExternalStore(subscribe, () => location.search),
  );
}
export function useRouter() {
  return {
    push: (url: string) => location.assign(url),
    replace: (url: string) => location.replace(url),
    back: () => history.back(),
    refresh: () => location.reload(),
  };
}
export function redirect(url: string): never {
  location.replace(url);
  throw new Error("Navigation");
}
