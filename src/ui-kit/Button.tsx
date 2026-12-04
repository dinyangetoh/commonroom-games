import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "inverse" | "card";

const VARIANT: Record<Variant, string> = {
  primary: "bg-a-ws text-on-accent",
  inverse: "bg-inverse text-on-inverse",
  card: "bg-card text-ink",
};

const SIZE = {
  lg: "min-h-[66px] px-6 text-[23px]",
  md: "min-h-[56px] px-5 text-lg",
} as const;

interface CommonProps {
  variant?: Variant;
  size?: keyof typeof SIZE;
  className?: string;
  children: ReactNode;
}

/** Storybook "press-able block" button: ink outline, solid shadow, sinks when pressed. */
export function Button({
  variant = "primary",
  size = "lg",
  className = "",
  children,
  ...rest
}: CommonProps & Omit<ComponentProps<"button">, "className" | "children">) {
  return (
    <button
      type="button"
      {...rest}
      className={`sb-button disabled:opacity-50 disabled:pointer-events-none ${VARIANT[variant]} ${SIZE[size]} ${className}`}
    >
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = "primary",
  size = "lg",
  className = "",
  children,
  ...rest
}: CommonProps & Omit<ComponentProps<typeof Link>, "className" | "children">) {
  return (
    <Link {...rest} className={`sb-button ${VARIANT[variant]} ${SIZE[size]} ${className}`}>
      {children}
    </Link>
  );
}
