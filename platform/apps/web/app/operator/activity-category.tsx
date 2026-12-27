"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Selection reveals a category; folding it remains a teacher-only preference. */
export function ActivityCategory({
  title,
  count,
  revealKey,
  className,
  children,
}: {
  title: string;
  count: number;
  revealKey?: string | undefined;
  className?: string | undefined;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(Boolean(revealKey));
  useEffect(() => {
    if (revealKey) setOpen(true);
  }, [revealKey]);
  return (
    <details
      className={className}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <span>{title}</span> <span>{count}</span>
      </summary>
      {children}
    </details>
  );
}
