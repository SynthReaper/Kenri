import Link from "next/link";
import { Icon } from "./ui-icon";

export default function NotFound() {
  return (
    <main id="main" className="shell detail">
      <section className="detail-intro">
        <h1>Page unavailable</h1>
        <p>This program page may have moved. You can search the current directory to find official guidance.</p>
        <Link className="button primary" href="/#browse">Browse programs <Icon name="arrow" /></Link>
      </section>
    </main>
  );
}
