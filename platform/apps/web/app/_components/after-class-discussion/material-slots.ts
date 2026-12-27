import type { ComponentType } from "react";
import type { DiscussionRouteTarget } from "./routes";
import type {
  MaterialReferenceInput,
  MaterialReferenceView,
} from "@classroom-tool/api-client";
export type {
  MaterialLocator,
  MaterialReferenceInput,
  MaterialReferenceView,
} from "@classroom-tool/api-client";
/** Strip read-only labels and availability before submitting references. */
export function referenceInputs(
  values: MaterialReferenceInput[],
): MaterialReferenceInput[] {
  return values.map(({ publication_id, locator }) => ({
    publication_id,
    locator:
      locator.kind === "deck_page"
        ? { kind: "deck_page", slide_id: locator.slide_id }
        : locator.kind === "question"
          ? { kind: "question", question_id: locator.question_id }
          : { kind: "whole" },
  }));
}
export interface DiscussionMaterialSlots {
  Picker?: ComponentType<{
    activityId: string;
    value: MaterialReferenceInput[];
    onChange: (value: MaterialReferenceInput[]) => void;
    disabled: boolean;
  }>;
  Links?: ComponentType<{
    activityId: string;
    references: MaterialReferenceView[];
    origin: DiscussionRouteTarget;
  }>;
  Manager?: ComponentType<{ activityId: string }>;
}
