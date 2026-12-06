import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium tracking-[-0.01em] transition-[background-color,color,box-shadow,transform] duration-200 ease-out active:scale-[0.97] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ocean/30 disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /** The one main action on a surface (Submit, Sign in) */
        primary:
          "bg-navy text-white shadow-[0_1px_2px_rgba(36,57,91,0.25),0_6px_16px_-6px_rgba(36,57,91,0.5),inset_0_1px_0_rgba(255,255,255,0.14)] hover:bg-navy-hover",
        /** Frosted pill for secondary actions (Run, filters) */
        secondary:
          "border border-white/80 bg-white/70 text-ink shadow-[0_1px_2px_rgba(36,57,91,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-xl hover:bg-white/90",
        outline: "border border-hairline-strong bg-transparent text-ink hover:bg-fill",
        ghost: "text-ink-secondary hover:bg-fill hover:text-ink",
        destructive: "bg-danger text-white hover:bg-danger/90",
        link: "rounded-md text-ocean-ink underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-8 px-3.5 text-[13px] [&_svg]:size-3.5",
        default: "h-9 px-4 text-sm [&_svg]:size-4",
        lg: "h-11 px-6 text-[15px] [&_svg]:size-4",
        icon: "h-9 w-9 [&_svg]:size-4",
        "icon-sm": "h-8 w-8 [&_svg]:size-3.5",
      },
    },
    defaultVariants: {
      variant: "secondary",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = "button", asChild = false, children, ...props }, ref) => {
    if (asChild && React.isValidElement(children)) {
      const child = React.Children.only(children) as React.ReactElement<{
        className?: string;
      }>;
      return React.cloneElement(child, {
        ...props,
        className: cn(buttonVariants({ variant, size }), className, child.props.className),
      });
    }

    return (
      <button
        ref={ref}
        type={type}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      >
        {children}
      </button>
    );
  },
);

Button.displayName = "Button";

export { buttonVariants };
