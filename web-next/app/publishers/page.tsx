import type { Metadata } from "next";
import PublishersLandingClient from "./PublishersLandingClient";

export const metadata: Metadata = {
  title: { absolute: "ناشرو سبق" },
  description: "أرسل أخبار جهتك وبياناتها الصحفية، وتابع حالة كل مادة من لوحة الناشر.",
  alternates: { canonical: "https://sabq.org/publishers" },
  robots: process.env.STAGING_NO_INDEX === "true" ? { index: false, follow: false } : { index: true, follow: true },
};

export default function PublishersPage() {
  const service = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "ناشرو سبق",
    url: "https://sabq.org/publishers",
    description: metadata.description,
    provider: { "@type": "NewsMediaOrganization", name: "صحيفة سبق الإلكترونية", url: "https://sabq.org" },
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(service) }} />
      <PublishersLandingClient />
    </>
  );
}
