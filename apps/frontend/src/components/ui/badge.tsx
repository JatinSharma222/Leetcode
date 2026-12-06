import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-medium", {
  variants: {
    variant: {
      neutral: "bg-fill text-ink-secondary",
      info: "bg-ocean/12 text-ocean-ink",
      success: "bg-success/12 text-success",
      warning: "bg-sand/45 text-warning",
      danger: "bg-danger/10 text-danger",
      outline: "border border-hairline-strong text-ink-secondary",
    },
    size: {
      sm: "px-2 py-0.5 text-[11px]",
      default: "px-2.5 py-1 text-xs",
    },
  },
  defaultVariants: {
    variant: "neutral",
    size: "sm",
  },
});

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, size, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant, size }), className)} {...props} />;
}

export { badgeVariants };
