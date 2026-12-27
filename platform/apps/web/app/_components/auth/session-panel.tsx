"use client";
import {
  sessionWriteLeaseFor,
  invalidateSessionWriteLease,
} from "./write-lease";
import { SessionWriteLeaseContext } from "./use-write-lease";
import { useSessionWriteLease } from "./use-write-lease";

import {
  Fragment,
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useId,
  type FormEvent,
  type ReactNode,
} from "react";

import {
  ApiClientError,
  type AuthenticationMethod,
  type SessionView,
} from "@classroom-tool/api-client";

import { useI18n } from "../i18n";
import type { MessageKey } from "../i18n/messages";
import { Button, Notice } from "../ui";
import {
  subscribeAnonymousInvalidation,
  subscribeVerifiedAnonymousSession,
  afterSessionBoundary,
} from "../../../lib/anonymous/session-vault";
import {
  notifySessionBoundary,
  subscribeSessionRecheck,
} from "./session-boundary";
import {
  loadCurrentSession,
  signInWithSyntheticIdentity,
  signOutCurrentSession,
  loadAuthenticationMethod,
  loadPasswordChangeStatus,
  signInWithPassword,
  recoverPasswordSignIn,
  setInitialPersonalPassword,
  loadInitialPasswordWriteContext,
  changePersonalPassword,
  signInWithSchoolIdentity,
} from "./session-client";
import {
  PasswordSignInError,
  needsPasswordSessionRecovery,
  passwordSignInMessage,
} from "./password-sign-in-error";
import {
  iaaaErrorMessageKey,
  hasPasswordAuthentication,
  schoolAuthentication,
  canChangePersonalPassword,
} from "./school-auth";
import styles from "./session-panel.module.css";
import signOutStyles from "./session-sign-out.module.css";

type SessionState =
  | { readonly status: "loading" }
  | { readonly status: "signed-out"; readonly expired?: boolean }
  | { readonly status: "password-change" }
  | { readonly status: "password-updated" }
  | {
      readonly status: "signed-in";
      readonly session: SessionView;
      readonly signOutPending: boolean;
      readonly signOutErrorKey?: MessageKey;
    }
  | {
      readonly status: "signing-in";
      readonly method: "password" | "iaaa" | "synthetic";
    }
  | {
      readonly status: "error";
      readonly messageKey: MessageKey;
      readonly passwordFeedback?: boolean;
      readonly passwordRecovery?: boolean;
      readonly retryUntil?: number;
    };

type SessionContextValue = {
  readonly signIn: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  readonly signOut: () => Promise<void>;
  readonly schoolSignIn: () => Promise<void>;
  readonly recoverSignIn: () => Promise<void>;
  readonly state: SessionState;
  readonly recoveryGeneration: number;
  readonly syntheticSignInEnabled: boolean;
  readonly authenticationMethod: AuthenticationMethod["method"];
  readonly authentication: AuthenticationMethod;
  readonly schoolErrorKey: MessageKey | undefined;
  readonly passwordChanged: () => void;
};

const SessionContext = createContext<SessionContextValue | undefined>(
  undefined,
);

