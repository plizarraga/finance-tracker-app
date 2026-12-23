import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/shared/utils/cn";

// Nada mide menos de 48 px, y la acción principal mide 56.
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-full whitespace-nowrap transition-opacity active:opacity-55 disabled:pointer-events-none disabled:opacity-55",
  {
    variants: {
      variant: {
        primary: "h-14 w-full border border-primary bg-primary-soft font-semibold text-primary",
        destructive:
          "h-14 w-full border border-destructive bg-destructive-soft font-semibold text-destructive",
        outline:
          "h-12 border border-transparent bg-card px-4 text-[15px] font-medium text-foreground",
        text: "h-12 px-4 text-[15px] font-medium text-secondary-foreground",
        icon: "size-12 text-secondary-foreground",
      },
    },
    defaultVariants: { variant: "outline" },
  },
);

type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp data-slot="button" className={cn(buttonVariants({ variant }), className)} {...props} />
  );
}
