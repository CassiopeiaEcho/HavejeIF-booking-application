
# Haveje IF Booking

A React and Supabase booking application.

## First-time setup

1. Open the Supabase project SQL editor.
2. Run [supabase/schema.sql](supabase/schema.sql).
3. Run the SQL files in [supabase/migrations](supabase/migrations) in filename order.
4. In Supabase Authentication, enable the Email provider and disable **Allow new users to sign up**. Admin-created accounts still work through the server-side Supabase Auth admin API.
5. Create the first user in Supabase Dashboard → Authentication → Users → Add user, then promote the account in the SQL editor:

   ```sql
   update public.profiles
   set full_name = 'Administrator Name', role = 'ADMIN', account_status = 'APPROVED'
   where email = 'admin@example.com';
   ```

   The application does not allow public sign-up. Administrators create all subsequent member and administrator accounts from **Admin → Medlemmer**.
6. Install dependencies and start the app:

```powershell
npm install
npm run dev
```

The Supabase URL and anon/publishable key are configured in `.env.local`. Never put the Supabase service-role key or Resend key in frontend environment variables.

## Existing Supabase projects

If you already initialized the database with `schema.sql`, do not rerun it. Apply unapplied migrations in filename order, including [20261121111820_harden_booking_access.sql](supabase/migrations/20261121111820_harden_booking_access.sql) and [20261123090000_admin_booking_updates.sql](supabase/migrations/20261123090000_admin_booking_updates.sql).

## Booking confirmation email (Resend)

Booking confirmation email is **off by default**. In **Admin → Bookinger**, use the “Send bookingbekræftelser via email” toggle to turn it on when Resend is ready. While off, approving bookings does not invoke the email function, so you can test booking and admin flows without configuring DNS. The toggle is stored in that browser's local storage.

When enabled, the authenticated frontend invokes [send-booking-confirmation](supabase/functions/send-booking-confirmation/index.ts); that Supabase Edge Function verifies the administrator and booking, then sends the email through Resend. The Resend API key and Supabase service-role key stay server-side.

1. Create a Resend account and verify the sending domain. Configure the DNS records Resend provides (including SPF and DKIM).
2. Create a Resend API key.
3. Install and authenticate the Supabase CLI, link the project, then set the function secrets:

   ```powershell
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase secrets set RESEND_API_KEY=re_... BOOKING_FROM_EMAIL="Haveje IF <booking@your-verified-domain.dk>"
   ```

   `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are provided to deployed Edge Functions by Supabase. Do not copy the service-role key into the app.
4. Deploy both functions:

   ```powershell
   supabase functions deploy manage-member
   supabase functions deploy send-booking-confirmation
   ```

`manage-member` uses the server-side service role to create, update, and delete Supabase Auth users, and only allows an authenticated, approved administrator to call it. Deleting a member keeps their booking history, while protecting the last approved administrator and preventing self-deletion. `send-booking-confirmation` returns an explicit error if Resend fails; the booking remains approved, so an administrator can see that the email needs attention.