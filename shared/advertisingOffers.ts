export const AD_TITLE = "الإعلان في صحيفة سبق";
export const AD_DESCRIPTION = "أنشئ إعلانك على صحيفة سبق، واختر باقة ظهور وتابع المشاهدات والنقرات من لوحة المعلن.";
export type PublicAdPackage = {
  nameAr: string;
  priceHalalas: number;
  impressions: number;
  bonusImpressions: number;
};

export function describeAdPackage(pkg: PublicAdPackage) {
  const count = (pkg.impressions + pkg.bonusImpressions).toLocaleString("en-US");
  const price = (pkg.priceHalalas / 100).toFixed(2);
  return `${count} ظهور مقابل ${price} ريال قبل ضريبة القيمة المضافة`;
}
