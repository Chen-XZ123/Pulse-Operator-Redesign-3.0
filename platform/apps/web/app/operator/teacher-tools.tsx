"use client";

import { useEffect, useRef, type ReactNode } from "react";
import style from "./teacher-tools.module.css";

const icons = {
  directory: "M4 4h16v16H4z M9 4v16 M12 9h5m-5 4h5",
  attendance: "M14 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M15 10l2 2 5-5",
  display: "M3 4h18v13H3z M12 17v4 M8 21h8",
  left: "m15 6-6 6 6 6",
  right: "m9 6 6 6-6 6",
  locate: "M12 2v5m0 10v5M2 12h5m10 0h5 M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0",
  library: "M4 4v16M8 4v16M12 5v15M16 4l4 15",
  lock: "M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3",
  eye: "M2 12Q12 -3 22 12Q12 27 2 12 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
};

export function ToolIcon({ name }: { name: keyof typeof icons }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={icons[name]} />
    </svg>
  );
}

// Keep changes and pending requests mounted when a disclosure closes.
export function ToolDisclosure({
  label, children, align = "end", active, wide, onOpenChange,
}: {
  label: ReactNode;
  children: ReactNode;
  align?: "start" | "end";
  active?: boolean;
  wide?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const dismiss = (event: Event) => {
      const panel = ref.current;
      if (panel?.open && event.target instanceof Node && !panel.contains(event.target))
        panel.open = false;
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, []);
  return (
    <details ref={ref} className={style.disclosure} data-active={active}
      onToggle={(event) => onOpenChange?.(event.currentTarget.open)}
      onKeyDown={(event) => {
        if (event.defaultPrevented || event.key !== "Escape" || !event.currentTarget.open ||
          (event.target instanceof Element && event.target.closest("dialog"))) return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }}
    >
      <summary>{label}</summary>
      <div className={style.options} data-align={align} data-wide={wide}
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("[data-dismiss-tool]") && ref.current) {
            ref.current.open = false;
            ref.current.querySelector("summary")?.focus({ preventScroll: true });
          }
        }}
      >
        {children}
      </div>
    </details>
  );
}
