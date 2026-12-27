import type { Metadata } from "next";

import {
  AuthenticatedSession,
  SessionPanel,
  SessionProvider,
} from "../_components/auth";
import { syntheticSignInEnabled } from "../_components/auth/build-time-gate";
import { AppShell } from "../_components/ui";
import { UnsignedOperatorHeader } from "./unsigned-header";
import { OperatorWorkspace } from "./operator-workspace";

export const metadata: Metadata = {
  title: "Operator | Classroom Tool",
};

export default function OperatorPage() {
  return (
    <AppShell role="operator">
      <SessionProvider syntheticSignInEnabled={syntheticSignInEnabled}>
        <UnsignedOperatorHeader />
        <SessionPanel hideWhenSignedIn />
        <AuthenticatedSession>
          <OperatorWorkspace />
        </AuthenticatedSession>
      </SessionProvider>
    </AppShell>
  );
}
