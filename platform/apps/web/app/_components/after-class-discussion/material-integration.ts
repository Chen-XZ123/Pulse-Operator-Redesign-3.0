"use client";
import {
  MaterialReferencePicker,
  MaterialReferenceLinks,
  MaterialPublicationManager,
} from "../discussion-materials";
import type { DiscussionMaterialSlots } from "./material-slots";
export const discussionMaterialSlots: DiscussionMaterialSlots = {
  Picker: MaterialReferencePicker,
  Links: MaterialReferenceLinks,
  Manager: MaterialPublicationManager,
};
