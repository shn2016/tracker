"use client";

import clsx from "clsx";
import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

export type SelectOption = {
  label: string;
  value: string;
};

export function CustomSelect({
  fieldClassName,
  getOptionHref,
  icon,
  label,
  name,
  onValueChange,
  options,
  required,
  value,
}: {
  fieldClassName?: string;
  getOptionHref?: (value: string) => string;
  icon?: ReactNode;
  label: string;
  name: string;
  onValueChange?: (value: string) => void;
  options: SelectOption[];
  required?: boolean;
  value: string;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const labelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const selectedOption = useMemo(
    () => options.find((option) => option.value === value) ?? options[0],
    [options, value],
  );
  const chooseOption = (nextValue: string): void => {
    onValueChange?.(nextValue);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const closeOnOutsidePointer = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [open]);

  return (
    <div className={clsx("relative grid gap-2", fieldClassName)} ref={rootRef}>
      <span
        className="inline-flex items-center gap-2 text-sm font-extrabold text-muted"
        id={labelId}
      >
        {icon}
        {label}
      </span>
      <input name={name} type="hidden" value={value} />
      <button
        aria-expanded={open}
        aria-labelledby={labelId}
        className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-control border border-line bg-surface-solid px-3.5 text-left text-base text-ink outline-none transition hover:border-line-strong hover:bg-surface-muted focus:border-accent focus:ring-4 focus:ring-accent/15 sm:text-sm"
        onClick={() => setOpen((current) => !current)}
        type="button"
      >
        <span className="truncate">{selectedOption?.label ?? "Select"}</span>
        <span className={clsx(selectSideIconClassName, "text-muted")}>
          <ChevronDown
            aria-hidden="true"
            className={clsx("size-4 transition", open && "rotate-180")}
          />
        </span>
      </button>
      {open ? (
        <div
          aria-labelledby={labelId}
          className="absolute top-full right-0 left-0 z-[100] mt-2 overflow-hidden rounded-card border border-line bg-surface-solid p-1 shadow-soft"
        >
          {options.map((option) => {
            const selected = option.value === value;
            const optionClassName = clsx(
              "flex min-h-10 w-full cursor-pointer items-center justify-between gap-3 rounded-control px-3 text-left text-sm font-extrabold no-underline transition",
              selected
                ? "bg-accent-soft text-accent-strong"
                : "text-ink hover:bg-surface-muted",
            );

            if (getOptionHref) {
              return (
                <a
                  aria-current={selected ? "true" : undefined}
                  className={optionClassName}
                  href={getOptionHref(option.value)}
                  key={option.value}
                >
                  <span className="truncate">{option.label}</span>
                  {selected ? (
                    <span className={selectSideIconClassName}>
                      <Check aria-hidden="true" className="size-4" />
                    </span>
                  ) : (
                    <span aria-hidden="true" className={selectSideIconClassName} />
                  )}
                </a>
              );
            }

            return (
              <button
                aria-pressed={selected}
                className={optionClassName}
                key={option.value}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    chooseOption(option.value);
                  }
                }}
                onPointerDown={(event) => {
                  event.preventDefault();
                  chooseOption(option.value);
                }}
                type="button"
              >
                <span className="truncate">{option.label}</span>
                {selected ? (
                  <span className={selectSideIconClassName}>
                    <Check aria-hidden="true" className="size-4" />
                  </span>
                ) : (
                  <span aria-hidden="true" className={selectSideIconClassName} />
                )}
              </button>
            );
          })}
        </div>
      ) : null}
      {required && !value ? <input className="sr-only" required tabIndex={-1} /> : null}
    </div>
  );
}

const selectSideIconClassName = "mr-0.5 grid size-5 shrink-0 place-items-center";
