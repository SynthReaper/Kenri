import type { Metadata } from "next";
import Link from "next/link";
import { workspaceKey } from "../lib/cloud-programs";
import { Icon } from "./ui-icon";
import { ServiceWorkerRegistrar } from "./sw-register";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kenri | Find public benefits and support",
  description:
    "Find public benefits by country and need, check eligibility privately, and follow official guidance.",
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
          content={`default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; connect-src 'self' https://generativelanguage.googleapis.com https://api.openai.com https://api.anthropic.com; img-src 'self' data:; base-uri 'none'; form-action 'none';`}
        />
        <link rel="manifest" href="/manifest.webmanifest" />
        <script src="/kenri-wasm-runtime.js" />
      </head>
      <body>
        <a href="#main" className="skip">Skip to content</a>
        <header className="site-header">
          <div className="shell header-inner">
            <Link className="brand" href="/"><span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>Kenri</Link>
            <nav aria-label="Main navigation">
              <Link href="/#browse">Programs</Link>
              <Link href="/#updates">Official updates</Link>
            </nav>
            {workspaceKey ? <Link className="button nav-action" href="/workspace/" prefetch={false}>My workspace <Icon name="arrow" /></Link>
              : <Link className="button nav-action" href="/#checks">Private checks <Icon name="arrow" /></Link>}
          </div>
        </header>
        {children}
        <ServiceWorkerRegistrar />
        <footer className="site-footer">
          <div className="shell footer-inner">
            <div>
              <Link className="brand" href="/"><span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>Kenri</Link>
              <p>An independent public benefits directory.</p>
            </div>
            <nav aria-label="Footer navigation">
              <Link href="/#browse">Programs</Link>
              <Link href="/#updates">Official updates</Link>
              {workspaceKey && <Link href="/workspace/" prefetch={false}>Member and contributor workspace</Link>}
              <a href="https://github.com/SynthReaper/Kenri/issues" rel="noreferrer">Project roadmap <Icon name="external" /></a>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
