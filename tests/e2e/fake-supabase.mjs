// In-memory stand-in for the Supabase REST + auth endpoints Aturan uses, for end-to-end tests.
// Synthetic data only. Never talks to a real Supabase project.
import { createHash } from "node:crypto";
import http from "node:http";

const PORT = Number(process.env.FAKE_SUPABASE_PORT ?? 9998);
const DAY = 86_400_000;
const USER_ID = "00000000-0000-4000-8000-000000000001";
export const KNOWN_SECRET = `atr_${"a".repeat(64)}`;

const iso = (daysAgo, hours = 0) => new Date(Date.now() - daysAgo * DAY - hours * 3_600_000).toISOString();
const row = (n, amount, currency, merchant, category, pm, daysAgo, source = "iOS Shortcut") => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, amount, currency, merchant, category,
  payment_method: pm, source, transaction_date: iso(daysAgo, n % 5),
});

// Same idea as the database trigger: money in another currency is stored as ringgit, with the original kept.
const FX = { USD: 4.4, SGD: 3.3, EUR: 5.15 };
const toMyr = (amount, currency, date) => {
  if (currency === "MYR") return { amount: Number(amount).toFixed(2), currency };
  const rate = FX[currency];
  return { amount: (Math.round(Number(amount) * rate * 100) / 100).toFixed(2), currency: "MYR", original_amount: Number(amount).toFixed(2), original_currency: currency, fx_rate: String(rate), fx_rate_date: date.slice(0, 10), fx_source: "frankfurter" };
};

function seed() {
  return {
    expenses: [
      row(1, "25.90", "MYR", "Synthetic Cafe", "Food & Drink", "Card", 0),
      row(2, "14.90", "MYR", "Demo Ride", "Transport", "GrabPay", 0),
      row(3, "89.50", "MYR", "Sample Online Shop", "Shopping", "Card", 1),
      { ...row(4, "43.96", "MYR", "Demo Streaming", "Entertainment", "Card", 1), original_amount: "9.99", original_currency: "USD", fx_rate: "4.4", fx_rate_date: iso(1).slice(0, 10), fx_source: "frankfurter" },
      row(5, "42.30", "MYR", "Test Grocer", "Groceries", "Card", 2),
      { ...row(6, "250.00", "MYR", "TEST PERSON", "Other", null, 0), entry_type: "income", from_account: "TEST PERSON", to_account: "Maybank" },
      { ...row(7, "50.00", "MYR", "Touch 'n Go eWallet", "Other", null, 0), entry_type: "topup", from_account: "Maybank", to_account: "Touch 'n Go eWallet" },
    ],
    bills: [],
    rules: [],
    taxProfiles: [],
    budgets: [{ id: "b1", category: "Overall", amount: "1500.00", currency: "MYR", period: "monthly" }],
    log: [],
    mode: { status: "connected", failedMonth: false },
    secretUsed: 0,
    rateLimited: false,
    // A finished AutoTrack setup, so the dashboard does not send every test to onboarding.
    autotrack: { user_id: USER_ID, current_step: 6, skipped: false, completed_at: iso(1), banks: ["maybank"], methods: ["sms"], platform: "ios", os_version: "27+", test_code: "SEEDED", test_started_at: iso(1), verify_failed: false, verified_at: iso(1) },
  };
}
let db = seed();

const run = (period, count, ago) => ({
  period, status: "verified", expense_count: count,
  files: ["pdf", "csv", "json"].reduce((o, k) => ({ ...o, [k]: { id: `${k}-${period}`, name: `Aturan_${k}_${period}`, md5: "x", bytes: 1, link: `https://drive.example.test/${k}-${period}` } }), {}),
  summary: {}, error: null, attempts: 1, started_at: iso(ago), finished_at: iso(ago), verified_at: iso(ago),
});

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(body === undefined ? "" : JSON.stringify(body));
}

