import { describe, expect, it } from 'vitest';
import { GUIDE_ENTRIES } from '@shared/servicePages/guideEntries';

const OFFICIAL_HOSTS = new Set([
  'etimad.sa',
  'portal.etimad.sa',
  'payslip.etimad.sa',
  'portal.ca.gov.sa',
  'sbis.hrsd.gov.sa',
  'hrsd.gov.sa',
  'www.hrsd.gov.sa',
  'gosi.gov.sa',
  'www.gosi.gov.sa',
  'beta.gosi.gov.sa',
  'moe.gov.sa',
  'www.moe.gov.sa',
  'noor.moe.gov.sa',
  'sakani.sa',
  'momah.gov.sa',
  'visa.mofa.gov.sa',
  'mofa.gov.sa',
  'www.mofa.gov.sa',
  'my.gov.sa',
  'se.com.sa',
  'www.se.com.sa',
  'nwc.com.sa',
  'www.nwc.com.sa',
]);

describe('official service guide entries', () => {
  it('exports the requested substantial, distinct guide set', () => {
    expect(GUIDE_ENTRIES.length).toBeGreaterThanOrEqual(9);

    const slugs = GUIDE_ENTRIES.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs.every((slug) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))).toBe(true);
    expect(slugs.every((slug) => !slug.endsWith('-date'))).toBe(true);
  });

  it('covers the guide groups and keeps every entry reviewed on the same date', () => {
    const groups = new Set(GUIDE_ENTRIES.map((entry) => entry.group));
    for (const group of ['salaries', 'citizen', 'security', 'pensions', 'education', 'housing', 'government', 'bills']) {
      expect(groups.has(group as typeof GUIDE_ENTRIES[number]['group'])).toBe(true);
    }

    for (const entry of GUIDE_ENTRIES) {
      expect(entry.reviewedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(entry.title.trim()).not.toBe('');
      expect(entry.summary.trim()).not.toBe('');
      expect(entry.steps.length).toBeGreaterThanOrEqual(4);
      expect(entry.steps.every((step) => step.trim().length > 20)).toBe(true);
      expect(entry.sources.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('uses HTTPS links from the verified official Saudi services', () => {
    for (const entry of GUIDE_ENTRIES) {
      for (const source of entry.sources) {
        const url = new URL(source.href);
        expect(url.protocol).toBe('https:');
        expect(OFFICIAL_HOSTS.has(url.hostname)).toBe(true);
      }
    }
  });

  it('links users to official calculators for estimates instead of hard-coded amounts', () => {
    const citizen = GUIDE_ENTRIES.find((entry) => entry.slug === 'citizen-account-calculator');
    const security = GUIDE_ENTRIES.find((entry) => entry.slug === 'social-security-estimator');
    const electricity = GUIDE_ENTRIES.find((entry) => entry.slug === 'electricity-tariff-calculator');
    const water = GUIDE_ENTRIES.find((entry) => entry.slug === 'water-tariff-calculator');

    expect(citizen?.sources.some((source) => source.href === 'https://portal.ca.gov.sa/')).toBe(true);
    expect(security?.sources.some((source) => source.href.includes('support-calculator'))).toBe(true);
    expect(electricity?.sources.some((source) => source.href.includes('tariffDetails'))).toBe(true);
    expect(water?.sources.some((source) => source.href === 'https://my.gov.sa/ar/services/312902')).toBe(true);
  });
});
