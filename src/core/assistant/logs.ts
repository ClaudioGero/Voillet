export interface AssistantLogEntry {
  id: string;
  timestamp: string;
  scope: string;
  event: string;
  requestId?: string;
  details?: Record<string, unknown>;
}

export interface AssistantLogContext {
  requestId?: string;
}

const MAX_ASSISTANT_LOGS = 200;
const assistantLogs: AssistantLogEntry[] = [];

export function createAssistantRequestId(): string {
  return `req_${crypto.randomUUID()}`;
}

export function logAssistantEvent(
  scope: string,
  event: string,
  details?: Record<string, unknown>,
  context?: AssistantLogContext,
) {
  const entry: AssistantLogEntry = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    scope,
    event,
    requestId: context?.requestId,
    details,
  };

  assistantLogs.unshift(entry);

  if (assistantLogs.length > MAX_ASSISTANT_LOGS) {
    assistantLogs.length = MAX_ASSISTANT_LOGS;
  }

  console.info(
    `[voillet][${scope}] ${event}`,
    JSON.stringify({
      requestId: context?.requestId ?? null,
      ...details,
    }),
  );
}

export function getAssistantLogs(): AssistantLogEntry[] {
  return [...assistantLogs];
}

export function clearAssistantLogs() {
  assistantLogs.length = 0;
}
