import { useQuery } from "@tanstack/react-query";
import { PublisherLayout } from "@/components/publisher/PublisherLayout";
import { Num, PageTop, PortalPage } from "@/components/publishers-portal/PortalUi";
import { formatNumber } from "@/lib/format";

interface ProfileOverview {
  publisher: {
    agencyName: string;
    kind?: string;
    email: string;
    phoneNumber: string;
    logoUrl: string | null;
    commercialRegistration?: string | null;
    taxNumber?: string | null;
    address?: string | null;
  };
  activeCredit: {
    packageName: string;
    totalCredits: number;
    remainingCredits: number;
    isUnlimited?: boolean;
  } | null;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="pp-row">
      <div className="pp-tx">
        <small>{label}</small>
        <b dir={label === "البريد" || label === "الجوال" ? "ltr" : undefined}>{value}</b>
      </div>
    </div>
  );
}

export default function PublisherProfile() {
  const { data, isLoading } = useQuery<ProfileOverview>({
    queryKey: ["/api/publisher/portal/overview"],
  });
  const publisher = data?.publisher;
  const credit = data?.activeCredit ?? null;
  const individual = publisher?.kind === "individual";

  return (
    <PublisherLayout>
      <PortalPage bot="sanad" tips={[]} pageKey="publisher-profile">
        <PageTop
          crumb="حسابي"
          title="بياناتي"
          sub={individual ? "الاسم الذي يظهر تحت أخبارك، وباقتك المتبقية." : "بيانات الجهة كما هي مسجّلة لدى سبق."}
        />
        {isLoading || !publisher ? (
          <div className="pp-hero" style={{ minHeight: 180 }} />
        ) : (
          <>
            <section className="pp-hero compact" data-testid="publisher-profile-hero">
              <div className="pp-idc">
                {publisher.logoUrl ? (
                  <img src={publisher.logoUrl} alt="" style={{ width: 64, height: 64, borderRadius: 18, objectFit: "contain", background: "#fff" }} />
                ) : (
                  <span className="pp-tag t-n">بلا صورة</span>
                )}
                <div style={{ minWidth: 0 }}>
                  <div className="pp-eyebrow">
                    <span className="pp-tag t-b">{individual ? "فرد" : "جهة"}</span>
                    {credit ? <span className="pp-tag t-n">{credit.packageName}</span> : <span className="pp-tag t-a">بلا باقة سارية</span>}
                  </div>
                  <div className="pp-big">
                    <strong style={{ fontSize: 28 }} data-testid="text-profile-name">{publisher.agencyName}</strong>
                  </div>
                </div>
              </div>
              <div className="pp-lic">
                <small>المتبقي من الباقة</small>
                <b className="pp-num" style={{ fontSize: 40 }} data-testid="text-profile-remaining">
                  {credit?.isUnlimited ? "∞" : credit ? <Num>{formatNumber(credit.remainingCredits)}</Num> : "—"}
                </b>
                {credit && !credit.isUnlimited ? <small>من {formatNumber(credit.totalCredits)}</small> : null}
              </div>
            </section>
            <div className="pp-grp" data-testid="publisher-profile-rows">
              <Row label="البريد" value={publisher.email} />
              <Row label="الجوال" value={publisher.phoneNumber} />
              {individual ? (
                <div className="pp-foot">لا سجل تجاري ولا رقم ضريبي لهذا الحساب. الصورة المقترحة يمكن لسبق استبدالها.</div>
              ) : (
                <>
                  {publisher.commercialRegistration ? <Row label="السجل التجاري" value={publisher.commercialRegistration} /> : null}
                  {publisher.taxNumber ? <Row label="الرقم الضريبي" value={publisher.taxNumber} /> : null}
                  {publisher.address ? <Row label="العنوان" value={publisher.address} /> : null}
                </>
              )}
            </div>
          </>
        )}
      </PortalPage>
    </PublisherLayout>
  );
}
