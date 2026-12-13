import { useState } from "react";
import { ArrowUpLeft, ChevronDown, ChevronLeft, Search } from "lucide-react";
import { Link } from "wouter";
import type { GuidePage } from "@shared/servicePages/guides";
import { normalizeArabicTitle } from "@shared/servicePages/articleLink";
import "@/styles/service-guide.css";

function GuideDirectory({ groups }: { groups: GuidePage["guide"]["groups"] }) {
  const [query, setQuery] = useState("");
  const words = normalizeArabicTitle(query).split(" ").filter(Boolean);
  const matches = groups.map((group) => ({
    ...group,
    links: group.links.filter((link) => {
      const text = normalizeArabicTitle(`${group.title} ${link.label}`);
      return words.every((word) => text.includes(word));
    }),
  })).filter((group) => group.links.length);
  return (
    <>
      <label className="sg-search">
        <Search size={19} aria-hidden="true" />
        <input type="search" aria-label="ابحث عن موعد أو خدمة" placeholder="ابحث عن موعد أو خدمة"
          value={query} onChange={(e) => setQuery(e.currentTarget.value)} />
      </label>
      {matches.length === 0 && <p role="status" className="sg-empty">
        لم نجد خدمة بهذا الاسم. <button type="button" onClick={() => setQuery("")}>عرض كل الخدمات</button>
      </p>}
      {matches.map((group) => (
        <details key={group.title + (words.length ? "-search" : "")} className="sg-topic" open={words.length ? true : undefined}>
          <summary>
            <span>{group.title}<small>{group.summary}</small></span>
            <ChevronDown size={20} aria-hidden="true" />
          </summary>
          <GuideLinks links={group.links} />
        </details>
      ))}
    </>
  );
}

function GuideLinks({ links }: { links: GuidePage["links"] }) {
  return <ul>{links.map((link) => (
    <li key={link.href}><Link href={link.href} className="sg-link">{link.label}<ChevronLeft size={17} aria-hidden="true" /></Link></li>
  ))}</ul>;
}

export function ServiceGuide({ model }: { model: GuidePage }) {
  const { groups, sources, steps } = model.guide;
  const directory = model.id === "guide";
  return (
    <div className="sg-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(model.jsonLd).replace(/</g, "\\u003c") }} />
      <nav aria-label="مسار التنقل" className="sg-trail">
        <Link href="/">الرئيسية</Link><ChevronLeft size={15} aria-hidden="true" />
        {directory ? <span>الخدمات</span> : <Link href="/services/guide">دليل سبق</Link>}
      </nav>
      <h1>{model.h1}</h1>
      <div className="sg-layout">
        <article>
          {directory ? <GuideDirectory groups={groups} /> : (
            <>
              <p className="sg-intro">{model.description}</p>
              <h2>الخطوات</h2>
              <ol>{steps.map((step) => <li key={step}>{step}</li>)}</ol>
              <h2>المصادر الرسمية</h2>
              {sources.map((source) => (
                <a className="sg-link sg-source" key={source.href} href={source.href} target="_blank" rel="noopener noreferrer">
                  {source.label}<ArrowUpLeft size={18} aria-hidden="true" />
                </a>
              ))}
            </>
          )}
          <p className="sg-review">آخر مراجعة <time dateTime={model.dateModified}>{model.dateModifiedLabel}</time></p>
        </article>
        <aside><h2>{directory ? "مواعيدك" : "خدمات ذات صلة"}</h2><GuideLinks links={model.links} /></aside>
      </div>
    </div>
  );
}
