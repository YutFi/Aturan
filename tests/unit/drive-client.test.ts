import { describe, expect, it } from "vitest";
import { DriveError, createDriveClient } from "@/lib/drive/client";
import { GrantRevokedError, exchangeCode, refreshAccessToken, revokeToken } from "@/lib/drive/google";

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };

function fakeFetch(handler: (c: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: Call = { url: String(input), method: init?.method ?? "GET", headers: (init?.headers ?? {}) as Record<string, string>, body: init?.body };
    calls.push(call);
    return handler(call);
  }) as typeof fetch;
  return { f, calls };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const noSleep = async () => undefined;

describe("Drive client", () => {
  it("finds or creates each folder in the path and sends the bearer token", async () => {
    const { f, calls } = fakeFetch((c) => {
      if (c.method === "GET" && c.url.includes("name+%3D+%27Aturan%27")) return json({ files: [{ id: "root-aturan", name: "Aturan" }] });
      if (c.method === "GET") return json({ files: [] });
      return json({ id: `new-${calls.length}` });
    });
    const drive = createDriveClient("tok", { fetch: f, sleep: noSleep });
    const id = await drive.ensureFolderPath(["Aturan", "Monthly Reports"]);
    expect(id).toMatch(/^new-/);
    expect(calls[0].headers.Authorization).toBe("Bearer tok");
    const create = calls.find((c) => c.method === "POST")!;
    expect(JSON.parse(String(create.body))).toMatchObject({ name: "Monthly Reports", mimeType: "application/vnd.google-apps.folder", parents: ["root-aturan"] });
  });

  it("escapes quotes in search queries", async () => {
    const { f, calls } = fakeFetch(() => json({ files: [] }));
    const drive = createDriveClient("tok", { fetch: f, sleep: noSleep });
    await drive.upsertFile({ folderId: "fo'lder", name: "it's.csv", mimeType: "text/csv", data: new Uint8Array([1]) }).catch(() => undefined);
    const q = new URL(calls[0].url).searchParams.get("q")!;
    expect(q).toContain("name = 'it\\'s.csv'");
    expect(q).toContain("'fo\\'lder' in parents");
  });

  it("updates an existing file in place and creates a new one otherwise, never setting permissions", async () => {
    let exists = false;
    const { f, calls } = fakeFetch((c) => {
      if (c.method === "GET") return json({ files: exists ? [{ id: "f1", name: "a.csv" }] : [] });
      return json({ id: "f1", name: "a.csv", md5Checksum: "x", size: "1" });
    });
    const drive = createDriveClient("tok", { fetch: f, sleep: noSleep });
    await drive.upsertFile({ folderId: "fo", name: "a.csv", mimeType: "text/csv", data: new Uint8Array([65]) });
    exists = true;
    await drive.upsertFile({ folderId: "fo", name: "a.csv", mimeType: "text/csv", data: new Uint8Array([66]) });
    const writes = calls.filter((c) => c.method !== "GET");
    expect(writes.map((w) => w.method)).toEqual(["POST", "PATCH"]);
    expect(writes[0].url).toContain("uploadType=multipart");
    expect(writes[1].url).toContain("/files/f1?");
    expect(writes[0].headers["Content-Type"]).toMatch(/^multipart\/related; boundary=/);
    expect(calls.some((c) => c.url.includes("permissions"))).toBe(false);
  });

  it("retries temporary errors, then gives up with a clear error", async () => {
    let n = 0;
    const { f } = fakeFetch(() => (++n < 3 ? new Response("", { status: 503 }) : json({ id: "ok" })));
    const drive = createDriveClient("tok", { fetch: f, sleep: noSleep });
    expect(await drive.getFile("x")).toMatchObject({ id: "ok" });
    const always = fakeFetch(() => new Response("", { status: 500 }));
    await expect(createDriveClient("tok", { fetch: always.f, sleep: noSleep }).download("x")).rejects.toBeInstanceOf(DriveError);
    expect(always.calls).toHaveLength(4);
  });

  it("recognises a full Drive and a rejected token", async () => {
    const quota = fakeFetch(() => json({ error: { errors: [{ reason: "storageQuotaExceeded" }] } }, 403));
    const e1 = await createDriveClient("t", { fetch: quota.f, sleep: noSleep }).download("x").catch((e) => e);
    expect(e1).toBeInstanceOf(DriveError);
    expect(e1.isQuota).toBe(true);
    const unauth = fakeFetch(() => json({}, 401));
    const e2 = await createDriveClient("t", { fetch: unauth.f, sleep: noSleep }).download("x").catch((e) => e);
    expect(e2.isAuth).toBe(true);
  });

  it("treats a missing or trashed file as absent", async () => {
    const gone = fakeFetch(() => json({}, 404));
    expect(await createDriveClient("t", { fetch: gone.f, sleep: noSleep }).getFile("x")).toBeNull();
    const trashed = fakeFetch(() => json({ id: "x", name: "n", trashed: true }));
    expect(await createDriveClient("t", { fetch: trashed.f, sleep: noSleep }).getFile("x")).toBeNull();
  });
});

describe("Google token calls", () => {
  const cfg = { clientId: "cid", clientSecret: "secret" };

  it("exchanges a code with the PKCE verifier and requires a refresh token", async () => {
    const idToken = `h.${Buffer.from(JSON.stringify({ email: "me@example.test" })).toString("base64url")}.s`;
    const ok = fakeFetch(() => json({ access_token: "a", refresh_token: "r", scope: "openid email https://www.googleapis.com/auth/drive.file", id_token: idToken }));
    const r = await exchangeCode(cfg, { code: "c", redirectUri: "https://x.test/cb", codeVerifier: "v" }, ok.f);
    expect(r).toMatchObject({ refreshToken: "r", email: "me@example.test" });
    const body = new URLSearchParams(String(ok.calls[0].body));
    expect(body.get("code_verifier")).toBe("v");
    expect(body.get("grant_type")).toBe("authorization_code");

    const noRefresh = fakeFetch(() => json({ access_token: "a", scope: "x" }));
    await expect(exchangeCode(cfg, { code: "c", redirectUri: "u", codeVerifier: "v" }, noRefresh.f)).rejects.toThrow(/offline access/);
    const bad = fakeFetch(() => json({ error: "invalid_grant" }, 400));
    await expect(exchangeCode(cfg, { code: "c", redirectUri: "u", codeVerifier: "v" }, bad.f)).rejects.toThrow(/sign-in failed/);
  });

  it("turns invalid_grant on refresh into a revoked-access error", async () => {
    const revoked = fakeFetch(() => json({ error: "invalid_grant" }, 400));
    await expect(refreshAccessToken(cfg, "r", revoked.f)).rejects.toBeInstanceOf(GrantRevokedError);
    const server = fakeFetch(() => json({ error: "temporarily_unavailable" }, 503));
    await expect(refreshAccessToken(cfg, "r", server.f)).rejects.not.toBeInstanceOf(GrantRevokedError);
    const ok = fakeFetch(() => json({ access_token: "new" }));
    expect(await refreshAccessToken(cfg, "r", ok.f)).toBe("new");
  });

  it("revoking is best effort and never throws", async () => {
    expect(await revokeToken("t", fakeFetch(() => json({}, 200)).f)).toBe(true);
    expect(await revokeToken("t", (async () => { throw new Error("offline"); }) as typeof fetch)).toBe(false);
  });
});
