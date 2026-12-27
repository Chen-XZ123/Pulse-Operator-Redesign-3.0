"use client";

import { useId, useState } from "react";
import { useI18n } from "../_components/i18n";
import { Button } from "../_components/ui";
import styles from "./member-management.module.css";

export function TemporaryPasswordField({ busy }: { readonly busy: boolean }) {
  const { t } = useI18n();
  const id = useId();
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [recorded, setRecorded] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"copied" | "copyFailed">();
  function change(value: string) {
    setPassword(value);
    setRecorded(false);
    setCopyStatus(undefined);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("copyFailed");
    }
  }
  return (
    <fieldset disabled={busy}>
      <legend>{t("operator.members.temporaryTitle")}</legend>
      <p id={`${id}-hint`}>{t("operator.members.temporaryHint")}</p>
      <label htmlFor={`${id}-password`}>
        {t("operator.members.temporaryPassword")}
      </label>
      <input
        id={`${id}-password`}
        name="temporary_password"
        type={visible ? "text" : "password"}
        autoComplete="new-password"
        value={password}
        onChange={(event) => change(event.target.value)}
        minLength={12}
        maxLength={256}
        required
        aria-describedby={`${id}-hint`}
      />
      <div className={styles.actions}>
        <Button
          variant="secondary"
          onClick={() => {
            const bytes = crypto.getRandomValues(new Uint8Array(16));
            change(
              Array.from(bytes, (byte) =>
                byte.toString(16).padStart(2, "0"),
              ).join(""),
            );
          }}
        >
          {t("operator.members.generatePassword")}
        </Button>
        <Button
          variant="quiet"
          aria-pressed={visible}
          onClick={() => setVisible((value) => !value)}
        >
          {t(
            visible
              ? "operator.members.hidePassword"
              : "operator.members.showPassword",
          )}
        </Button>
        <Button
          variant="quiet"
          disabled={!password}
          onClick={() => void copy()}
        >
          {t("operator.members.copyPassword")}
        </Button>
      </div>
      {copyStatus ? (
        <p role="status">{t(`operator.members.${copyStatus}`)}</p>
      ) : null}
      <label>
        <input
          type="checkbox"
          checked={recorded}
          onChange={(event) => setRecorded(event.target.checked)}
          required
        />
        {t("operator.members.passwordRecorded")}
      </label>
    </fieldset>
  );
}
