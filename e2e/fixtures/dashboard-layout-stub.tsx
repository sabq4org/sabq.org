import type { ReactNode } from 'react';

/** بديل للوحة التحكم في الاختبار: يعرض المحتوى داخل حاوية تمرير مثل DashboardLayout. */
export function DashboardLayout({ children }: { children: ReactNode }) {
  return <div style={{ height: '100vh', overflowY: 'auto' }} data-testid="dashboard-scroll">{children}</div>;
}
