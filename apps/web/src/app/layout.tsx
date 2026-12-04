import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kenri (権利) — Local-First Eligibility Engine",
  description:
    "Find out what you qualify for, traced to the cited legal clause, without your data leaving your device.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <meta
          httpEquiv="Content-Security-Policy"
          content="default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self' data:; base-uri 'none';"
        />
        <link rel="manifest" href="/manifest.webmanifest" />
        <script src="/wasm_exec.js" defer />
      </head>
      <body>{children}</body>
    </html>
  );
}
