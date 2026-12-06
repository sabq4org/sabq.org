import { eq } from "drizzle-orm";
import { articles, enArticles, urArticles } from "@shared/schema";
import { db } from "../../db";

/** حالة المقال (قراءة فقط) لحارس «تعديل المنشور حساس» في الموصل. */
export async function loadArticleStatusForMcp(language: "ar" | "en" | "ur", id: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return null;
  const table = language === "en" ? enArticles : language === "ur" ? urArticles : articles;
  const [row] = await db.select({ status: table.status }).from(table).where(eq(table.id, id)).limit(1);
  return row?.status ?? null;
}
