/**
 * Minimal Google Drive v3 client over fetch. With the `drive.file` scope it can only see files
 * Aturan created itself. Files are never shared: no permissions are ever set, so they stay
 * private to the user's own Drive.
 */
import type { Fetch } from "@/lib/drive/google";

const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const FIELDS = "id,name,md5Checksum,size,webViewLink,trashed";
export const FOLDER_MIME = "application/vnd.google-apps.folder";

export type DriveFile = { id: string; name: string; md5Checksum?: string; size?: string; webViewLink?: string; trashed?: boolean };

export class DriveError extends Error {
  constructor(message: string, readonly status: number, readonly reason: string | null = null) {
    super(message);
    this.name = "DriveError";
  }
  /** The user's Drive is full. Retrying will not help until they free space. */
  get isQuota() {
    return this.reason === "storageQuotaExceeded" || this.reason === "quotaExceeded";
  }
  /** The access token is no longer accepted. */
  get isAuth() {
    return this.status === 401;
  }
}

export interface DriveApi {
  ensureFolderPath(path: string[]): Promise<string>;
  upsertFile(o: { folderId: string; name: string; mimeType: string; data: Uint8Array }): Promise<DriveFile>;
  getFile(id: string): Promise<DriveFile | null>;
  download(id: string): Promise<Uint8Array>;
}

const q = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

type Options = { fetch?: Fetch; sleep?: (ms: number) => Promise<void>; retries?: number };

export function createDriveClient(accessToken: string, opts: Options = {}): DriveApi {
  const f = opts.fetch ?? fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const retries = opts.retries ?? 3;

  async function call(url: string, init: RequestInit = {}): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await f(url, {
          ...init,
          headers: { Authorization: `Bearer ${accessToken}`, ...(init.headers as Record<string, string> | undefined) },
          cache: "no-store",
          signal: AbortSignal.timeout(25_000),
        });
      } catch (e) {
        if (attempt >= retries) throw new DriveError(`Could not reach Google Drive (${e instanceof Error ? e.name : "error"}).`, 0);
        await sleep(400 * 2 ** attempt);
        continue;
      }
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        await sleep(400 * 2 ** attempt);
        continue;
      }
      if (res.ok) return res;
      let reason: string | null = null;
      try {
        const body = (await res.json()) as { error?: { errors?: Array<{ reason?: string }> } };
        reason = body.error?.errors?.[0]?.reason ?? null;
      } catch { /* not JSON */ }
      throw new DriveError(`Google Drive returned ${res.status}${reason ? ` (${reason})` : ""}.`, res.status, reason);
    }
  }

  async function findOne(name: string, parentId: string | null, folderOnly: boolean): Promise<DriveFile | null> {
    const parts = [`name = ${q(name)}`, "trashed = false"];
    if (parentId) parts.push(`${q(parentId)} in parents`);
    if (folderOnly) parts.push(`mimeType = ${q(FOLDER_MIME)}`);
    const url = `${API}/files?${new URLSearchParams({ q: parts.join(" and "), fields: `files(${FIELDS})`, pageSize: "10", spaces: "drive" })}`;
    const res = await call(url);
    const json = (await res.json()) as { files?: DriveFile[] };
    return json.files?.[0] ?? null;
  }

  async function createFolder(name: string, parentId: string | null): Promise<string> {
    const res = await call(`${API}/files?fields=id`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, mimeType: FOLDER_MIME, ...(parentId ? { parents: [parentId] } : {}) }),
    });
    return ((await res.json()) as { id: string }).id;
  }

  function multipart(metadata: Record<string, unknown>, mimeType: string, data: Uint8Array) {
    const boundary = `aturan-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    const enc = new TextEncoder();
    const head = enc.encode(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    );
    const tail = enc.encode(`\r\n--${boundary}--`);
    const body = new Uint8Array(head.length + data.length + tail.length);
    body.set(head, 0);
    body.set(data, head.length);
    body.set(tail, head.length + data.length);
    return { body, contentType: `multipart/related; boundary=${boundary}` };
  }

  return {
    async ensureFolderPath(path) {
      let parent: string | null = null;
      for (const name of path) {
        const existing: DriveFile | null = await findOne(name, parent, true);
        parent = existing ? existing.id : await createFolder(name, parent);
      }
      if (!parent) throw new Error("Empty folder path.");
      return parent;
    },

    async upsertFile({ folderId, name, mimeType, data }) {
      const existing = await findOne(name, folderId, false);
      if (existing) {
        const { body, contentType } = multipart({ name }, mimeType, data);
        const res = await call(`${UPLOAD}/files/${encodeURIComponent(existing.id)}?uploadType=multipart&fields=${FIELDS}`, {
          method: "PATCH",
          headers: { "Content-Type": contentType },
          body: body as BodyInit,
        });
        return (await res.json()) as DriveFile;
      }
      const { body, contentType } = multipart({ name, parents: [folderId] }, mimeType, data);
      const res = await call(`${UPLOAD}/files?uploadType=multipart&fields=${FIELDS}`, {
        method: "POST",
        headers: { "Content-Type": contentType },
        body: body as BodyInit,
      });
      return (await res.json()) as DriveFile;
    },

    async getFile(id) {
      try {
        const res = await call(`${API}/files/${encodeURIComponent(id)}?fields=${FIELDS}`);
        const file = (await res.json()) as DriveFile;
        return file.trashed ? null : file;
      } catch (e) {
        if (e instanceof DriveError && e.status === 404) return null;
        throw e;
      }
    },

    async download(id) {
      const res = await call(`${API}/files/${encodeURIComponent(id)}?alt=media`);
      return new Uint8Array(await res.arrayBuffer());
    },
  };
}
