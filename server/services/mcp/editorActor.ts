import { AsyncLocalStorage } from "node:async_hooks";

/**
 * فاعل الموصل على مسارات المحرر (botNewsEditor): حساب البوت الفعلي لا «نشر سبق».
 * يُضبط في حارس القدرة لطلبات الجسر فقط، فتقرأه سجلات التدقيق والعمليات وخدمات الرأي والصور.
 */
export interface McpEditorActor {
  userId: string;
  name: string;
}

const storage = new AsyncLocalStorage<McpEditorActor>();

export function runAsMcpEditorActor<T>(actor: McpEditorActor, fn: () => T): T {
  return storage.run(actor, fn);
}

export function currentMcpEditorActor(): McpEditorActor | undefined {
  return storage.getStore();
}
