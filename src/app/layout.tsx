import type { Metadata } from "next";

import "@/app/globals.css";
import { getDesignTokenStyle } from "@/lib/design-tokens";

export const metadata: Metadata = {
  title: "Tracker",
  description: "User-driven Australian retail price tracker.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>): React.JSX.Element {
  return (
    <html lang="en-AU" style={getDesignTokenStyle()}>
      <body>{children}</body>
    </html>
  );
}
