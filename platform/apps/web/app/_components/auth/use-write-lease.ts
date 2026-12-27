"use client";
import { createContext, useContext, useRef } from "react";
import type { SessionWriteLease } from "./write-lease";
export const SessionWriteLeaseContext = createContext<
  SessionWriteLease | undefined
>(undefined);
/** A mounted view never adopts another session's authority. Its owner must remount it. */
export function useSessionWriteLease() {
  const owned = useContext(SessionWriteLeaseContext);
  const lease = useRef(owned);
  if (!lease.current) lease.current = owned;
  return lease.current;
}
