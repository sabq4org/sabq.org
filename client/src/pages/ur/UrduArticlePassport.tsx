import { useEffect } from "react";
import { ArticlePassportPage } from "@/components/passport/ArticlePassportPage";

export default function UrduArticlePassport() {
  // This page does not use UrduLayout, so set <html lang> here; restore on leave.
  useEffect(() => {
    const previousLang = document.documentElement.lang;
    document.documentElement.lang = "ur";
    return () => {
      document.documentElement.lang = previousLang || "ar";
    };
  }, []);
  return <ArticlePassportPage language="ur" />;
}
