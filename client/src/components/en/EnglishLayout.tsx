import { ReactNode, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { EnglishHeader } from "./EnglishHeader";

interface EnglishLayoutProps {
  children: ReactNode;
}

interface User {
  id: string;
  email: string;
  name?: string | null;
  role?: string;
  profileImageUrl?: string | null;
}

export function EnglishLayout({ children }: EnglishLayoutProps) {
  // Set LTR direction and English language on <html> so portaled Radix menus,
  // sheets, and dialogs inherit the right direction; restore on unmount.
  useEffect(() => {
    const previousDir = document.documentElement.dir;
    const previousLang = document.documentElement.lang;
    document.documentElement.dir = "ltr";
    document.documentElement.lang = "en";

    return () => {
      document.documentElement.dir = previousDir || "rtl";
      document.documentElement.lang = previousLang || "ar";
    };
  }, []);

  const { data: user } = useQuery<User>({
    queryKey: ["/api/auth/user"],
    retry: false,
  });

  return (
    <div className="min-h-screen flex flex-col bg-background" dir="ltr" lang="en">
      <EnglishHeader user={user} />
      <main className="flex-1 flex flex-col">{children}</main>
    </div>
  );
}
