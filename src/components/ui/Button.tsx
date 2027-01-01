"use client";

import { motion, useReducedMotion } from "motion/react";
import { springSnappy } from "@/lib/motionTokens";
import { type ButtonHTMLAttributes, forwardRef } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  isLoading?: boolean;
}

const variantClasses: Record<Variant, string> = {
  primary:
    "bg-[var(--accent)] text-white hover:opacity-90 disabled:opacity-40 focus-visible:ring-[var(--accent)]",
  secondary:
    "border border-[var(--line)] bg-[var(--glass)] text-[var(--fg)] hover:bg-[var(--glass-strong)] disabled:opacity-50 focus-visible:ring-[var(--accent)]",
  ghost:
    "text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--glass)] disabled:opacity-40 focus-visible:ring-[var(--accent)]",
  danger:
    "border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[var(--danger-soft)] text-[var(--danger)] hover:bg-[color-mix(in_srgb,var(--danger)_13%,transparent)] disabled:opacity-50 focus-visible:ring-[color-mix(in_srgb,var(--danger)_40%,transparent)]",
};

const sizeClasses: Record<Size, string> = {
  sm: "min-h-11 px-3.5 py-1.5 text-xs",
  md: "min-h-11 px-5 py-2.5 text-sm",
  lg: "min-h-12 px-6 py-3 text-sm",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "primary",
      size = "md",
      isLoading = false,
      disabled,
      children,
      className = "",
      ...props
    },
    ref
  ) => {
    const reduceMotion = useReducedMotion();
    return (
      <motion.button
        whileTap={reduceMotion || disabled || isLoading ? undefined : { scale: 0.97 }}
        whileHover={reduceMotion || disabled || isLoading ? undefined : { y: -1 }}
        transition={springSnappy}
        ref={ref}
        disabled={disabled || isLoading}
        className={[
          "inline-flex items-center justify-center gap-2 rounded-full font-semibold pressable",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
          "disabled:cursor-not-allowed",
          variantClasses[variant],
          sizeClasses[size],
          className,
        ].join(" ")}
        {...(props as Record<string, unknown>)}
      >
        {isLoading && (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
        )}
        {children}
      </motion.button>
    );
  }
);

Button.displayName = "Button";
