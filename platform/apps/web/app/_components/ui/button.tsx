import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";

import styles from "./ui.module.css";

export type ButtonVariant = "primary" | "secondary" | "quiet" | "destructive";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly children: ReactNode;
  readonly pending?: boolean;
  readonly pendingLabel?: string;
  readonly prominent?: boolean;
  readonly variant?: ButtonVariant;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      children,
      className,
      disabled,
      pending = false,
      pendingLabel,
      prominent = false,
      type = "button",
      variant = "primary",
      ...props
    },
    ref,
  ) {
    return (
      <button
        {...props}
        aria-busy={pending || undefined}
        className={[styles.button, styles[variant], className]
          .filter(Boolean)
          .join(" ")}
        data-pending={pending || undefined}
        data-prominent={prominent || undefined}
        disabled={disabled || pending}
        ref={ref}
        type={type}
      >
        {pending && pendingLabel ? pendingLabel : children}
      </button>
    );
  },
);
