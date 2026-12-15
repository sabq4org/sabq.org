/**
 * متن مقروء للزواحف يُحقن في قشرة SPA عند تعذّر SSR، بنفس حقائق النموذج.
 * بلا ألوان خاصة: التنسيق يأتي من صفحة المقال في الواجهة.
 */

import { compactServiceOccurrenceTitle, stripDisplayedSourceSentence } from "../mawaeed/display";
import type { GuidePage } from "./guides";
import type { ServicePageModel } from "./present";
import type { RelatedArticleLink } from "./related";

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export function renderServiceSemanticHtml(
  model: ServicePageModel,
  related: RelatedArticleLink[] = [],
): string {
  const answer = answerHtml(model);
  const procedures = (model.guideLinks ?? []).map((link) => `<p><a href="${esc(link.href)}">${esc(link.label)}</a></p>`).join("");
  const changes = (model.changes ?? []).map((item) =>
    `<li>${esc(item.from)} ← ${esc(item.to)}. ${esc(item.reason)} <a href="${esc(item.sourceUrl)}">${esc(item.sourceTitle)}</a></li>`).join("");
  const defaultPast = model.tone === "school" ? "انتهت" : "صُرفت";
  const rows = (model.rows || []).filter((row) => !row.isNext)
    .map((row) => {
      const mark = row.isPast ? row.pastLabel || defaultPast : row.certaintyLabel;
      const title = compactServiceOccurrenceTitle(row.title, row.startsOn, model.tone);
      return `<li>${title ? `<h3>${esc(title)}</h3>` : ""}<p><time datetime="${esc(row.startsOn)}">${esc(row.gregorianLabel)}</time></p><p>${esc(row.hijriLabel)}</p><p>${esc(mark)}</p></li>`;
    })
    .join("");
  const calendar = model.calendarHref
    ? `<p><a href="${esc(model.calendarHref)}">أضف المواعيد القادمة إلى التقويم</a></p>`
    : "";
  const explanation = (model.explanation || []).map((paragraph) => `<p>${esc(paragraph)}</p>`).join("");
  const faq = (model.faq || [])
    .map((item) => `<h3>${esc(item.question)}</h3><p>${esc(stripDisplayedSourceSentence(item.answer))}</p>`)
    .join("");
  const news = related.map((item) => `<li><a href="${esc(item.href)}">${esc(item.title)}</a></li>`).join("");
  const links = (model.links || []).map((item) => `<li><a href="${esc(item.href)}">${esc(item.label)}</a></li>`).join("");
  const jsonLd = model.jsonLd ? `<script type="application/ld+json">${safeJson(model.jsonLd)}</script>` : "";
  const badge = model.next ? `<p>${esc(model.next.certaintyLabel)}</p>` : "";
  return `<article dir="rtl"><h1>${esc(model.h1)}</h1>${badge}${answer}${calendar}${procedures}<h2>بقية المواعيد</h2><ol>${rows}</ol>${changes ? `<h2>سجل تغييرات الصرف</h2><ul>${changes}</ul>` : ""}<h2>كيف يُحدَّد الموعد</h2>${explanation}${news ? `<h2>من أخبار سبق</h2><ul>${news}</ul>` : ""}${faq ? `<h2>أسئلة شائعة</h2>${faq}` : ""}<ul>${links}</ul><p><time datetime="${esc(model.dateModified)}">${esc(model.dateModifiedLabel)}</time></p>${jsonLd}</article>`;
}

function answerHtml(model: ServicePageModel): string {
  if (!model.next) return `<p id="answer">${esc(model.leadPrefix)}</p>`;
  const next = model.next;
  const hint = next.expectedHint
    ? `<p>${esc(next.expectedHint.replace(/^متوقع:\s*/, ""))}</p>`
    : "";
  const source = next.sourceTitle && /^https?:\/\//i.test(next.sourceUrl)
    ? `<p>المصدر <a href="${esc(next.sourceUrl)}">${esc(next.sourceTitle)}</a></p>` : "";
  const rule = model.shiftRule ? `<p>${esc(model.shiftRule)}</p>` : "";
  return `<p id="answer">${esc(model.leadPrefix)} <time datetime="${esc(next.startsOn)}">${esc(next.gregorianLabel)}</time> الموافق ${esc(next.hijriLabel)}، ${next.isOngoing ? `<strong>${esc(next.countdownText)}</strong>` : `<strong data-countdown data-date="${esc(next.startsOn)}" data-today="${esc(next.todayLabel)}">${esc(next.countdownText)}</strong>`}.</p>${hint}${rule}${source}`;
}

export function renderGuideSemanticHtml(model: GuidePage): string {
  const links = (items: GuidePage["links"]) => items.map(({ href, label }) =>
    `<li><a href="${esc(href)}">${esc(label)}</a></li>`).join("");
  const groups = model.guide.groups.map((group) =>
    `<h2>${esc(group.title)}</h2><ul>${links(group.hub ? [group.hub, ...group.links] : group.links)}</ul>`).join("");
  const steps = model.guide.steps.map((text) => `<li>${esc(text)}</li>`).join("");
  const cases = model.guide.cases?.map(item =>
    `<section><h2>${esc(item.label)}</h2><h3>${esc(item.title)}</h3><ol>${item.steps.map(step => `<li>${esc(step)}</li>`).join("")}</ol><ul>${links(item.links)}</ul></section>`).join("") ?? "";
  const faq = model.guide.faq?.map(item =>
    `<details><summary>${esc(item.question)}</summary><p>${esc(item.answer)}</p><ul>${links(item.links)}</ul></details>`).join("") ?? "";
  const news = model.guide.news?.map(item =>
    `<li><a href="${esc(item.href)}">${esc(item.label)}</a> ${esc(item.date)}${item.archive ? " · من الأرشيف" : ""}</li>`).join("") ?? "";
  return `<article dir="rtl"><h1>${esc(model.h1)}</h1><p>${esc(model.description)}</p>${groups}
    ${steps ? `<h2>الخطوات</h2><ol>${steps}</ol><h2>المصادر الرسمية</h2><ul>${links(model.guide.sources)}</ul>` : ""}
    ${cases}${faq}${news ? `<h2>من تغطية سبق</h2><ul>${news}</ul>` : ""}
    <ul>${links(model.links)}</ul><time datetime="${esc(model.dateModified)}">${esc(model.dateModifiedLabel)}</time>
    <script type="application/ld+json">${safeJson(model.jsonLd)}</script></article>`;
}
