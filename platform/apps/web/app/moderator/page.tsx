import { AppShell } from "../_components/ui";
import {
  SessionProvider,
  SessionPanel,
  AuthenticatedSession,
} from "../_components/auth";
import { syntheticSignInEnabled } from "../_components/auth/build-time-gate";
import { ModeratorWorkspace } from "./workspace";
export const metadata = { title: "Moderator | PULSE" };
export default function ModeratorPage() {
  return (
    <AppShell role="moderator">
      <SessionProvider syntheticSignInEnabled={syntheticSignInEnabled}>
        <SessionPanel hideWhenSignedIn heading="Moderator" />
        <AuthenticatedSession>
          <ModeratorWorkspace />
        </AuthenticatedSession>
      </SessionProvider>
    </AppShell>
  );
}
