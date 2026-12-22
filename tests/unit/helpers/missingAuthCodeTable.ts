/** جدول auth_codes غير منشأ (42P01): المخزن يتراجع إلى ذاكرة العملية. */
const missing = async (): Promise<never> => {
  throw Object.assign(new Error('relation "auth_codes" does not exist'), { code: "42P01" });
};

export default { tableGet: missing, tableSet: missing, tableSetIfAbsent: missing, tableDelete: missing };
