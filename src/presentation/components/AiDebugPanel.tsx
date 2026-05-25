"use client";

import { useEffect, useState } from "react";

interface AssistantLogEntry {
  id: string;
  timestamp: string;
  scope: string;
  event: string;
  requestId?: string;
  details?: Record<string, unknown>;
}

export function AiDebugPanel() {
  const [logs, setLogs] = useState<AssistantLogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadLogs() {
    try {
      setIsLoading(true);
      setError(null);
      const response = await fetch("/api/assistant/logs", {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("Failed to load assistant logs.");
      }

      const payload = (await response.json()) as { logs: AssistantLogEntry[] };
      setLogs(payload.logs);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Failed to load assistant logs.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function clearLogs() {
    try {
      setError(null);
      const response = await fetch("/api/assistant/logs", {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error("Failed to clear assistant logs.");
      }

      setLogs([]);
    } catch (clearError) {
      setError(
        clearError instanceof Error
          ? clearError.message
          : "Failed to clear assistant logs.",
      );
    }
  }

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadLogs();
    }, 0);

    const intervalId = window.setInterval(() => {
      void loadLogs();
    }, 2000);

    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
    };
  }, []);

  return (
    <section className="panel-card ai-debug">
      <div className="panel-card__header">
        <div>
          <p className="eyebrow">Debug logs</p>
          <h2 className="panel-title">AI + data fetch timeline</h2>
        </div>

        <div className="ai-debug__actions">
          <button type="button" className="button-secondary" onClick={() => void loadLogs()}>
            {isLoading ? "Refreshing..." : "Refresh"}
          </button>
          <button type="button" className="button-secondary" onClick={() => void clearLogs()}>
            Clear
          </button>
        </div>
      </div>

      <p className="support-copy">
        Use this while testing to confirm when Voillet calls OpenAI, which tool it
        selects, and when Helius, Jupiter, or RPC reads actually run.
      </p>

      {error ? <p className="inline-error">{error}</p> : null}

      <div className="ai-debug__list">
        {logs.length ? (
          logs.map((log) => (
            <article key={log.id} className="ai-debug__item">
              <div className="ai-debug__item-top">
                <strong>
                  [{log.scope}] {log.event}
                </strong>
                <span>{new Date(log.timestamp).toLocaleTimeString()}</span>
              </div>
              {log.requestId ? (
                <p className="ai-debug__request">request: {log.requestId}</p>
              ) : null}
              {log.details ? (
                <pre className="ai-debug__details">
                  {JSON.stringify(log.details, null, 2)}
                </pre>
              ) : null}
            </article>
          ))
        ) : (
          <p className="empty-copy">No assistant logs yet. Send a message or voice request.</p>
        )}
      </div>
    </section>
  );
}
