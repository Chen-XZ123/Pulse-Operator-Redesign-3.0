const appEnvironment =
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_APP_ENVIRONMENT?.trim();

export const syntheticSignInEnabled =
  (appEnvironment === "development" || appEnvironment === "test") &&
  process.env.NEXT_PUBLIC_CLASSROOM_TOOL_SYNTHETIC_AUTH_ENABLED === "true";
