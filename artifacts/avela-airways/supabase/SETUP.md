# Connect Avela to Supabase

1. Open the Avela project in Supabase and go to **SQL Editor**.
2. Open `setup.sql` in this folder, copy the full script, paste it into a new query, and run it.
3. Confirm the Data API is enabled. Avela reads `destinations` publicly and accesses `bookings` only through the signed-in user's row-level policies.
4. In Supabase **Authentication → URL Configuration**, add the current Replit preview URL ending in `/auth` to the allowed redirect URLs. After publishing, add the published website URL ending in `/auth` as well. The sign-up confirmation link redirects back to that route.
5. In Replit **Tools → Secrets/Configurations**, keep `VITE_SUPABASE_URL` set to the project base URL (without `/rest/v1/`) and `VITE_SUPABASE_PUBLISHABLE_KEY` set to the publishable key. The publishable key is safe for browser use; never add the secret/service-role key to Vite or browser code.
6. Restart the Avela web workflow. Open **Destinations** to verify the seeded cards load, then create an account and test **My trips**.

The SQL can be rerun safely: existing destination edits are preserved, and only the named Avela policies are replaced. Existing browser bookings are not copied to Supabase.

Supabase Auth stores the account email needed to sign in. The bookings table deliberately excludes passenger names, birth dates, booking contact email, and phone number.
