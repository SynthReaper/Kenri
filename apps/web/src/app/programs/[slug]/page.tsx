import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { displayDate, programs } from "../../../lib/programs";
import { saveProgramHref, workspaceKey } from "../../../lib/cloud-programs";
import { EligibilityCheck } from "./eligibility-check";
import { CategoryIcon, Icon } from "../../ui-icon";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return programs.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const program = programs.find((item) => item.slug === slug);
  return program ? { title: `${program.title} | Kenri`, description: program.description } : {};
}

export default async function ProgramPage({ params }: Props) {
  const { slug } = await params;
  const program = programs.find((item) => item.slug === slug);
  if (!program) notFound();

  return (
    <main id="main" className="shell detail">
      <Link className="back-link" href="/#browse"><Icon name="back" /> All programs</Link>
      <section className="detail-intro">
        <div className="detail-meta"><CategoryIcon category={program.category} /><p className="eyebrow">{program.region} <span aria-hidden="true">·</span> {program.category}</p></div>
        <h1>{program.title}</h1>
        <p>{program.description}</p>
        {workspaceKey && <Link className="button secondary detail-save" href={saveProgramHref(slug)} prefetch={false}>Save for later</Link>}
      </section>
      <div className={program.check ? "detail-grid" : "detail-grid guidance-only"}>
        {program.check && <EligibilityCheck key={slug} program={slug} check={program.check} />}
        <aside className="panel guidance" aria-labelledby="guidance-heading">
          <span className="guidance-icon"><Icon name="book" /></span>
          <h2 id="guidance-heading">Official guidance</h2>
          {program.check && <p>{program.check.scope}</p>}
          <p>{program.check?.next ?? `Use ${program.authority} to check up-to-date requirements and how to get support.`}</p>
          {program.apply && <a className="button primary" href={program.apply} rel="noreferrer">Go to official service <Icon name="external" /></a>}
          <a className="official-link" href={program.source} rel="noreferrer">Read the guidance from {program.authority} <Icon name="external" /></a>
          <p className="source-date">
            {program.slug.startsWith("govuk-") ? "Catalog fetched" : "Source checked"}{" "}
            <time dateTime={program.sourceChecked}>{displayDate(program.sourceChecked)}</time>
          </p>
          {program.slug.startsWith("govuk-") && (
            <p className="source-date">Contains public sector information licensed under the <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" rel="noreferrer">Open Government Licence v3.0</a>.</p>
          )}
        </aside>
      </div>
    </main>
  );
}
