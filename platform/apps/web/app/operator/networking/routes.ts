export type NetworkingTab = "overview" | "connections" | "log";
export function networkingTab(url: URL): NetworkingTab {
  const tab = url.searchParams.get("tab");
  return tab === "connections" || tab === "log" ? tab : "overview";
}
export function networkingHref(url: URL, tab?: NetworkingTab) {
  const next = new URL(url);
  if (tab) {
    next.searchParams.set("section", "networking");
    next.searchParams.set("tab", tab);
  } else {
    next.searchParams.set("section", "long-term-activities");
    next.searchParams.delete("tab");
  }
  return next.pathname + next.search + next.hash;
}
