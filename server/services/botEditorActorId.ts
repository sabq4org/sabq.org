import { resolveBotAuthorId } from "./botDraftsService";
import { currentMcpEditorActor } from "./mcp/editorActor";

/** الحساب الفاعل في خدمات المحرر: حساب البوت عبر الموصل، وإلا حساب إسناد «نشر سبق». */
export async function resolveEditorActorId(): Promise<string> {
  return currentMcpEditorActor()?.userId ?? resolveBotAuthorId();
}
