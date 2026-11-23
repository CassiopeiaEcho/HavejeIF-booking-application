import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] || character);
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return response({ error: "Method not allowed" }, 405);

  try {
    const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return response({ error: "Authentication required" }, 401);

    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = Deno.env.get("BOOKING_FROM_EMAIL");
    if (!url || !anonKey || !serviceKey || !resendKey || !fromEmail) {
      throw new Error("Email function secrets are not configured.");
    }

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
    const bookingId = Number(body.booking_id);
    if (!Number.isSafeInteger(bookingId) || bookingId < 1) {
      return response({ error: "A valid booking id is required." }, 400);
    }

    const { data: booking, error: bookingError } = await adminClient
      .from("bookings")
      .select("id, member_id, member_name, team_name, start_time, end_time, intended_use, people_count, status, venues(name, location)")
      .eq("id", bookingId)
      .single();
    if (bookingError) throw bookingError;
    if (booking.status !== "APPROVED") return response({ error: "Only approved bookings can be confirmed." }, 409);
    if (!booking.member_id) return response({ error: "The member account was deleted; there is no email address to send to." }, 409);

    const { data: member, error: memberError } = await adminClient
      .from("profiles")
      .select("email, full_name")
      .eq("id", booking.member_id)
      .single();
    if (memberError) throw memberError;
    if (!member.email) return response({ error: "The member has no email address." }, 409);

    const venue = Array.isArray(booking.venues) ? booking.venues[0] : booking.venues;
    const formatDate = (value: string) => new Intl.DateTimeFormat("da-DK", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "Europe/Copenhagen",
    }).format(new Date(value));
    const safeName = escapeHtml(member.full_name);
    const safeVenue = escapeHtml(venue?.name || "Lokation");
    const safeLocation = escapeHtml(venue?.location || "");
    const safeTeam = escapeHtml(booking.team_name);
    const safeUse = escapeHtml(booking.intended_use);

    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [member.email],
        subject: `Booking bekræftet: ${venue?.name || "Haveje IF"}`,
        html: `
          <h1>Din booking er bekræftet</h1>
          <p>Hej ${safeName},</p>
          <p>Din booking er godkendt.</p>
          <ul>
            <li><strong>Lokation:</strong> ${safeVenue}${safeLocation ? ` · ${safeLocation}` : ""}</li>
            <li><strong>Hold:</strong> ${safeTeam}</li>
            <li><strong>Fra:</strong> ${formatDate(booking.start_time)}</li>
            <li><strong>Til:</strong> ${formatDate(booking.end_time)}</li>
            <li><strong>Antal personer:</strong> ${booking.people_count}</li>
            <li><strong>Formål:</strong> ${safeUse}</li>
          </ul>
          <p>Venlig hilsen<br>Haveje IF</p>
        `,
      }),
    });
    const result = await emailResponse.json();
    if (!emailResponse.ok) {
      console.error("Resend rejected confirmation email:", result);
      return response({ error: "Booking blev godkendt, men Resend kunne ikke sende bekræftelsen." }, 502);
    }
    return response({ success: true, email_id: result.id });
  } catch (error) {
    console.error("send-booking-confirmation failed:", error);
    return response({ error: error instanceof Error ? error.message : "Could not send booking confirmation." }, 500);
  }
});
