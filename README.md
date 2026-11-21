
# Haveje IF Booking

A React and Supabase booking application.

## First-time setup

1. Open the Supabase project SQL editor.
2. Run [supabase/schema.sql](supabase/schema.sql).
3. Run the SQL files in [supabase/migrations](supabase/migrations) in filename order.
4. In Supabase Authentication, enable Email provider.
5. Create the first admin user through the app signup page, then set that user's `profiles.role` to `ADMIN` in the Supabase table editor.
6. Install dependencies and start the app:

```powershell
npm install
npm run dev
```

The Supabase URL and publishable key are configured in `.env.local`.

## Existing Supabase projects

If you already initialized the database with `schema.sql`, do not rerun it. Apply only the new migration, [20261121111820_harden_booking_access.sql](supabase/migrations/20261121111820_harden_booking_access.sql), in the Supabase SQL editor.