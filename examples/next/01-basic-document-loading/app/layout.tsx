import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rasterex Next Basic Document Loading",
  description: "A Next.js example for embedding the Rasterex viewer in a TypeScript app.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
