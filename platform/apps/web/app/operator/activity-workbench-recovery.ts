import type { WorkbenchCommand } from "./activity-workbench-command";
import { RecoveryStorageUnavailableError } from "../_components/auth/session-client";

export function persistWorkbenchPhase(
  storageKey: string,
  command: WorkbenchCommand | null,
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">,
) {
  try {
    const target = storage ?? sessionStorage;
    if (command) {
      const payload = JSON.stringify(command);
      target.setItem(storageKey, payload);
      if (target.getItem(storageKey) !== payload)
        throw new Error("Record not retained");
    } else {
      target.removeItem(storageKey);
      if (target.getItem(storageKey) !== null)
        throw new Error("Record not cleared");
    }
  } catch {
    throw new RecoveryStorageUnavailableError(storageKey);
  }
}

/** Never send an unretained phase. A failed transition keeps the confirmed next phase in memory. */
export async function runWorkbenchPhases(
  initial: WorkbenchCommand,
  owner: {
    persist: (command: WorkbenchCommand | null) => void;
    pending: (command: WorkbenchCommand | null) => void;
    advance: (command: WorkbenchCommand) => Promise<WorkbenchCommand | null>;
    active: () => boolean;
  },
) {
  let command: WorkbenchCommand | null = initial;
  while (command && owner.active()) {
    owner.pending(command);
    owner.persist(command);
    const next = await owner.advance(command);
    if (next) owner.pending(next);
    owner.persist(next);
    if (!next) owner.pending(null);
    command = next;
  }
}
