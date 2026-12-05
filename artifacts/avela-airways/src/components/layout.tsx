import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { Menu, X, Info } from "lucide-react";
import { useBookings } from "@/lib/storage";
import { AskAvela } from "@/components/ask-avela";

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg width="34" height="34" viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="19" className={light ? "fill-cream" : "fill-teal-deep"} />
        <circle cx="27" cy="14" r="5" className="fill-apricot" />
        <path d="M6 27c6-7 14-10 28-9-9 2-15 6-19 13" className={light ? "fill-teal-deep" : "fill-cream"} />
      </svg>
      <span className={`font-display text-[1.35rem] leading-none ${light ? "text-cream" : "text-teal-deep"}`}>
        Avela<span className="font-sans text-[0.62rem] uppercase tracking-[0.28em] ml-1.5 align-middle opacity-70">Airways</span>
      </span>
    </span>
  );
}

const NAV = [
  { href: "/flights", label: "Compare and demo" },
  { href: "/destinations", label: "Destinations" },
  { href: "/trips", label: "My trips" },
  { href: "/help", label: "Help" },
];

export function DemoBanner() {
  return (
    <div className="no-print bg-teal-ink text-cream/90 text-xs sm:text-[0.8rem]" role="note">
      <div className="mx-auto max-w-7xl px-4 py-2 flex items-center gap-2 justify-center text-center">
        <Info className="h-3.5 w-3.5 shrink-0 text-apricot" aria-hidden="true" />
        <span>
          Avela Airways is a fictional airline. Real fare comparisons are labelled and link to the provider; the Avela demo only creates fictional tickets, with no payment taken.
        </span>
      </div>
    </div>
  );
}

function Header() {
  const [location] = useLocation();
  const [open, setOpen] = useState(false);
  const { bookings } = useBookings();
  const active = bookings.filter((b) => b.status === "confirmed").length;
  useEffect(() => setOpen(false), [location]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const isActive = (h: string) => location === h || (h !== "/" && location.startsWith(h));
  return (
    <header className="no-print sticky top-0 z-40 bg-background/85 backdrop-blur-md border-b border-border/70">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 h-16 flex items-center justify-between">
        <Link href="/" className="rounded-md" aria-label="Avela Airways home" data-testid="link-home">
          <Logo />
        </Link>
        <nav aria-label="Main" className="hidden md:flex items-center gap-1">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={isActive(n.href) ? "page" : undefined}
              data-testid={`link-nav-${n.href.slice(1)}`}
              className={`relative px-3.5 py-2 rounded-full text-[0.95rem] transition-colors ${isActive(n.href) ? "bg-teal-deep text-cream" : "text-foreground/80 hover:bg-secondary"}`}
            >
              {n.label}
              {n.href === "/trips" && active > 0 && (
                <span className="ml-1.5 inline-grid place-items-center min-w-5 h-5 px-1 rounded-full bg-apricot text-teal-ink text-[0.7rem] font-semibold" aria-label={`${active} active`}>
                  {active}
                </span>
              )}
            </Link>
          ))}
        </nav>
        <button
          className="md:hidden p-2 rounded-full hover:bg-secondary"
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((o) => !o)}
          data-testid="button-mobile-menu"
        >
          {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>
      {open && (
        <nav id="mobile-nav" aria-label="Mobile" className="md:hidden border-t border-border bg-background px-4 pb-5 pt-2 rise">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={isActive(n.href) ? "page" : undefined}
              className="flex items-center justify-between py-3.5 border-b border-border/60 font-display text-2xl"
              data-testid={`link-mobile-${n.href.slice(1)}`}
            >
              {n.label}
              {n.href === "/trips" && active > 0 && <span className="text-sm font-sans text-muted-foreground">{active} active</span>}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}

function Footer() {
  return (
    <footer className="no-print mt-24 bg-teal-deep text-cream">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 py-14 grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Logo light />
          <p className="mt-5 max-w-sm text-cream/75 leading-relaxed">
            A small, fictional airline for curious people. We fly from Lisbon to places worth staying a little longer.
          </p>
          <p className="mt-6 text-xs text-cream/55 max-w-sm">
            Demonstration website. Avela Airways does not exist and its schedules and prices are generated. Real fares shown in comparison mode are labelled, cached quotes from an external provider. Nothing here creates a real reservation.
          </p>
        </div>
        <div>
          <h2 className="text-xs uppercase tracking-[0.22em] text-apricot mb-4">Travel</h2>
          <ul className="space-y-2.5">
            <li><Link href="/flights" className="hover:underline">Compare fares or try the demo</Link></li>
            <li><Link href="/destinations" className="hover:underline">Destinations</Link></li>
            <li><Link href="/trips" className="hover:underline">My trips and tickets</Link></li>
          </ul>
        </div>
        <div>
          <h2 className="text-xs uppercase tracking-[0.22em] text-apricot mb-4">Support</h2>
          <ul className="space-y-2.5">
            <li><Link href="/help#baggage" className="hover:underline">Baggage</Link></li>
            <li><Link href="/help#faq" className="hover:underline">Questions</Link></li>
            <li><Link href="/help#privacy" className="hover:underline">Privacy on this device</Link></li>
            <li><Link href="/help#contact" className="hover:underline">Contact</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-cream/10 text-xs text-cream/50 py-5 text-center">Avela Airways, a design demo. Fictional company.</div>
    </footer>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-[100dvh] flex flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 bg-apricot text-teal-ink px-4 py-2 rounded-full">
        Skip to content
      </a>
      <DemoBanner />
      <Header />
      <main id="main" className="flex-1" tabIndex={-1}>
        {children}
      </main>
      <Footer />
      <AskAvela />
    </div>
  );
}
