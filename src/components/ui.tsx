import clsx from "clsx";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

const focusRing =
  "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15";

type ButtonVariant = "primary" | "secondary" | "sku" | "url";

export type ButtonProps = ComponentPropsWithoutRef<"button"> & {
  icon?: ReactNode;
  variant?: ButtonVariant;
};

export function Button({
  children,
  className,
  icon,
  variant = "secondary",
  ...props
}: ButtonProps): React.JSX.Element {
  return (
    <button
      {...props}
      className={clsx(
        "inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-control px-4 text-sm font-black transition active:translate-y-px disabled:cursor-wait disabled:opacity-60",
        focusRing,
        getButtonVariantClassName(variant),
        className,
      )}
    >
      {icon}
      {children}
    </button>
  );
}

function getButtonVariantClassName(variant: ButtonVariant): string {
  if (variant === "primary") {
    return "border border-accent bg-accent text-white shadow-tight hover:bg-accent-strong hover:shadow-soft";
  }

  if (variant === "url") {
    return "border border-accent bg-accent text-white shadow-tight hover:bg-accent-strong hover:shadow-soft";
  }

  if (variant === "sku") {
    return "border border-ink bg-ink text-white shadow-[0_14px_28px_rgb(23_32_29_/_18%)] hover:bg-ink-soft hover:shadow-[0_18px_34px_rgb(23_32_29_/_24%)]";
  }

  return "border border-line bg-surface-solid text-ink hover:border-accent hover:bg-surface-muted hover:text-accent-strong";
}

type TextFieldProps = ComponentPropsWithoutRef<"input"> & {
  fieldClassName?: string;
  icon?: ReactNode;
  label: string;
};

export function TextField({
  className,
  fieldClassName,
  icon,
  label,
  ...props
}: TextFieldProps): React.JSX.Element {
  return (
    <label className={clsx("grid gap-2", fieldClassName)}>
      <span className="inline-flex items-center gap-2 text-sm font-extrabold text-muted">
        {icon}
        {label}
      </span>
      <input
        {...props}
        className={clsx(
          "min-h-12 w-full rounded-control border border-line bg-surface-solid px-3.5 text-base text-ink outline-none transition placeholder:text-muted/55 focus:border-accent focus:ring-4 focus:ring-accent/15 sm:text-sm",
          className,
        )}
      />
    </label>
  );
}

type IconTone = "neutral" | "danger";

export type IconButtonProps = ComponentPropsWithoutRef<"button"> & {
  tone?: IconTone;
};

export function IconButton({
  children,
  className,
  tone = "neutral",
  ...props
}: IconButtonProps): React.JSX.Element {
  return (
    <button
      {...props}
      className={clsx(
        "inline-grid size-10 cursor-pointer place-items-center rounded-control border border-line bg-surface-solid text-ink transition hover:border-accent hover:bg-surface-muted hover:text-accent-strong",
        focusRing,
        tone === "danger" && "hover:border-danger hover:text-danger",
        className,
      )}
    >
      {children}
    </button>
  );
}

export type IconLinkProps = ComponentPropsWithoutRef<"a"> & {
  tone?: IconTone;
};

export function IconLink({
  children,
  className,
  tone = "neutral",
  ...props
}: IconLinkProps): React.JSX.Element {
  return (
    <a
      {...props}
      className={clsx(
        "inline-grid size-10 cursor-pointer place-items-center rounded-control border border-line bg-surface-solid text-ink no-underline transition hover:border-accent hover:bg-surface-muted hover:text-accent-strong",
        focusRing,
        tone === "danger" && "hover:border-danger hover:text-danger",
        className,
      )}
    >
      {children}
    </a>
  );
}
