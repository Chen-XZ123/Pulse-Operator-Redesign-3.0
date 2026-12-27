import type { Metadata } from "next";

import { DisplayWorkspace } from "./display-workspace";

export const metadata: Metadata = {
  title: "Classroom Display | Classroom Tool",
};

export default function DisplayPage() {
  return <DisplayWorkspace />;
}
