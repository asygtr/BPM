import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cn } from "@/lib/utils";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "destructive" | "outline" | "secondary" | "ghost" | "link" | "link-2";
  size?: "default" | "sm" | "lg" | "icon" | "xs";
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    const baseStyles =
      "focus-ring inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-md)] border text-sm font-medium shadow-[var(--shadow-xs)] transition-[background-color,border-color,color,box-shadow,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] active:translate-y-px disabled:pointer-events-none disabled:opacity-50";

    const variants = {
      default: "border-[hsl(var(--color-primary)/0.18)] bg-primary text-primary-foreground hover:bg-[hsl(var(--color-primary)/0.92)] hover:shadow-[var(--shadow-sm)]",
      destructive: "border-red-700/15 bg-red-600 text-white hover:bg-red-700 hover:shadow-[var(--shadow-sm)]",
      outline: "border-[hsl(var(--border-subtle))] bg-[hsl(var(--surface-1))] text-foreground hover:border-[hsl(var(--border-strong))] hover:bg-[hsl(var(--surface-hover))] hover:shadow-[var(--shadow-sm)]",
      secondary: "border-[hsl(var(--border-subtle))] bg-[hsl(var(--surface-2))] text-secondary-foreground hover:bg-[hsl(var(--surface-hover))] hover:shadow-[var(--shadow-xs)]",
      ghost: "border-transparent bg-transparent text-muted-foreground shadow-none hover:bg-[hsl(var(--surface-hover))] hover:text-foreground",
      link: "border-transparent bg-transparent text-primary underline-offset-4 shadow-none hover:underline",
      "link-2": "border-transparent bg-transparent text-foreground underline-offset-4 shadow-none hover:underline",
    };

    const sizes = {
      default: "h-11 px-4",
      sm: "h-10 px-4",
      lg: "h-12 px-5",
      icon: "h-11 w-11 px-0",
      xs: "h-9 px-3 text-xs",
    };

    return (
      <Comp
        className={cn(baseStyles, variants[variant], sizes[size], className)}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button };
