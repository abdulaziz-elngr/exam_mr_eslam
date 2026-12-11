import "./globals.css";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Step Forward · Online Exam",
  description: "Step Forward English Teacher — online exam platform",
  robots: { index: false, follow: false },
  // يمنع ترجمة جوجل كروم من ترجمة الصفحة
  other: { google: "notranslate" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="en" translate="no" className="notranslate"><body translate="no" className="notranslate">{children}</body></html>);
}
