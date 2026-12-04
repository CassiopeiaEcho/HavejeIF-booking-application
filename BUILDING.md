# Build and setup guide

This guide covers running Haveje IF Booking locally and connecting it to a Supabase project. For a summary of the app and its features, see [README.md](README.md).

## Requirements

- Node.js 20 or later, including npm
- A Supabase project that you can administer
- Git, if you are cloning the repository

## Get the code and install dependencies

```powershell
git clone https://github.com/CassiopeiaEcho/HavejeIF-booking-application.git
cd HavejeIF-booking-application
npm ci
```

If you already have the source code, open a terminal in the project directory and run `npm ci`.

## Configure Supabase

### 1. Set up the database

In the Supabase Dashboard, open **SQL Editor** and run:

1. `supabase/schema.sql`
2. Each SQL file in `supabase/migrations/`, in filename order

### 2. Configure authentication and create the first administrator

In the Supabase Dashboard, enable the Email provider under **Authentication** and disable **Allow new users to sign up**. Member accounts are created by administrators through the app.

Create the initial user in **Authentication → Users → Add user**. Then run the following in the SQL Editor, replacing the name and email with the values for that account:

```sql
update public.profiles
set full_name = 'Administrator Name',
    role = 'ADMIN',
    account_status = 'APPROVED'
where email = 'Havejeif_Admin@gmail.com';
```
Email tbh can be anything.

After signing in with this account, use **Admin → Lokationer** to add facilities and set their opening hours. Administrators can create subsequent member and administrator accounts under **Admin → Medlemmer**.

### 3. Set local frontend environment variables

Create a `.env.local` file in the project root using the API URL and anon/publishable key from **Supabase Dashboard → Project Settings → API**:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY
```

These are frontend configuration values. Never put the Supabase service-role key in `.env.local` or any other frontend environment variable. `.env.local` is excluded from Git.

## Run and build locally

Start the development server:

```powershell
npm run dev
```

To create and preview a production build:

```powershell
npm run build
npm run preview
```

## Deploy Supabase Edge Functions

The `manage-member` function is required for administrator account creation, updates, and deletion. Install the [Supabase CLI](https://supabase.com/docs/guides/cli), then authenticate, link the project, and deploy it:

```powershell
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy manage-member
```

Supabase provides the function's `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` environment values. The service-role key must remain server-side.