function applyFilters(rows, query) {
  let out = rows;
  for (const [col, raw] of Object.entries(query)) {
    if (["select", "order", "limit", "offset"].includes(col)) continue;
    for (const cond of [].concat(raw)) {
      const dot = cond.indexOf(".");
      const op = cond.slice(0, dot);
      const val = cond.slice(dot + 1);
      out = out.filter((r) => {
        const v = r[col];
        if (op === "eq") return String(v) === val;
        if (op === "gte") return String(v) >= val;
        if (op === "lt") return String(v) < val;
        if (op === "in") return val.replace(/[()]/g, "").split(",").includes(String(v));
        return true;
      });
    }
  }
  return out;
}

const server = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (d) => (raw += d));
  req.on("end", () => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    const path = url.pathname;
    const query = Object.fromEntries([...new Set(url.searchParams.keys())].map((k) => [k, url.searchParams.getAll(k).length > 1 ? url.searchParams.getAll(k) : url.searchParams.get(k)]));
    const body = raw ? JSON.parse(raw) : null;
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-headers", "*");
    res.setHeader("access-control-allow-methods", "*");
    if (req.method === "OPTIONS") return send(res, 204);

    // test controls
    if (path === "/__reset") { db = seed(); return send(res, 200, { ok: true }); }
    if (path === "/__mode") { Object.assign(db.mode, body); return send(res, 200, db.mode); }
    if (path === "/__state") return send(res, 200, { bills: db.bills, rules: db.rules, taxProfiles: db.taxProfiles, expenses: db.expenses, secretUsed: db.secretUsed, autotrack: db.autotrack });
    if (path === "/__autotrack") { db.autotrack = body?.present === false ? null : { ...db.autotrack, ...body }; return send(res, 200, { ok: true }); }
    if (path === "/__expenses") { db.expenses = body?.rows ?? []; return send(res, 200, { ok: true }); }
    if (path === "/__key") { db.key = body; return send(res, 200, { ok: true }); }
    if (path === "/__android") { db.android = body?.present === false ? null : { ...(db.android ?? {}), ...body }; return send(res, 200, { ok: true }); }
    if (path === "/__tax") { db.taxProfiles = body?.rows ?? []; db.taxMissing = Boolean(body?.missing); return send(res, 200, { ok: true }); }
    if (path === "/__bills") { db.bills = body?.bills ?? []; db.billsMissing = Boolean(body?.missing); return send(res, 200, { ok: true }); }
    if (path === "/__expenses") { db.expenses = body?.expenses ?? []; return send(res, 200, { ok: true }); }
    if (path === "/__budgets") { db.budgets = body?.budgets ?? []; return send(res, 200, { ok: true }); }
    if (path === "/__rate_limit") { db.rateLimited = Boolean(body?.on); return send(res, 200, { ok: true }); }

    if (path.startsWith("/auth/v1/user")) {
      return send(res, 200, { id: USER_ID, email: "tester@example.test", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: iso(5) });
    }
    if (path.startsWith("/auth/v1/")) return send(res, 404, {});

    if (path.startsWith("/rest/v1/rpc/")) {
      const fn = path.slice("/rest/v1/rpc/".length);
      switch (fn) {
        case "webhook_secret_status": return send(res, 200, [{ has_secret: true, secret_hint: "aaaa", created_at: iso(2), last_used_at: null, ...db.key }]);
        case "rotate_webhook_secret": return send(res, 200, KNOWN_SECRET);
        case "resolve_webhook_secret": {
          const ok = createHash("sha256").update(body.p_secret).digest("hex") === createHash("sha256").update(KNOWN_SECRET).digest("hex");
          if (ok) db.secretUsed++;
          return send(res, 200, ok ? USER_ID : null);
        }
        case "rate_limit_hit": return send(res, 200, !db.rateLimited);
        case "ingest_expense": {
          const dup = db.expenses.find((e) => (e.original_amount ?? e.amount) === Number(body.p_amount).toFixed(2) && (e.original_currency ?? e.currency) === body.p_currency && e.merchant.toLowerCase() === body.p_merchant.toLowerCase() && (e.entry_type ?? "expense") === (body.p_entry_type ?? "expense") && Math.abs(Date.parse(e.transaction_date) - Date.parse(body.p_transaction_date)) <= 60_000);
          if (dup) return send(res, 200, [{ result_status: "duplicate", expense_id: dup.id }]);
          const id = `00000000-0000-4000-8000-${String(900 + db.expenses.length).padStart(12, "0")}`;
          db.expenses.push({ id, ...toMyr(body.p_amount, body.p_currency, body.p_transaction_date), merchant: body.p_merchant, category: body.p_category, payment_method: body.p_payment_method, source: body.p_source, transaction_date: body.p_transaction_date, entry_type: body.p_entry_type ?? "expense", from_account: body.p_from_account ?? null, to_account: body.p_to_account ?? null });
          return send(res, 200, [{ result_status: "created", expense_id: id }]);
        }
        case "autotrack_verify": {
          const a = db.autotrack;
          const code = String(body.p_code ?? "").toUpperCase();
          if (!a || !a.test_code || a.test_code !== code) return send(res, 200, false);
          const hit = db.expenses.some((e) => String(e.source).toLowerCase() !== "manual" && String(e.merchant).toUpperCase().includes(code));
          if (hit) { a.verified_at = new Date().toISOString(); a.verify_failed = false; }
          return send(res, 200, hit);
        }
        case "android_connection_status": return send(res, 200, db.android ? [db.android] : []);
        case "autotrack_verify_android": {
          const d = db.android;
          const ok = Boolean(d && d.notification_access && d.listener_connected && d.monitoring_enabled && Date.now() - Date.parse(d.last_seen_at) < 600_000);
          if (ok) db.autotrack = { ...(db.autotrack ?? {}), platform: "android", verified_at: new Date().toISOString(), verify_failed: false, test_code: null, test_started_at: null };
          return send(res, 200, ok);
        }
        case "autotrack_stats": return send(res, 200, [{ captured_count: db.expenses.filter((e) => String(e.source).toLowerCase() !== "manual").length, last_captured_at: iso(0) }]);
        case "drive_connection_status":
          return send(res, 200, [{ is_connected: db.mode.status !== "none", status: db.mode.status === "none" ? null : db.mode.status, google_email: "tester@example.test", connected_at: iso(3), last_error: db.mode.status === "reconnect_required" ? "Google access was revoked or expired." : null }]);
        case "retention_summary": return send(res, 200, [{ total_count: db.expenses.length, old_count: 4, old_archived_count: 4, archived_months: 2 }]);
        case "backup_candidate_months": return send(res, 200, [{ period: "2026-08", expense_count: 12, unarchived_old: 12 }]);
        default: return send(res, 200, null);
      }
    }

    const table = path.slice("/rest/v1/".length);
    if (table === "profiles") {
      if (req.method === "PATCH") return send(res, 204);
      return send(res, 200, { default_currency: "MYR", timezone: "Asia/Kuala_Lumpur" });
    }
    if (table === "fx_rates") return send(res, 200, db.fxMissing ? [] : [{ rate_date: iso(0).slice(0, 10), source: "frankfurter" }]);
    if (table === "backup_runs") {
      return send(res, 200, [run("2026-10", 31, 31), run("2026-09", 28, 61), ...(db.mode.failedMonth ? [{ ...run("2026-07", 0, 100), status: "failed", files: {}, verified_at: null, error: "Your Google Drive storage is full. Free some space, then it will retry." }] : [])].filter((r) => applyFilters([r], query).length));
    }
    if (table === "cleanup_log") return send(res, 200, []);
    if (table === "autotrack_setups") {
      if (req.method === "GET") return send(res, 200, db.autotrack ? [db.autotrack] : []);
      if (req.method === "POST") {
        if (!db.autotrack) db.autotrack = { user_id: USER_ID, current_step: 1, skipped: false, completed_at: null, banks: [], methods: [], platform: "unknown", os_version: null, test_code: null, test_started_at: null, verify_failed: false, verified_at: null, ...body };
        return send(res, 201);
      }
      if (req.method === "PATCH") { if (db.autotrack) Object.assign(db.autotrack, body); return send(res, 204); }
    }
    if (table === "category_rules") {
      if (req.method === "GET") return send(res, 200, applyFilters(db.rules, query));
      if (req.method === "POST") {
        // upsert on (kind, key)
        for (const b of [].concat(body)) {
          const at = db.rules.findIndex((r) => r.kind === b.kind && r.key === b.key);
          if (at >= 0) Object.assign(db.rules[at], b); else db.rules.push({ id: `r${db.rules.length + 1}`, ...b });
        }
        return send(res, 201);
      }
      if (req.method === "DELETE") {
        const gone = new Set(applyFilters(db.rules, query).map((r) => r.id));
        db.rules = db.rules.filter((r) => !gone.has(r.id));
        return send(res, 204);
      }
    }
    if (table === "tax_profiles") {
      if (db.taxMissing) return send(res, 404, { code: "PGRST205", message: "Could not find the table 'public.tax_profiles' in the schema cache" });
      if (req.method === "GET") return send(res, 200, applyFilters(db.taxProfiles, query).sort((a, b) => b.ya - a.ya));
      if (req.method === "POST") {
        const b = [].concat(body)[0];
        if (db.taxProfiles.some((r) => r.ya === b.ya)) return send(res, 409, { code: "23505", message: "duplicate key value violates unique constraint" });
        db.taxProfiles.push({ user_id: USER_ID, ...b });
        return send(res, 201);
      }
      if (req.method === "PATCH") { const r = db.taxProfiles.find((x) => String(x.ya) === String(query.ya ?? "").replace("eq.", "")); if (r) Object.assign(r, body); return send(res, 204); }
      if (req.method === "DELETE") { db.taxProfiles = db.taxProfiles.filter((x) => String(x.ya) !== String(query.ya ?? "").replace("eq.", "")); return send(res, 204); }
    }
    if (table === "recurring_bills" && db.billsMissing) return send(res, 404, { code: "PGRST205", message: "Could not find the table 'public.recurring_bills' in the schema cache" });
    if (table === "expenses" || table === "budgets" || table === "recurring_bills") {
      const list = table === "expenses" ? db.expenses : table === "budgets" ? db.budgets : db.bills;
      if (req.method === "GET") {
        let rows = applyFilters(list, query);
        if (table === "expenses") rows = [...rows].sort((a, b) => b.transaction_date.localeCompare(a.transaction_date));
        const range = req.headers["range"];
        if (range) { const [a, b] = range.split("-").map(Number); rows = rows.slice(a, b + 1); }
        return send(res, 200, rows);
      }
      if (req.method === "POST") {
        const items = [].concat(body);
        const ignore = /ignore-duplicates/.test(req.headers.prefer ?? "");
        const inserted = [];
        for (const b of items) {
          if (ignore && list.some((r) => r.id === b.id)) continue;
          const defaults = table === "recurring_bills"
            ? { match_key: null, category: "Bills & Utilities", frequency: "monthly", remind_days: 3, status: "active" }
            : { source: "Manual", payment_method: null, period: "monthly" };
          const r = { id: b.id ?? `n${Math.random().toString(36).slice(2, 9)}`, ...defaults, ...b };
          list.push(r);
          inserted.push(r);
        }
        return send(res, 201, /return=representation/.test(req.headers.prefer ?? "") ? inserted : undefined);
      }
      const id = String(query.id ?? "").replace("eq.", "");
      if (req.method === "PATCH") { const r = list.find((x) => x.id === id); if (r) Object.assign(r, body); return send(res, 204); }
      if (req.method === "DELETE") { const i = list.findIndex((x) => x.id === id); if (i >= 0) list.splice(i, 1); return send(res, 204); }
    }
    return send(res, 404, {});
  });
});

server.listen(PORT, "127.0.0.1", () => console.log(`fake supabase on ${PORT}`));
