import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import "./pro.css";
export const metadata: Metadata = {
  title: "Open Agent AI — Your autonomous engineering partner",
  description:
    "Plan, code, test, and ship with an autonomous AI engineering team. Connect your models, repositories, and cloud sandboxes.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
