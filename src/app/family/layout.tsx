import type { Metadata } from "next";

export const metadata: Metadata = { title: "Your family" };

export default function FamilyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
