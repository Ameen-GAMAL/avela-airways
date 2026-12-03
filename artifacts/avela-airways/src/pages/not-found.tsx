import { Link } from "wouter";
import { usePageMeta } from "@/lib/meta";

export default function NotFound() {
  usePageMeta("Page not found", "This page drifted off course. Head back to Avela Airways.");
  return (
    <div className="mx-auto max-w-xl px-4 py-28 text-center">
      <p className="font-mono text-apricot tracking-[0.3em]">GATE 404</p>
      <h1 className="font-display text-5xl mt-4">This gate doesn't exist</h1>
      <p className="text-muted-foreground mt-3">The page you're looking for may have moved, or the link was mistyped.</p>
      <div className="mt-8 flex justify-center gap-3 flex-wrap">
        <Link href="/" className="rounded-full bg-teal-deep text-cream px-6 py-3" data-testid="link-home-404">Back home</Link>
        <Link href="/flights" className="rounded-full border border-teal-deep px-6 py-3" data-testid="link-flights-404">Search flights</Link>
      </div>
    </div>
  );
}
