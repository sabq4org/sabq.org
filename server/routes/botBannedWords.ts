/**
 * إضافة الكلمات المحظورة من بوت (Grok Bot): Bearer التوكن المشترك نفسه الذي
 * يستعمله للمسودات (BOT_DRAFTS_API_TOKENS)، والبوتات المسموح لها في
 * BANNED_WORDS_BOT_NAMES (الافتراضي `grok-bot`). التوكنات الشخصية botpub_ لا تُقبل.
 *
 *   GET  /api/internal/bot-banned-words        → الكلمات المفعّلة
 *   POST /api/internal/bot-banned-words        { words: string | string[], note? }
 *
 * ما يضيفه البوت يعمل فورًا ويظهر في اللوحة بعلامة اسم البوت. الإيقاف والحذف من
 * اللوحة فقط.
 */
import { Router, type NextFunction, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import * as Sentry from "@sentry/node";
import { BANNED_WORD_BOT_MAX_WORDS, cleanBannedWordList } from "@shared/publishBannedWords";
import { authenticateBotToken } from "../services/botDraftsService";
import {
  addBannedWordsFromBot,
  listActiveBannedWordsForBot,
} from "../services/publishBannedWordsService";

const BASE = "/api/internal/bot-banned-words";
const router = Router();

type BotRequest = Request & { bannedWordsBot?: string };

/** أسماء البوتات المسموح لها، مفصولة بفواصل. */
export function allowedBannedWordBots(raw = process.env.BANNED_WORDS_BOT_NAMES): Set<string> {
  const names = (raw ?? "grok-bot").split(",").map((name) => name.trim().toLowerCase()).filter(Boolean);
  return new Set(names);
}

router.use(BASE, rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
}));

function requireBannedWordsBot(req: BotRequest, res: Response, next: NextFunction) {
  res.setHeader("Cache-Control", "private, no-store");
  const bot = authenticateBotToken(req.headers.authorization);
  if (!bot) {
    res.setHeader("WWW-Authenticate", 'Bearer realm="sabq-bot-banned-words"');
    return res.status(401).json({ code: "unauthorized", message: "توكن غير صالح" });
  }
  if (!allowedBannedWordBots().has(bot.name.toLowerCase())) {
    return res.status(403).json({ code: "forbidden", message: "هذا البوت لا يملك إضافة الكلمات المحظورة" });
  }
  req.bannedWordsBot = bot.name;
  next();
}

function sendError(res: Response, error: unknown) {
  console.error("[bot-banned-words]", error);
  Sentry.captureException(error, { tags: { subsystem: "publish-banned-words" } });
  res.status(500).json({ code: "server_error", message: "تعذر تنفيذ الطلب" });
}

router.get(BASE, requireBannedWordsBot, async (_req, res) => {
  try {
    res.json({ words: await listActiveBannedWordsForBot() });
  } catch (error) {
    sendError(res, error);
  }
});

router.post(BASE, requireBannedWordsBot, async (req: BotRequest, res) => {
  try {
    const raw = req.body?.words ?? req.body?.word;
    if (Array.isArray(raw) && raw.length > BANNED_WORD_BOT_MAX_WORDS) {
      return res.status(400).json({ code: "validation_error", message: `حتى ${BANNED_WORD_BOT_MAX_WORDS} كلمة في الطلب الواحد` });
    }
    const { words, rejected } = cleanBannedWordList(raw);
    if (words.length === 0) {
      return res.status(400).json({
        code: "validation_error",
        message: "أرسل كلمة أو عبارة من حرفين على الأقل في words",
        rejected,
      });
    }
    const result = await addBannedWordsFromBot({ words, note: req.body?.note, botName: req.bannedWordsBot! });
    res.status(result.added.length > 0 ? 201 : 200).json({
      added: result.added.map((row) => row.word),
      existing: result.existing,
      rejected,
    });
  } catch (error) {
    sendError(res, error);
  }
});

export default router;
