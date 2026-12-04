export type TelegramSendResult =
  | { ok: true }
  | { ok: false; retryAfterSec?: number; error: string };

export interface TelegramSender {
  sendMessage(chatId: number | string, text: string): Promise<TelegramSendResult>;
}

export function createHttpTelegramSender(botToken: string): TelegramSender {
  return {
    async sendMessage(chatId, text) {
      if (!botToken) {
        return { ok: false, error: "TELEGRAM_BOT_TOKEN not configured" };
      }
      try {
        const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text,
            disable_web_page_preview: true,
          }),
          signal: AbortSignal.timeout(8000),
        });

        if (res.ok) return { ok: true };

        let retryAfterSec: number | undefined;
        let desc = `HTTP ${res.status}`;
        try {
          const json = (await res.json()) as {
            description?: string;
            parameters?: { retry_after?: number };
          };
          if (json.description) desc = json.description;
          if (json.parameters?.retry_after) retryAfterSec = json.parameters.retry_after;
        } catch {
          // ignore parse failure
        }

        return { ok: false, retryAfterSec, error: desc };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Telegram request failed",
        };
      }
    },
  };
}