export function SessionProvider({
  children,
  syntheticSignInEnabled,
}: {
  readonly children: ReactNode;
  readonly syntheticSignInEnabled: boolean;
}) {
  const [state, setState] = useState<SessionState>({ status: "loading" });
  const stateRef = useRef(state);
  stateRef.current = state;
  const authGeneration = useRef(0);
  const [recoveryGeneration, setRecoveryGeneration] = useState(0);
  const [authentication, setAuthentication] = useState<AuthenticationMethod>({
    method: "disabled",
  });
  const authenticationMethod = authentication.method;
  const [schoolErrorKey, setSchoolErrorKey] = useState<MessageKey>();

  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("auth_error")) return;
    const errors = url.searchParams.getAll("auth_error");
    setSchoolErrorKey(
      iaaaErrorMessageKey(errors.length === 1 ? errors[0] : undefined),
    );
    url.searchParams.delete("auth_error");
    window.history.replaceState(window.history.state, "", url);
  }, []);

  useEffect(() => {
    let active = true;
    const generation = authGeneration.current;
    void Promise.all([
      loadCurrentSession().catch(() => undefined),
      loadAuthenticationMethod().catch(() => undefined),
    ]).then(async ([session, method]) => {
      if (!active || generation !== authGeneration.current) return;
      setAuthentication(method ?? { method: "disabled" });
      if (session) {
        setState({ status: "signed-in", session, signOutPending: false });
        return;
      }
      const mustChange =
        method !== undefined &&
        hasPasswordAuthentication(method) &&
        (await loadPasswordChangeStatus().catch(() => false));
      if (active && generation === authGeneration.current)
        setState(
          !method
            ? { status: "error", messageKey: "auth.methodUnavailable" }
            : { status: mustChange ? "password-change" : "signed-out" },
        );
    });
    return () => {
      active = false;
    };
  }, [syntheticSignInEnabled]);

  useEffect(() => {
    let active = true;
    let check = 0;
    let needsCheck = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const owner = new AbortController();
    const verifyBoundary = async () => {
      if (!active || !needsCheck) return;
      if (
        ["signing-in", "password-change", "password-updated"].includes(
          stateRef.current.status,
        )
      ) {
        retry = setTimeout(() => void verifyBoundary(), 1000);
        return;
      }
      const ticket = ++check,
        generation = authGeneration.current;
      try {
        const session = await afterSessionBoundary(
          loadCurrentSession,
          AbortSignal.any([owner.signal, AbortSignal.timeout(10000)]),
        );
        if (
          !active ||
          ticket !== check ||
          generation !== authGeneration.current
        )
          return;
        needsCheck = false;
        const current = stateRef.current;
        const verifiedLease = sessionWriteLeaseFor(session);
        // Local sign-in may finish before this queued boundary check. Reconfirming
        // its same authority must preserve the mounted workspace and in-flight reads.
        if (
          current.status === "signed-in" &&
          verifiedLease &&
          verifiedLease === sessionWriteLeaseFor(current.session) &&
          session.account_id === current.session.account_id &&
          session.issued_at === current.session.issued_at &&
          session.expires_at === current.session.expires_at
        )
          return;
        authGeneration.current++;
        setRecoveryGeneration((value) => value + 1);
        setState({ status: "signed-in", session, signOutPending: false });
      } catch (error) {
        if (
          !active ||
          ticket !== check ||
          generation !== authGeneration.current
        )
          return;
        if (
          error instanceof ApiClientError &&
          [401, 403].includes(error.status)
        ) {
          needsCheck = false;
          // An anonymous session check does not replace the password endpoint's
          // rejection, cooldown or recovery feedback. Retain it until the next
          // user action or a successful authority GET; genuine signed-in session
          // rejection still clears the workspace through the normal path.
          setState((current) =>
            current.status === "error" && current.passwordFeedback
              ? current
              : { status: "signed-out" },
          );
        } else retry = setTimeout(() => void verifyBoundary(), 3000);
      }
    };
    const schedule = () => {
      needsCheck = true;
      check++;
      clearTimeout(retry);
      retry = setTimeout(() => void verifyBoundary(), 0);
    };
    const removeInvalidation = subscribeAnonymousInvalidation(() => {
      notifySessionBoundary();
      setState((current) =>
        current.status === "signed-in" ? { status: "loading" } : current,
      );
      schedule();
    });
    const unsubscribe = subscribeVerifiedAnonymousSession(schedule);
    const onVisible = () => {
      if (needsCheck && document.visibilityState === "visible") schedule();
    };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      owner.abort();
      clearTimeout(retry);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
      unsubscribe();
      removeInvalidation();
    };
  }, []);

  useEffect(() => {
    if (state.status !== "signed-in") return;
    const session = state.session;
    let active = true,
      checking = false;
    let deadline: ReturnType<typeof setTimeout>;
    const expire = () => {
      if (!active) return;
      active = false;
      authGeneration.current++;
      invalidateSessionWriteLease();
      setState({ status: "signed-out", expired: true });
      notifySessionBoundary();
    };
    const checkDeadline = () => {
      const remaining = Date.parse(session.expires_at) - Date.now();
      if (!Number.isFinite(remaining) || remaining <= 0) expire();
      else
        deadline = setTimeout(checkDeadline, Math.min(remaining, 2147483647));
    };
    const verify = async () => {
      if (!active || checking) return;
      if (Date.parse(session.expires_at) <= Date.now()) {
        expire();
        return;
      }
      checking = true;
      const generation = authGeneration.current;
      try {
        const verified = await loadCurrentSession();
        if (!active || generation !== authGeneration.current) return;
        if (
          sessionWriteLeaseFor(verified) !== sessionWriteLeaseFor(session) ||
          verified.account_id !== session.account_id ||
          verified.issued_at !== session.issued_at ||
          verified.expires_at !== session.expires_at
        ) {
          authGeneration.current++;
          setRecoveryGeneration((value) => value + 1);
          notifySessionBoundary();
          setState({
            status: "signed-in",
            session: verified,
            signOutPending: false,
          });
        }
      } catch (error) {
        if (
          generation === authGeneration.current &&
          error instanceof ApiClientError &&
          [401, 403].includes(error.status)
        )
          expire();
      } finally {
        checking = false;
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void verify();
    };
    checkDeadline();
    const poll = setInterval(onVisible, 30000);
    const remove = subscribeSessionRecheck(() => void verify());
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      clearTimeout(deadline);
      clearInterval(poll);
      remove();
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [state.status, state.status === "signed-in" ? state.session : undefined]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const current = stateRef.current;
    if (
      current.status === "error" &&
      (current.passwordRecovery || (current.retryUntil ?? 0) > Date.now())
    )
      return;
    if (
      !hasPasswordAuthentication(authentication) &&
      !(authenticationMethod === "synthetic" && syntheticSignInEnabled)
    )
      return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const loginId = form.get("login_id");
    const pin = form.get("pin");
    if (typeof loginId !== "string" || typeof pin !== "string") return;
    const generation = ++authGeneration.current;
    setSchoolErrorKey(undefined);
    setState({
      status: "signing-in",
      method: hasPasswordAuthentication(authentication)
        ? "password"
        : "synthetic",
    });
    try {
      let session: SessionView;
      if (hasPasswordAuthentication(authentication)) {
        const result = await signInWithPassword(loginId, pin);
        if (generation !== authGeneration.current) return;
        if (result.password_change_required) {
          formElement.reset();
          setState({ status: "password-change" });
          notifySessionBoundary();
          return;
        }
        session = result.session;
      } else session = await signInWithSyntheticIdentity(loginId, pin);
      if (generation !== authGeneration.current) return;
      formElement.reset();
      setState({ status: "signed-in", session, signOutPending: false });
      notifySessionBoundary();
    } catch (error) {
      if (generation !== authGeneration.current) return;
      setState({
        status: "error",
        messageKey: passwordSignInMessage(error),
        passwordFeedback: hasPasswordAuthentication(authentication),
        passwordRecovery: needsPasswordSessionRecovery(error),
        ...(error instanceof PasswordSignInError && error.retryAfterSeconds
          ? { retryUntil: Date.now() + error.retryAfterSeconds * 1000 }
          : {}),
      });
    }
  }

  async function recoverSignIn() {
    const current = stateRef.current;
    if (current.status !== "error" || !current.passwordRecovery) return;
    const generation = ++authGeneration.current;
    setState({ status: "signing-in", method: "password" });
    try {
      const result = await recoverPasswordSignIn();
      if (generation !== authGeneration.current) return;
      setState(
        result.password_change_required
          ? { status: "password-change" }
          : {
              status: "signed-in",
              session: result.session,
              signOutPending: false,
            },
      );
      notifySessionBoundary();
    } catch (error) {
      if (generation !== authGeneration.current) return;
      const rejected =
        error instanceof PasswordSignInError &&
        error.status !== undefined &&
        [401, 403].includes(error.status);
      setState({
        status: "error",
        passwordFeedback: true,
        messageKey: rejected
          ? "auth.sessionVerificationRejected"
          : passwordSignInMessage(error),
        passwordRecovery: !rejected,
      });
    }
  }

  async function schoolSignIn() {
    if (!schoolAuthentication(authentication)?.available) return;
    const generation = ++authGeneration.current;
    setSchoolErrorKey(undefined);
    setState({ status: "signing-in", method: "iaaa" });
    try {
      await signInWithSchoolIdentity();
    } catch {
      if (generation !== authGeneration.current) return;
      setSchoolErrorKey("auth.schoolDependencyFailure");
      setState({ status: "signed-out" });
    }
  }

  async function signOut() {
    if (state.status !== "signed-in" || state.signOutPending) return;
    const session = state.session;
    const generation = ++authGeneration.current;
    setState({ status: "signed-in", session, signOutPending: true });
    try {
      await signOutCurrentSession(sessionWriteLeaseFor(session));
      if (generation !== authGeneration.current) return;
      setState({ status: "signed-out" });
      notifySessionBoundary();
    } catch {
      if (generation !== authGeneration.current) return;
      try {
        const verified = await loadCurrentSession();
        if (generation !== authGeneration.current) return;
        setState({
          status: "signed-in",
          session: verified,
          signOutPending: false,
          signOutErrorKey: "auth.signOutFailure",
        });
      } catch (error) {
        if (generation !== authGeneration.current) return;
        if (
          error instanceof ApiClientError &&
          [401, 403].includes(error.status)
        )
          setState({ status: "signed-out" });
        else setState({ status: "error", messageKey: "auth.signOutFailure" });
      }
    }
  }

  const value: SessionContextValue = {
    signIn,
    signOut,
    schoolSignIn,
    recoverSignIn,
    state,
    recoveryGeneration,
    syntheticSignInEnabled,
    authenticationMethod,
    authentication,
    schoolErrorKey,
    passwordChanged: () => {
      authGeneration.current++;
      const nextState = { status: "password-updated" } as const;
      // Boundary checks can run before React renders this successful change.
      // Publish its protected state immediately so a queued 401 cannot erase it.
      stateRef.current = nextState;
      setState(nextState);
      notifySessionBoundary();
    },
  };

  return (
    <SessionContext.Provider value={value}>
      <SessionWriteLeaseContext.Provider
        value={
          state.status === "signed-in"
            ? sessionWriteLeaseFor(state.session)
            : undefined
        }
      >
        {children}
      </SessionWriteLeaseContext.Provider>
    </SessionContext.Provider>
  );
}

export function AuthenticatedSession({
  children,
}: {
  readonly children: ReactNode;
}) {
  const { state, recoveryGeneration } = useSessionContext();
  return state.status === "signed-in" ? (
    <Fragment
      key={`${state.session.account_id}:${state.session.issued_at}:${state.session.expires_at}:${recoveryGeneration}`}
    >
      {children}
    </Fragment>
  ) : null;
}

export function SessionStatus() {
  const { t } = useI18n();
  const { state } = useSessionContext();
  const statusRef = useRef<HTMLDivElement>(null);
  const previousStatus = useRef(state.status);
  useEffect(() => {
    if (
      previousStatus.current === "signing-in" &&
      state.status === "signed-in"
    ) {
      const menu = statusRef.current?.closest("details");
      if (menu && !menu.open) menu.querySelector("summary")?.focus();
      else statusRef.current?.focus();
    }
    previousStatus.current = state.status;
  }, [state.status]);
  if (state.status !== "signed-in") return null;
  return (
    <div
      aria-label={t("auth.heading")}
      aria-busy={state.signOutPending}
      className={styles.status}
      data-session-state="signed-in"
      ref={statusRef}
      tabIndex={-1}
    >
      <SignedInControls />
    </div>
  );
}

export function SessionSignOutButton({ menu = false }: { menu?: boolean }) {
  const { t } = useI18n();
  const { signOut, state } = useSessionContext();
  if (state.status !== "signed-in") return null;
  const content = (
    <>
      <Button
        className={menu ? signOutStyles.signOut : undefined}
        pending={state.signOutPending}
        pendingLabel={t("auth.signingOut")}
        onClick={() => void signOut()}
        variant="secondary"
      >
        {t("auth.signOut")}
      </Button>
      {state.signOutErrorKey ? (
        <Notice announce announcement={t("common.actionFailed")} tone="error">
          {t(state.signOutErrorKey)}
        </Notice>
      ) : null}
    </>
  );
  return menu ? (
    <div className={signOutStyles.menuAction}>{content}</div>
  ) : (
    content
  );
}

export function SignedInControls({
  showSignOut = true,
}: {
  showSignOut?: boolean;
}) {
  const { t } = useI18n();
  const { state, authentication, passwordChanged } = useSessionContext();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  if (state.status !== "signed-in") return null;
  return (
    <>
      <p role="status">{t("auth.signedIn")}</p>
      {schoolAuthentication(authentication)?.source === "mock" ? (
        <p>{t("auth.schoolTestLabel")}</p>
      ) : null}
      {showSignOut ? <SessionSignOutButton /> : null}
      {canChangePersonalPassword(authentication, state.session) ? (
        <>
          <Button
            onClick={() => dialog.current?.showModal()}
            variant="secondary"
          >
            {t("auth.changePassword")}
          </Button>
          <dialog
            ref={dialog}
            aria-labelledby={titleId}
            className={styles.passwordDialog}
          >
            <h2 id={titleId}>{t("auth.changePassword")}</h2>
            <PasswordForm
              firstChange={false}
              onSuccess={() => {
                dialog.current?.close();
                passwordChanged();
              }}
            />
            <Button onClick={() => dialog.current?.close()} variant="secondary">
              {t("common.cancel")}
            </Button>
          </dialog>
        </>
      ) : null}
    </>
  );
}

export function SessionPanel({
  hideWhenSignedIn = false,
  heading,
}: {
  readonly hideWhenSignedIn?: boolean;
  readonly heading?: string;
}) {
  const { t, locale } = useI18n();
  const {
    signIn,
    state,
    syntheticSignInEnabled,
    authenticationMethod,
    passwordChanged,
    schoolSignIn,
    recoverSignIn,
    authentication,
    schoolErrorKey,
  } = useSessionContext();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loginRef = useRef<HTMLInputElement>(null);
  const loginId = useId();
  const passwordAuthentication = hasPasswordAuthentication(authentication);
  const school = schoolAuthentication(authentication);
  const previousStatus = useRef(state.status);
  const [now, setNow] = useState(Date.now());
  const retryUntil = state.status === "error" ? state.retryUntil : undefined;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (retryUntil && retryUntil > current)
        timer = setTimeout(tick, Math.min(1000, retryUntil - current));
    };
    tick();
    return () => clearTimeout(timer);
  }, [retryUntil]);
  const retryWait = retryUntil
    ? Math.max(0, Math.ceil((retryUntil - now) / 1000))
    : 0;

  useEffect(() => {
    const previous = previousStatus.current;
    previousStatus.current = state.status;
    if (
      state.status === "password-change" ||
      state.status === "password-updated" ||
      (previous === "signing-in" && state.status === "signed-in") ||
      (previous === "signed-in" && state.status === "signed-out")
    ) {
      headingRef.current?.focus();
    }
  }, [state.status]);

  const busy =
    state.status === "loading" ||
    state.status === "signing-in" ||
    (state.status === "signed-in" && state.signOutPending);
  const passwordBusy =
    busy ||
    retryWait > 0 ||
    (state.status === "error" && !!state.passwordRecovery);

  if (hideWhenSignedIn && state.status === "signed-in") return null;

  return (
    <section
      aria-busy={busy}
      className={styles.panel}
      data-session-state={state.status}
    >
      <h2 ref={headingRef} tabIndex={-1}>
        {heading ?? t("auth.heading")}
      </h2>
      <div className={styles.body}>
        {schoolErrorKey ? (
          <Notice tone="error" announce>
            {t(schoolErrorKey)}
            {passwordAuthentication &&
            state.status !== "signed-in" &&
            state.status !== "password-change" ? (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => loginRef.current?.focus()}
              >
                {t("auth.usePassword")}
              </Button>
            ) : null}
          </Notice>
        ) : null}
        {state.status === "password-change" ? (
          <>
            <p>
              {t(
                authenticationMethod === "dual"
                  ? "auth.dualFirstChangeHelp"
                  : "auth.firstChangeHelp",
              )}
            </p>
            <PasswordForm firstChange onSuccess={passwordChanged} />
            {school ? (
              <SchoolSignInOption
                school={school}
                passwordAuthentication
                busy={false}
                pending={false}
                onSignIn={schoolSignIn}
              />
            ) : null}
          </>
        ) : state.status === "loading" ? (
          <p role="status">{t("auth.checking")}</p>
        ) : state.status === "signed-in" ? (
          <SignedInControls />
        ) : (
          <>
            {state.status === "signed-out" && state.expired ? (
              <Notice tone="warning" announce>
                {locale === "zh-CN"
                  ? "登录已过期，请重新登录。同一账号登录后将恢复课堂。"
                  : "Your session expired. Sign in with the same account to resume your class."}
              </Notice>
            ) : null}
            {state.status === "signing-in" ? (
              <p role="status">{t("auth.signingIn")}</p>
            ) : null}
            {state.status === "error" ? (
              <Notice
                announce
                announcement={t("common.actionFailed")}
                tone="error"
              >
                {t(state.messageKey)}
                {retryWait ? (
                  <p>{t("auth.signInRetryWait", { seconds: retryWait })}</p>
                ) : null}
                {state.passwordRecovery ? (
                  <Button
                    variant="secondary"
                    onClick={() => void recoverSignIn()}
                  >
                    {t("auth.recoverSignIn")}
                  </Button>
                ) : null}
              </Notice>
            ) : null}
            {state.status === "password-updated" ? (
              <Notice tone="success" announce>
                {t("auth.passwordUpdated")}
              </Notice>
            ) : null}
            {passwordAuthentication ||
            (authenticationMethod === "synthetic" && syntheticSignInEnabled) ? (
              <>
                {authenticationMethod === "dual" ? (
                  <p>{t("auth.dualHelp")}</p>
                ) : null}
                <form
                  className={styles.form}
                  onSubmit={(event) => void signIn(event)}
                >
                  <label htmlFor={`${loginId}-login`}>
                    {t(
                      passwordAuthentication
                        ? "auth.accountLogin"
                        : "auth.loginId",
                    )}
                  </label>
                  <input
                    autoComplete="username"
                    id={`${loginId}-login`}
                    ref={loginRef}
                    maxLength={128}
                    name="login_id"
                    required
                    disabled={passwordBusy}
                  />
                  <label htmlFor={`${loginId}-password`}>
                    {t(passwordAuthentication ? "auth.password" : "auth.pin")}
                  </label>
                  <input
                    autoComplete="current-password"
                    id={`${loginId}-password`}
                    maxLength={passwordAuthentication ? 256 : 128}
                    minLength={6}
                    name="pin"
                    required
                    type="password"
                    disabled={passwordBusy}
                  />
                  <Button
                    pending={
                      state.status === "signing-in" && state.method !== "iaaa"
                    }
                    disabled={passwordBusy}
                    pendingLabel={t("auth.signingIn")}
                    prominent
                    type="submit"
                  >
                    {t(
                      authenticationMethod === "dual"
                        ? "auth.passwordSignIn"
                        : "auth.signIn",
                    )}
                  </Button>
                </form>
              </>
            ) : !school ? (
              <p>{t("auth.productionEmpty")}</p>
            ) : null}
            {school ? (
              <SchoolSignInOption
                school={school}
                passwordAuthentication={passwordAuthentication}
                busy={busy}
                pending={
                  state.status === "signing-in" && state.method === "iaaa"
                }
                onSignIn={schoolSignIn}
              />
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}

function SchoolSignInOption({
  school,
  passwordAuthentication,
  busy,
  pending,
  onSignIn,
}: {
  readonly school: NonNullable<ReturnType<typeof schoolAuthentication>>;
  readonly passwordAuthentication: boolean;
  readonly busy: boolean;
  readonly pending: boolean;
  readonly onSignIn: () => Promise<void>;
}) {
  const { t } = useI18n();
  return (
    <div className={styles.schoolOption}>
      <p>{t("auth.schoolHelp")}</p>
      {school.source === "mock" ? (
        <Notice tone="warning">{t("auth.schoolTestHelp")}</Notice>
      ) : null}
      {!school.available ? (
        <Notice tone="warning">
          {t(
            passwordAuthentication
              ? "auth.schoolUnavailableWithPassword"
              : "auth.schoolUnavailable",
          )}
        </Notice>
      ) : null}
      <Button
        disabled={busy || !school.available}
        pending={pending}
        pendingLabel={t("auth.schoolRedirecting")}
        prominent={!passwordAuthentication}
        variant={passwordAuthentication ? "secondary" : "primary"}
        onClick={() => void onSignIn()}
      >
        {t(
          school.source === "mock"
            ? "auth.schoolTestSignIn"
            : "auth.schoolSignIn",
        )}
      </Button>
    </div>
  );
}

function PasswordForm({
  firstChange,
  onSuccess,
}: {
  readonly firstChange: boolean;
  readonly onSuccess: () => void;
}) {
  const writeLease = useSessionWriteLease();
  const formRef = useRef<HTMLFormElement>(null);
  const [contextAttempt, setContextAttempt] = useState(0);
  const [initialToken, setInitialToken] = useState<string>();
  const initialTokenRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!firstChange) return;
    const controller = new AbortController();
    const remove = subscribeAnonymousInvalidation(() => {
      controller.abort();
      initialTokenRef.current = undefined;
      setInitialToken(undefined);
      formRef.current?.reset();
    });
    void loadInitialPasswordWriteContext(
      AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    )
      .then((context) => {
        if (!controller.signal.aborted) {
          initialTokenRef.current = context.csrf_token;
          setInitialToken(context.csrf_token);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("auth.passwordChangeFailure");
      });
    return () => {
      remove();
      controller.abort();
      initialTokenRef.current = undefined;
    };
  }, [firstChange, contextAttempt]);

  const { t } = useI18n();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const next = String(data.get("new_password") ?? "");
    if (next !== data.get("confirm_password")) {
      setError("auth.passwordMismatch");
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      if (firstChange) {
        if (!initialToken || initialTokenRef.current !== initialToken) return;
        await setInitialPersonalPassword(initialToken, next);
      } else
        await changePersonalPassword(
          writeLease,
          String(data.get("current_password") ?? ""),
          next,
        );
      form.reset();
      onSuccess();
    } catch {
      setError("auth.passwordChangeFailure");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      ref={formRef}
      className={styles.form}
      onSubmit={(event) => void submit(event)}
      aria-busy={busy}
    >
      {!firstChange ? (
        <>
          <label htmlFor={`${id}-current`}>{t("auth.currentPassword")}</label>
          <input
            id={`${id}-current`}
            name="current_password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={256}
          />
        </>
      ) : null}
      <p id={`${id}-hint`}>{t("auth.passwordHint")}</p>
      <label htmlFor={`${id}-new`}>{t("auth.newPassword")}</label>
      <input
        id={`${id}-new`}
        disabled={busy || (firstChange && !initialToken)}
        name="new_password"
        type="password"
        autoComplete="new-password"
        required
        minLength={12}
        maxLength={256}
        aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
      />
      <label htmlFor={`${id}-confirm`}>{t("auth.confirmPassword")}</label>
      <input
        id={`${id}-confirm`}
        disabled={busy || (firstChange && !initialToken)}
        name="confirm_password"
        type="password"
        autoComplete="new-password"
        required
        minLength={12}
        maxLength={256}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error ? (
        <div id={`${id}-error`}>
          <Notice tone="error" announce>
            {t(error)}
          </Notice>
        </div>
      ) : null}
      {firstChange && !initialToken && error ? (
        <Button
          type="button"
          onClick={() => {
            formRef.current?.reset();
            setError(undefined);
            setContextAttempt((value) => value + 1);
          }}
        >
          {t("common.retry")}
        </Button>
      ) : null}
      <Button
        disabled={firstChange && !initialToken}
        type="submit"
        prominent
        pending={busy}
        pendingLabel={t("common.working")}
      >
        {t("auth.savePassword")}
      </Button>
    </form>
  );
}

function useSessionContext(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error(
      "Session components must be rendered inside SessionProvider",
    );
  }
  return context;
}

export function useSignedInSession(): SessionView | undefined {
  const { state } = useSessionContext();
  return state.status === "signed-in" ? state.session : undefined;
}

export function useAuthenticationMethod() {
  return useSessionContext().authenticationMethod;
}
