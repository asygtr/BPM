import * as React from "react";
import { cn } from "@/lib/utils";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "destructive" | "outline" | "secondary" | "ghost" | "link" | "link-2";
  size?: "default" | "sm" | "lg" | "icon" | "xs";
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", ...props }, ref) => {
    const baseStyles =
      "focus-ring inline-flex items-center justify-center whitespace-nowrap rounded-[var(--radius-md)] text-sm font-medium shadow-[var(--shadow-xs)] transition-[background-color,border-color,color,box-shadow,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] active:scale-[0.985] disabled:pointer-events-none disabled:opacity-50";

    const variants = {
      default: "border border-primary/10 bg-primary text-primary-foreground hover:bg-primary/92 hover:shadow-[var(--shadow-sm)]",
      destructive: "border border-red-700/15 bg-red-600 text-white hover:bg-red-700 hover:shadow-[var(--shadow-sm)]",
      outline: "border border-[hsl(var(--border-subtle))] bg-[hsl(var(--surface-1))] text-foreground hover:border-[hsl(var(--border-strong))] hover:bg-[hsl(var(--surface-hover))] hover:shadow-[var(--shadow-sm)]",
      secondary: "border border-[hsl(var(--border-subtle))] bg-secondary text-secondary-foreground hover:bg-secondary/88 hover:shadow-[var(--shadow-xs)]",
      ghost: "border border-transparent bg-transparent shadow-none hover:bg-[hsl(var(--surface-hover))] hover:text-accent-foreground",
      link: "text-primary underline-offset-4 hover:underline",
      "link-2": "text-foreground hover:underline",
    };

    const sizes = {
      default: "h-10 px-4 py-2",
      sm: "h-9 rounded-[var(--radius-sm)] px-3",
      lg: "h-11 rounded-[var(--radius-md)] px-8",
      icon: "h-9 w-9 rounded-[var(--radius-md)]",
      xs: "h-8 rounded-[var(--radius-sm)] px-2 text-[11px]",
    };

    return (
      <button
        className={cn(baseStyles, variants[variant], sizes[size], className)}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button };
