// Linq settings adapter for the standalone booth app.
//
// - Own Linq settings are structural: token, sender phone number, sender
//   label, chat opt-in, and a master enable flag (disabled by default).
// - checkLinq is a server-side, READ-ONLY sender/phone verification against
//   the Linq partner API. It checks status only — it never reads, logs, or
//   forwards the response body — and fails closed: any gate, error, or
//   non-2xx status disables Linq features rather than enabling anything.
// - No SMS sending exists yet; this module only verifies configuration.

export type LinqSettings = {
  linqToken?: string;
  linqPhone?: string;
  linqSender?: string;
  linqChat?: boolean | string;
  linqEnabled?: boolean;
};

export type LinqCheckResult =
  | { status: "disabled"; ok: false }
  | { status: "incomplete"; ok: false }
  | { status: "ok"; ok: true; statusCode: number; sender: string }
  | { status: "sender_missing"; ok: false; statusCode: number }
  | { status: "http_error"; ok: false; statusCode: number }
  | { status: "error"; ok: false };

export type LinqTransport = (
  url: string,
  init?: RequestInit,
) => Promise<Response>;

const PHONE_NUMBERS_ENDPOINT =
  "https://api.linqapp.com/api/partner/v3/phone_numbers";

export function defaultLinqSettings(): LinqSettings {
  return { linqEnabled: false, linqChat: false };
}

function digits10(v: string): string {
  const d = v.replace(/\D/g, "");
  return d.length > 10 ? d.slice(-10) : d;
}

/**
 * Verify Linq settings server-side. Read-only: one GET, and the response
 * body is parsed only to confirm the configured sending line is actually
 * present in the account's phone_numbers list. Fails closed — missing
 * gates, non-2xx, unknown/missing sender, and transport errors all return
 * ok:false. Never logs or echoes the response body.
 */
export async function checkLinq(
  settings: LinqSettings,
  transport: LinqTransport = fetch,
): Promise<LinqCheckResult> {
  // Gate 1: Linq is opt-in and disabled by default.
  if (settings.linqEnabled !== true) {
    return { status: "disabled", ok: false };
  }
  // Gate 2: all required configuration must be present.
  if (!settings.linqToken || !settings.linqPhone || !settings.linqSender) {
    return { status: "incomplete", ok: false };
  }
  // Fail closed if anything about the call itself goes wrong.
  try {
    const response = await transport(PHONE_NUMBERS_ENDPOINT, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${settings.linqToken}`,
        Accept: "application/json",
      },
    });
    const statusCode = response.status;
    if (statusCode < 200 || statusCode >= 300) {
      return { status: "http_error", ok: false, statusCode };
    }
    const body = (await response.json()) as { phone_numbers?: unknown };
    const rows = Array.isArray(body?.phone_numbers) ? body.phone_numbers : null;
    if (!rows) return { status: "sender_missing", ok: false, statusCode };
    const want = new Set(
      [settings.linqSender, settings.linqPhone]
        .map((v) => digits10(String(v ?? "")))
        .filter((v) => v.length >= 10),
    );
    const found = rows.some((row) => {
      const num = digits10(String((row as { phone_number?: unknown })?.phone_number ?? ""));
      return num.length >= 10 && want.has(num);
    });
    if (!found) return { status: "sender_missing", ok: false, statusCode };
    return { status: "ok", ok: true, statusCode, sender: rows.length ? "matched" : "" };
  } catch {
    return { status: "error", ok: false };
  }
}
