// Accounts for Оролцооны оноо. People can only join with a one-time invite code.
//   join   { code, email, password, name }   makes the account
//   reset  { code, email, password }         sets a new password with a code from the owner
//   invite                                    owner only: a new join code
//   list                                      owner only: teachers' names
//   resetcode { teacher }                     owner only: a password code for one teacher
import { createClient } from "npm:@supabase/supabase-js@2.121.0";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const no = (status: number, error: string) => reply(status, { error });

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I, O, 0, 1
const clean = (c: unknown) => String(c ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const newCode = () => {
  const s = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => LETTERS[b % 32]).join("");
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
};
async function hash(code: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("onoo:" + clean(code)));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function owner(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  if (!data?.user) return null;
  const { data: t } = await db.from("teachers").select("id,is_owner").eq("id", data.user.id).maybeSingle();
  return t?.is_owner ? t : null;
}

// after a quiet night the first question to the database can hang: ask something harmless until it answers
async function wake() {
  for (const ms of [3000, 5000, 8000, 10000]) {
    const { error } = await db.from("teachers").select("id").limit(1).abortSignal(AbortSignal.timeout(ms));
    if (!error) return;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return no(405, "method");
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return no(400, "json"); }
  try {
    await wake();
    const email = String(b.email ?? "").trim().toLowerCase(), password = String(b.password ?? "");
    if (b.action === "join" || b.action === "reset") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) return no(400, "email");
      if (password.length < 8 || password.length > 72) return no(400, "password");
      const h = await hash(String(b.code));
      if (b.action === "join") {
        const name = String(b.name ?? "").trim().slice(0, 60);
        if (!name) return no(400, "name");
        const { data, error } = await db.rpc("claim_code", { p_hash: h, p_kind: "join" });
        if (error) throw error;
        if (!data?.length) return no(403, "code");
        const made = await db.auth.admin.createUser({ email, password, email_confirm: true });
        if (made.error || !made.data.user) {
          await db.rpc("release_code", { p_hash: h });
          const code = (made.error as { code?: string } | null)?.code ?? "";
          return no(400, code === "email_exists" ? "exists" : code === "weak_password" ? "password" : "failed");
        }
        const t = await db.from("teachers").insert({ id: made.data.user.id, name, is_owner: data[0].makes_owner });
        if (t.error) {
          await db.auth.admin.deleteUser(made.data.user.id);
          await db.rpc("release_code", { p_hash: h });
          throw t.error;
        }
        return reply(200, { ok: true });
      }
      const { data, error } = await db.rpc("claim_code", { p_hash: h, p_kind: "reset" });
      if (error) throw error;
      if (!data?.length) return no(403, "code");
      const who = await db.auth.admin.getUserById(data[0].for_teacher);
      if (who.data?.user?.email?.toLowerCase() !== email) { await db.rpc("release_code", { p_hash: h }); return no(403, "code"); }
      const up = await db.auth.admin.updateUserById(data[0].for_teacher, { password });
      if (up.error) { await db.rpc("release_code", { p_hash: h }); return no(400, "password"); }
      return reply(200, { ok: true });
    }
    const me = await owner(req);
    if (!me) return no(403, "owner");
    if (b.action === "list") {
      const { data, error } = await db.from("teachers").select("id,name,is_owner").order("created_at");
      if (error) throw error;
      return reply(200, { teachers: data });
    }
    if (b.action === "invite" || b.action === "resetcode") {
      const join = b.action === "invite", code = newCode();
      const { error } = await db.rpc("add_code", { p_hash: await hash(code), p_kind: join ? "join" : "reset", p_for: join ? null : b.teacher, p_days: join ? 14 : 2 });
      if (error) throw error;
      return reply(200, { code });
    }
    return no(400, "action");
  } catch (e) {
    console.error(e);
    return no(500, "server");
  }
});
