import { botEditorOperations } from "@shared/schema";
import { db } from "../db";
import { currentMcpEditorActor } from "./mcp/editorActor";

/** Do not put prompts, credentials or generated content in metadata. */
export async function recordBotEditorOperation(input: {
  actorId: string | null;
  operation: string;
  outcome: "started" | "succeeded" | "failed";
  metadata?: Record<string, string | number | boolean | null>;
}) {
  const mcpActor = currentMcpEditorActor();
  if (mcpActor) {
    // عبر الموصل: الفاعل حساب البوت الفعلي، والقناة mcp.
    await db.insert(botEditorOperations).values({ ...input, actorId: mcpActor.userId, metadata: { originalSource: null, ...input.metadata, actorName: mcpActor.name, channel: "mcp" } });
    return;
  }
  await db.insert(botEditorOperations).values({ ...input, metadata: { actorName: "نشر سبق", originalSource: null, ...input.metadata } });
}
