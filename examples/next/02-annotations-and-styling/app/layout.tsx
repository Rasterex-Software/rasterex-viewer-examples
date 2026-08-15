import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rasterex Next Annotations & Styling",
  description: "A Next.js Rasterex viewer annotations and styling example.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
