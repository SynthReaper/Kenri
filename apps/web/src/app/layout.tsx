import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kenri | Public benefit checks",
  description:
    "Check published eligibility conditions privately in your browser.",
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
          content="default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none';"
        />
        <link rel="manifest" href="/manifest.webmanifest" />
        <script src="/kenri-wasm-runtime.js" />
      </head>
      <body>{children}</body>
    </html>
  );
}
