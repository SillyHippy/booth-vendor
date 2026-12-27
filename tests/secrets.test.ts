import { describe, expect, test } from "bun:test";

describe("sealSettings / openSettings", () => {
  test("roundtrips a JSON settings payload", async () => {
    const { sealSettings, openSettings } = await import("../src/secret-settings");
    const json = JSON.stringify({ linqToken: "tok_abc", linqChat: false });
    const sealed = await sealSettings(json, "settings-key-demo");
    expect(typeof sealed).toBe("string");
    expect(sealed).not.toBe(json);
    const opened = await openSettings(sealed, "settings-key-demo");
    expect(opened).toBe(json);
  });

  test("uses a unique IV per write: same input yields different ciphertext", async () => {
    const { sealSettings } = await import("../src/secret-settings");
    const json = '{"linqToken":"t"}';
    const a = await sealSettings(json, "k");
    const b = await sealSettings(json, "k");
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThan(0);
  });

  test("never leaks plaintext JSON in the sealed string", async () => {
    const { sealSettings } = await import("../src/secret-settings");
    const secret = "linqToken-ZZZ-SUPER-SECRET-VALUE";
    const sealed = await sealSettings(JSON.stringify({ v: secret }), "k");
    expect(sealed).not.toContain(secret);
    expect(sealed).not.toContain("linqToken");
  });

  test("wrong key fails to open", async () => {
    const { sealSettings, openSettings } = await import("../src/secret-settings");
    const sealed = await sealSettings('{"x":1}', "right-key");
    expect(openSettings(sealed, "wrong-key")).rejects.toThrow();
  });

  test("tampered ciphertext fails to open (GCM auth)", async () => {
    const { sealSettings, openSettings } = await import("../src/secret-settings");
    const sealed = await sealSettings('{"x":1}', "k");
    const tampered =
      sealed.slice(0, sealed.length - 2) +
      (sealed.endsWith("AA") ? "BB" : "AA");
    expect(openSettings(tampered, "k")).rejects.toThrow();
  });

  test("openSettings rejects malformed input", async () => {
    const { openSettings } = await import("../src/secret-settings");
    expect(openSettings("not-a-sealed-string", "k")).rejects.toThrow();
  });
});

describe("checkLinq (fail-closed server-side adapter)", () => {
  type Transport = (url: string, init?: RequestInit) => Promise<Response>;

  const fullSettings = {
    linqToken: "linq_pat_token",
    linqPhone: "+15551230000",
    linqSender: "Booth",
    linqChat: false,
    linqEnabled: true,
  };

  function mockTransport(
    status: number,
  ): { calls: { url: string; init?: RequestInit }[]; transport: Transport } {
    const calls: { url: string; init?: RequestInit }[] = [];
    return {
      calls,
      transport: (url, init) => {
        calls.push({ url, init });
        return Promise.resolve(
          new Response(
            status === 200 ? JSON.stringify({ phone_numbers: [{ phone_number: "+15551230000" }] }) : null,
            { status, headers: { "Content-Type": "application/json" } },
          ),
        );
      },
    };
  }

  test("disabled when linqEnabled is not true, with zero transport calls", async () => {
    const { checkLinq } = await import("../src/linq");
    const { calls, transport } = mockTransport(200);
    const result = await checkLinq(
      { ...fullSettings, linqEnabled: false },
      transport,
    );
    expect(result).toEqual({ status: "disabled", ok: false });
    expect(calls.length).toBe(0);
    const resultDefault = await checkLinq({}, transport);
    expect(resultDefault).toEqual({ status: "disabled", ok: false });
    expect(calls.length).toBe(0);
  });

  test("incomplete when enabled but token/phone/sender missing, zero calls", async () => {
    const { checkLinq } = await import("../src/linq");
    const { calls, transport } = mockTransport(200);
    expect(
      await checkLinq(
        { ...fullSettings, linqToken: undefined },
        transport,
      ),
    ).toEqual({ status: "incomplete", ok: false });
    expect(
      await checkLinq(
        { ...fullSettings, linqPhone: undefined },
        transport,
      ),
    ).toEqual({ status: "incomplete", ok: false });
    expect(
      await checkLinq(
        { ...fullSettings, linqSender: undefined },
        transport,
      ),
    ).toEqual({ status: "incomplete", ok: false });
    expect(calls.length).toBe(0);
  });

  test("enabled+complete makes exactly one read-only GET to the https endpoint", async () => {
    const { checkLinq } = await import("../src/linq");
    const { calls, transport } = mockTransport(200);
    const result = await checkLinq(fullSettings, transport);
    expect(result.ok).toBe(true);
    expect(result.status).toBe("ok");
    expect(result.statusCode).toBe(200);
    expect(calls.length).toBe(1);
    const call = calls[0];
    expect(call.url.startsWith("https://")).toBe(true);
    expect(call.url).toContain("api.linqapp.com/api/partner/v3/phone_numbers");
    expect((call.init?.method ?? "GET").toUpperCase()).toBe("GET");
    expect(String((call.init?.headers as Record<string, string>)?.Authorization ?? "")).toContain(
      "linq_pat_token",
    );
    expect(call.init?.body).toBeUndefined();
  });

  test("200 ok, 401 fail-closed, transport throw fails closed", async () => {
    const { checkLinq } = await import("../src/linq");
    const ok = mockTransport(200);
    expect((await checkLinq(fullSettings, ok.transport)).ok).toBe(true);
    const unauth = mockTransport(401);
    expect(await checkLinq(fullSettings, unauth.transport)).toEqual({
      status: "http_error",
      ok: false,
      statusCode: 401,
    });
    const result = await checkLinq(fullSettings, async () => {
      throw new Error("network down");
    });
    expect(result.ok).toBe(false);
    expect(result.status).toBe("error");
  });

  test("200 without the configured sending line is not connected", async () => {
    const { checkLinq } = await import("../src/linq");
    const transport: Transport = () =>
      Promise.resolve(
        new Response(JSON.stringify({ phone_numbers: [{ phone_number: "+15550000000" }] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const result = await checkLinq(fullSettings, transport);
    expect(result.ok).toBe(false);
    expect(result.status).toBe("sender_missing");
  });
});
