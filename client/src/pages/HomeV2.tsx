import { useHomepageFeed } from "@/hooks/useHomepageFeed";
import Home from "@/pages/Home";

/** /v2 — واجهة سبق كما هي مع بطاقة مزادات إنفاذ، للعرض على العميل قبل اعتمادها في الواجهة الرئيسية. */
export default function HomeV2() {
  const feed = useHomepageFeed();
  return <Home feed={feed} showInfathCard />;
}
