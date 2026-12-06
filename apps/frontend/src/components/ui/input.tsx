import * as React from "react";

import { cn } from "@/lib/utils";

/** Shared look for text fields and selects. */
export const FIELD_CLASS =
  "w-full rounded-xl border border-hairline-strong bg-white/70 text-[14px] text-ink shadow-[inset_0_1px_2px_rgba(36,57,91,0.06)] outline-none backdrop-blur-xl transition-[border-color,box-shadow,background-color] placeholder:text-ink-muted/80 hover:bg-white/80 focus:border-ocean/50 focus:bg-white/90 focus:ring-[3px] focus:ring-ocean/20 disabled:cursor-not-allowed disabled:opacity-50";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      className={cn(
        "h-10 px-3.5 " + FIELD_CLASS,
        className,
      )}
      {...props}
    />
  ),
);

Input.displayName = "Input";
