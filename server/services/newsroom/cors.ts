import cors from "cors";
import express, { type RequestHandler } from "express";

// The newsroom is anonymous and read-only, so it does not need credentialed CORS.
export const newsroomCors = cors({
  origin: "*", methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Accept", "Mcp-Protocol-Version", "Mcp-Session-Id", "Last-Event-ID"],
  exposedHeaders: ["RateLimit-Limit", "RateLimit-Remaining", "RateLimit-Reset", "RateLimit-Policy", "Retry-After", "Mcp-Protocol-Version"],
  maxAge: 86400,
});

export const newsroomJson: RequestHandler = (req, res, next) => {
  if (req.method !== "POST") return next();
  if (!req.is("application/json")) return res.status(415).json({ error: "Expected JSON." });
  return express.json({ limit: "16kb" })(req, res, (error?: { status?: number }) => {
    if (error) return res.status(error.status === 413 ? 413 : 400).json({ error: "Invalid payload." });
    return next();
  });
};
