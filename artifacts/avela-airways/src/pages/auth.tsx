import { useMemo, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ArrowRight, LockKeyhole, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { usePageMeta } from "@/lib/meta";
import { useAuth } from "@/lib/auth-context";

type Credentials = { email: string; password: string };

function safeNext(search: string) {
  const candidate = new URLSearchParams(search).get("next");
  return candidate?.startsWith("/") && !candidate.startsWith("//") ? candidate : "/trips";
}

export default function AuthPage() {
  usePageMeta("Sign in or create an account", "Sign in to sync Avela trip summaries across your devices.");
  const [search] = useSearch();
  const [, setLocation] = useLocation();
  const { user, loading, configured, signIn, signUp, signOut } = useAuth();
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const schema = useMemo(() => z.object({
    email: z.string().trim().email("Enter a valid email address."),
    password: z.string().min(8, "Use at least 8 characters."),
  }), []);
  const form = useForm<Credentials>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });

  const submit = form.handleSubmit(async ({ email, password }) => {
    setMessage(null);
    setError(null);
    const result = mode === "sign-in"
      ? await signIn(email, password)
      : await signUp(email, password);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    if (result.message) {
      setMessage(result.message);
      return;
    }
    setLocation(safeNext(search));
  });

  if (loading) {
    return <div className="mx-auto max-w-xl px-4 py-24 text-center text-muted-foreground" role="status">Checking your account…</div>;
  }

  if (user) {
    return (
      <section className="mx-auto max-w-2xl px-4 sm:px-6 py-16">
        <div className="rounded-[1.75rem] border border-border bg-card p-7 sm:p-10 shadow-sm">
          <div className="grid h-12 w-12 place-items-center rounded-full bg-teal-deep/10 text-teal-deep"><UserRound className="h-6 w-6" /></div>
          <p className="mt-6 text-xs uppercase tracking-[0.24em] text-apricot">Avela account</p>
          <h1 className="mt-2 font-display text-4xl">You’re signed in.</h1>
          <p className="mt-3 text-muted-foreground break-all" data-testid="text-account-email">{user.email}</p>
          <p className="mt-5 rounded-xl border border-border bg-secondary/50 p-4 text-sm leading-relaxed">
            Account sync stores trip summaries only. Passenger names, birth dates, and booking contact details remain in this browser. Supabase Auth stores your account email for sign-in.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/trips" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-teal-deep px-5 py-2.5 text-cream" data-testid="link-account-trips">Open My trips <ArrowRight className="h-4 w-4" /></Link>
            <Button type="button" variant="outline" onClick={async () => { const result = await signOut(); if (result.ok) setLocation("/"); else setError(result.message); }} data-testid="button-sign-out">Sign out</Button>
          </div>
          {error && <p className="mt-4 text-sm text-destructive" role="alert">{error}</p>}
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-2xl px-4 sm:px-6 py-14">
      <div className="rounded-[1.75rem] border border-border bg-card p-6 sm:p-10 shadow-sm">
        <div className="grid h-12 w-12 place-items-center rounded-full bg-teal-deep/10 text-teal-deep"><LockKeyhole className="h-6 w-6" /></div>
        <p className="mt-6 text-xs uppercase tracking-[0.24em] text-apricot">My Avela</p>
        <h1 className="mt-2 font-display text-4xl sm:text-5xl">{mode === "sign-in" ? "Welcome back." : "Create your account."}</h1>
        <p className="mt-3 max-w-lg text-muted-foreground">
          Keep trip summaries with your account. Passenger names, dates of birth, and booking contact details stay in the browser where you book. Supabase Auth stores your account email for sign-in.
        </p>

        {!configured && (
          <div className="mt-6 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm" role="alert">
            Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to this app’s Replit Configurations, then restart its web workflow.
          </div>
        )}
        {message && (
          <p className="mt-6 rounded-xl border border-teal-deep/25 bg-teal-deep/5 p-4 text-sm" role="status" data-testid="status-auth-message">
            {message}
          </p>
        )}
        {error && <p className="mt-6 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive" role="alert" data-testid="status-auth-error">{error}</p>}

        <Form {...form}>
          <form onSubmit={submit} className="mt-7 space-y-5" aria-label={mode === "sign-in" ? "Sign in" : "Create account"}>
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Email</FormLabel>
                  <FormControl><Input type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" data-testid="input-auth-email" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Password</FormLabel>
                  <FormControl><Input type="password" autoComplete={mode === "sign-in" ? "current-password" : "new-password"} data-testid="input-auth-password" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" className="min-h-12 w-full rounded-full bg-teal-deep text-cream hover:bg-teal-deep/90" disabled={!configured || form.formState.isSubmitting} data-testid="button-auth-submit">
              {form.formState.isSubmitting ? "Please wait…" : mode === "sign-in" ? "Sign in" : "Create account"}
            </Button>
          </form>
        </Form>
        <p className="mt-6 text-sm text-muted-foreground">
          {mode === "sign-in" ? "New to Avela?" : "Already have an account?"}{" "}
          <button type="button" className="min-h-11 py-2 font-medium text-teal-deep underline underline-offset-4" onClick={() => { setMode(mode === "sign-in" ? "sign-up" : "sign-in"); setError(null); setMessage(null); form.clearErrors(); }} data-testid="button-auth-mode">
            {mode === "sign-in" ? "Create an account" : "Sign in"}
          </button>
        </p>
        <p className="mt-5 border-t border-border pt-5 text-xs leading-relaxed text-muted-foreground">
          This is a fictional airline demo. Signing in does not buy a ticket, hold a fare, or send booking details to an airline.
        </p>
        <Link href="/" className="mt-4 inline-block min-h-11 py-2 text-sm text-muted-foreground underline underline-offset-4" data-testid="link-auth-home">Back to Avela</Link>
      </div>
    </section>
  );
}
