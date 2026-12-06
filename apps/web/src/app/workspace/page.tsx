import type { Metadata } from "next";
import { Workspace } from "./workspace";

export const metadata: Metadata = {
  title: "Workspace dashboard | Kenri",
  robots: { index: false, follow: false },
};

export default function WorkspacePage() {
  return (
    <main id="main" className="shell content workspace">
      <header className="detail-intro">
        <p className="eyebrow">Kenri workspace</p>
        <h1>Your dashboard</h1>
        <p>Save programs for later or help maintain the directory through evidence, review and publication.</p>
      </header>
      <Workspace />
    </main>
  );
}
