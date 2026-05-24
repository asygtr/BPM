import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cn } from "@/lib/utils";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "destructive" | "outline" | "secondary" | "soft" | "success" | "ghost" | "link" | "link-2";
  size?: "default" | "sm" | "lg" | "icon" | "xs";
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    const baseStyles =
      "focus-ring inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-md)] border text-sm font-medium shadow-[var(--shadow-xs)] transition-[background-color,border-color,color,box-shadow,transform,opacity] duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-safe:hover:-translate-y-1 motion-safe:hover:shadow-[var(--shadow-md)] hover:ring-1 hover:ring-[hsl(var(--color-primary)/0.16)] active:translate-y-px active:shadow-[var(--shadow-sm)] disabled:pointer-events-none disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-[var(--shadow-xs)] disabled:hover:ring-0 dark:hover:ring-[hsl(var(--neon-glow)/0.42)]";

    const variants = {
      default: "border-[hsl(var(--color-primary)/0.18)] bg-primary text-primary-foreground",
      destructive: "border-red-700/15 bg-red-600 text-white",
      outline: "border-[hsl(var(--border-subtle))] bg-[hsl(var(--surface-1))] text-foreground",
      secondary: "border-[hsl(var(--border-subtle))] bg-[hsl(var(--surface-2))] text-secondary-foreground",
      soft: "border-[hsl(var(--color-primary)/0.14)] bg-[hsl(var(--color-accent)/0.22)] text-foreground",
      success: "border-emerald-300 bg-emerald-200 text-emerald-950 dark:border-emerald-700/15 dark:bg-emerald-700 dark:text-white",
      ghost: "border-transparent bg-transparent text-muted-foreground shadow-none hover:text-foreground",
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
