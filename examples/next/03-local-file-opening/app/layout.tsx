import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rasterex Next Local File Opening",
  description: "Open browser-local files in the Rasterex viewer with Next.js.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
