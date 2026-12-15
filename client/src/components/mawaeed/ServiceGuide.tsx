import { useState } from "react";
import { ArrowUpLeft, ChevronLeft } from "lucide-react";
import { Link } from "wouter";
import type { GuidePage } from "@shared/servicePages/guides";
import { ServiceGuideDirectory } from "./ServiceGuideDirectory";
import "@/styles/service-guide.css";

type GuideLink = GuidePage["links"][number];
type GuideCase = NonNullable<GuidePage["guide"]["cases"]>[number];
type GuideFaq = NonNullable<GuidePage["guide"]["faq"]>[number];
type GuideNews = NonNullable<GuidePage["guide"]["news"]>[number];

const isExternal = (href: string) => /^https?:\/\//i.test(href);

function GuideAnchor({ link, className = "" }: { link: GuideLink; className?: string }) {
  const content = <>{link.label}<ChevronLeft size={17} aria-hidden="true" /></>;
  if (isExternal(link.href)) {
    return <a className={`sg-link ${className}`} href={link.href} target="_blank" rel="noopener noreferrer">{content}</a>;
  }
  return <Link href={link.href} className={`sg-link ${className}`}>{content}</Link>;
}

function GuideLinks({ links, className = "" }: { links: GuideLink[]; className?: string }) {
  return <ul className={className}>{links.map((link) => <li key={`${link.href}:${link.label}`}><GuideAnchor link={link} /></li>)}</ul>;
}

function CaseSwitcher({ cases }: { cases: GuideCase[] }) {
  const [selected, setSelected] = useState(0);
  const active = Math.min(selected, Math.max(cases.length - 1, 0));
  return <section className="sg-section sg-case-section" aria-labelledby="sg-case-heading">
    <h2 id="sg-case-heading">اختر حالتك</h2>
    <div className="sg-chooser">
      <div className="sg-case-tabs" role="group" aria-label="اختر حالتك">
        {cases.map((item, index) => <button key={`${item.label}:${index}`} type="button" id={`sg-case-tab-${index}`} aria-pressed={active === index} aria-controls={`sg-case-${index}`} onClick={() => setSelected(index)}>{item.label}<ChevronLeft size={17} aria-hidden="true" /></button>)}
      </div>
      <div className="sg-case-answers" aria-live="polite">
        {cases.map((item, index) => <div key={`${item.title}:${index}`} id={`sg-case-${index}`} role="region" aria-labelledby={`sg-case-tab-${index}`} className={`sg-answer ${active === index ? "is-active" : ""}`} hidden={active !== index}>
          <h3>{item.title}</h3>
          <ol>{item.steps.map((step) => <li key={step}>{step}</li>)}</ol>
          <div className="sg-answer-links">{item.links.map((link) => <GuideAnchor key={link.href} link={link} />)}</div>
        </div>)}
      </div>
    </div>
  </section>;
}

function Faq({ items }: { items: GuideFaq[] }) {
  if (!items.length) return null;
  return <section className="sg-section" aria-labelledby="sg-faq-heading">
    <h2 id="sg-faq-heading">أسئلة شائعة</h2>
    <div className="sg-faq">{items.map((item, index) => <details key={item.question} open={index === 0}>
      <summary>{item.question}</summary><p>{item.answer}</p>
      {item.links.length > 0 && <div className="sg-inline-links">{item.links.map((link) => <GuideAnchor key={link.href} link={link} />)}</div>}
    </details>)}</div>
  </section>;
}

function RelatedNews({ items }: { items: GuideNews[] }) {
  if (!items.length) return null;
  return <section className="sg-section" aria-labelledby="sg-news-heading">
    <h2 id="sg-news-heading">من تغطية سبق</h2>
    <ul className="sg-news">{items.map((item) => <li key={item.href}><a href={item.href}>{item.label}<ChevronLeft size={17} aria-hidden="true" /></a><small>{item.date}{item.archive ? " · من الأرشيف" : ""}</small></li>)}</ul>
  </section>;
}

export function ServiceGuide({ model }: { model: GuidePage }) {
  const { sources, steps, hub, cases = [], faq = [], news = [] } = model.guide;
  const directory = model.id === "guide";
  const topic = Boolean(hub) && !directory;
  return <div className={`sg-page ${topic ? "is-topic" : ""} ${directory ? "is-directory" : ""}`}>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(model.jsonLd).replace(/</g, "\\u003c") }} />
    <nav aria-label="مسار التنقل" className="sg-trail"><Link href="/">الرئيسية</Link><ChevronLeft size={15} aria-hidden="true" />{directory ? <span>دليل الخدمات</span> : <><Link href="/services/guide">دليل سبق</Link><ChevronLeft size={15} aria-hidden="true" /><span>{model.h1}</span></>}</nav>
    {!directory && <header className="sg-header"><p className="sg-eyebrow">دليل سبق للخدمات</p><h1>{model.h1}</h1><p className="sg-intro">{model.description}</p></header>}
    {directory ? <ServiceGuideDirectory model={model} />
      : topic ? <>
        {cases.length > 0 && <CaseSwitcher cases={cases} />}
        <div className="sg-layout">
          <div><Faq items={faq} /></div>
          <aside><RelatedNews items={news} /><h2>خدمات مرتبطة</h2><GuideLinks links={model.links} /></aside>
        </div>
      </>
      : <div className="sg-layout"><div>
        <section className="sg-section"><h2>الخطوات</h2><ol>{steps.map((step) => <li key={step}>{step}</li> )}</ol></section>
        {sources.length > 0 && <section className="sg-section"><h2>المصادر الرسمية</h2><div className="sg-sources">{sources.map((source) => <a className="sg-link sg-source" key={source.href} href={source.href} target="_blank" rel="noopener noreferrer">{source.label}<ArrowUpLeft size={18} aria-hidden="true" /></a>)}</div></section>}
        <Faq items={faq} /><RelatedNews items={news} />
      </div><aside><h2>روابط مرتبطة</h2><GuideLinks links={model.links} /></aside></div>}
    {!directory && <p className="sg-review">آخر مراجعة <time dateTime={model.dateModified}>{model.dateModifiedLabel}</time></p>}
  </div>;
}
