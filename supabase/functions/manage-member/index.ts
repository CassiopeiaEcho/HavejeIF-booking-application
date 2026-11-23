import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const optionalFields = [
  "sex",
  "country",
  "address",
  "postal_code",
  "municipality",
  "phone",
  "birth_date",
];

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return response({ error: "Method not allowed" }, 405);

  try {
    const authorization = request.headers.get("Authorization");
    const token = authorization?.replace(/^Bearer\s+/i, "");
    if (!token) return response({ error: "Authentication required" }, 401);

    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) throw new Error("Supabase function secrets are not configured.");

    const authClient = createClient(url, anonKey);
    const { data: userData, error: authError } = await authClient.auth.getUser(token);
    if (authError || !userData.user) return response({ error: "Invalid session" }, 401);

    const adminClient = createClient(url, serviceKey);
    const { data: caller, error: callerError } = await adminClient
      .from("profiles")
      .select("role, account_status")
      .eq("id", userData.user.id)
      .single();
    if (callerError) throw callerError;
    if (caller.role !== "ADMIN" || caller.account_status !== "APPROVED") {
      return response({ error: "Administrator access required" }, 403);
    }

    const body = await request.json();
    const action = body.action;

    if (action === "create") {
      const fullName = String(body.full_name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (!["MEMBER", "ADMIN"].includes(body.role)) {
        return response({ error: "Invalid account role." }, 400);
      }
      const role = body.role;
      const accountStatus = body.account_status || (role === "ADMIN" ? "APPROVED" : "PENDING");
      if (!fullName || !email || !password) {
        return response({ error: "Name, email, and password are required." }, 400);
      }
      if (password.length < 8) return response({ error: "Password must contain at least 8 characters." }, 400);
      if (!["PENDING", "APPROVED", "REJECTED"].includes(accountStatus)) {
        return response({ error: "Invalid account status." }, 400);
      }
      if (role === "ADMIN" && accountStatus !== "APPROVED") {
        return response({ error: "Administrator accounts must be approved." }, 400);
      }

      const { data, error } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });
      if (error) throw error;
      if (!data.user) throw new Error("Supabase did not return the created user.");

      const profile = {
        full_name: fullName,
        email,
        role,
        account_status: accountStatus,
        ...Object.fromEntries(optionalFields.map((field) => [
          field,
          body[field] ? String(body[field]).trim() : null,
        ])),
      };
      const { error: profileError } = await adminClient
        .from("profiles")
        .update(profile)
        .eq("id", data.user.id);
      if (profileError) {
        const { error: rollbackError } = await adminClient.auth.admin.deleteUser(data.user.id);
        if (rollbackError) console.error("Could not remove user after profile creation failed:", rollbackError);
        throw profileError;
      }
      return response({ id: data.user.id });
    }

    if (action === "update") {
      const id = String(body.id || "");
      if (!id) return response({ error: "Member id is required." }, 400);
      const { data: target, error: targetError } = await adminClient
        .from("profiles")
        .select("role, account_status")
        .eq("id", id)
        .single();
      if (targetError) throw targetError;

      const email = String(body.email || "").trim().toLowerCase();
      const fullName = String(body.full_name || "").trim();
      if (!["MEMBER", "ADMIN"].includes(body.role)) {
        return response({ error: "Invalid account role." }, 400);
      }
      const role = body.role;
      const accountStatus = body.account_status;
      if (!email || !fullName || !["PENDING", "APPROVED", "REJECTED"].includes(accountStatus)) {
        return response({ error: "Name, email, and a valid account status are required." }, 400);
      }
      if (id === userData.user.id && (role !== "ADMIN" || accountStatus !== "APPROVED")) {
        return response({ error: "You cannot revoke your own administrator access." }, 400);
      }
      if (role === "ADMIN" && accountStatus !== "APPROVED") {
        return response({ error: "Administrator accounts must be approved." }, 400);
      }
      if (target.role === "ADMIN" && (role !== "ADMIN" || accountStatus !== "APPROVED")) {
        const { count, error: countError } = await adminClient
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("role", "ADMIN")
          .eq("account_status", "APPROVED");
        if (countError) throw countError;
        if ((count || 0) <= 1) return response({ error: "At least one approved administrator must remain." }, 409);
      }

      const { error: authUpdateError } = await adminClient.auth.admin.updateUserById(id, {
        email,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });
      if (authUpdateError) throw authUpdateError;

      const profile = {
        full_name: fullName,
        email,
        role,
        account_status: accountStatus,
        ...Object.fromEntries(optionalFields.map((field) => [
          field,
          body[field] ? String(body[field]).trim() : null,
        ])),
      };
      const { error: profileError } = await adminClient.from("profiles").update(profile).eq("id", id);
      if (profileError) throw profileError;
      return response({ success: true });
    }

    if (action === "delete") {
      const id = String(body.id || "");
      if (!id) return response({ error: "Member id is required." }, 400);
      if (id === userData.user.id) return response({ error: "You cannot delete your own account." }, 400);

      const { data: target, error: targetError } = await adminClient
        .from("profiles")
        .select("role, account_status")
        .eq("id", id)
        .single();
      if (targetError) throw targetError;
      if (target.role === "ADMIN" && target.account_status === "APPROVED") {
        const { count, error: countError } = await adminClient
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("role", "ADMIN")
          .eq("account_status", "APPROVED");
        if (countError) throw countError;
        if ((count || 0) <= 1) return response({ error: "At least one approved administrator must remain." }, 409);
      }

      const { error } = await adminClient.auth.admin.deleteUser(id);
      if (error) throw error;
      return response({ success: true });
    }

    return response({ error: "Unknown action." }, 400);
  } catch (error) {
    console.error("manage-member failed:", error);
    return response({ error: error instanceof Error ? error.message : "Member management failed." }, 500);
  }
});
