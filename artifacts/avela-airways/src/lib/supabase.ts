import { createClient } from "@supabase/supabase-js";

const projectUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? "";
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";

export const supabaseConfigured = Boolean(projectUrl && publishableKey);

// The publishable key is intended for browser use. Row Level Security protects
// user-owned rows; never put a Supabase secret/service-role key in this app.
export const supabase = supabaseConfigured
  ? createClient(projectUrl, publishableKey, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
      },
    })
  : null;

export function authRedirectUrl() {
  const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
  const redirect = new URL(`${basePath}/auth`, window.location.origin);
  return redirect.toString();
}
