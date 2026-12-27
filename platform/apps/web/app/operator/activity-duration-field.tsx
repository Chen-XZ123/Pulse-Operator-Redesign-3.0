"use client";

import { useId } from "react";
import { useI18n } from "../_components/i18n";

export function validActivityMinutes(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 1 && value <= 180;
}

export function ActivityDurationField({
  value,
  onChange,
  disabled,
}: {
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly disabled: boolean;
}) {
  const id = useId();
  const { locale } = useI18n();
  const valid = validActivityMinutes(value);
  return (
    <div>
      <label htmlFor={id}>
        {locale === "zh-CN"
          ? "活动时长（分钟）"
          : "Activity duration (minutes)"}
      </label>
      <input
        id={id}
        type="number"
        min={1}
        max={180}
        step={1}
        required
        disabled={disabled}
        value={Number.isNaN(value) ? "" : value}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
        aria-invalid={!valid}
        aria-describedby={`${id}-hint`}
      />
      <p id={`${id}-hint`}>
        {locale === "zh-CN"
          ? "默认 1 分钟，可按整分钟设置为 1–180 分钟。"
          : "Defaults to 1 minute. Choose a whole number from 1 to 180."}
      </p>
    </div>
  );
}
