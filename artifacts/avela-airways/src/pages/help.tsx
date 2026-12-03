import { useEffect } from "react";
import { Link } from "wouter";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { usePageMeta } from "@/lib/meta";
import { FARES, type FareFamily } from "@/lib/data";

const FAQ = [
  ["Is Avela Airways real?", "No. Avela is a fictional airline built as a design demonstration. Schedules are generated, fares are illustrative and no seat is ever reserved."],
  ["Will I be charged?", "Never. There is no payment step and no card field anywhere. The total you see is shown for realism only."],
  ["Where are my bookings stored?", "In your browser's local storage on this device. Nothing is sent to a server. Clearing site data removes them."],
  ["Can I cancel?", "Yes. Open My trips, choose Cancel booking and confirm. You get a few seconds to undo. Cancelled trips can then be removed from your device."],
  ["Can I book for children?", "Children aged 2 to 11 can travel with at least one adult. Up to 9 travellers per booking."],
  ["How do I keep a ticket?", "Open the ticket and choose Print or save PDF. Your browser's print dialog lets you save to a file."],
];

export default function Help() {
  usePageMeta("Help, baggage and contact", "Baggage allowances, frequent questions and privacy notes for the fictional Avela Airways demo.");
  useEffect(() => {
    if (window.location.hash) document.querySelector(window.location.hash)?.scrollIntoView();
  }, []);
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 pt-12">
      <p className="text-xs uppercase tracking-[0.3em] text-apricot">Help</p>
      <h1 className="font-display text-5xl md:text-6xl mt-2">Good answers, plainly put.</h1>

      <section id="baggage" className="mt-14 scroll-mt-24" aria-labelledby="bag-h">
        <h2 id="bag-h" className="font-display text-3xl">Baggage by fare</h2>
        <div className="mt-5 overflow-x-auto rounded-[1.5rem] border border-border bg-card">
          <table className="w-full text-sm min-w-[520px]">
            <thead><tr className="text-left bg-secondary"><th className="p-4">Fare</th><th className="p-4">Cabin bag</th><th className="p-4">Checked</th><th className="p-4">Changes</th></tr></thead>
            <tbody>
              {(Object.keys(FARES) as FareFamily[]).map((k) => (
                <tr key={k} className="border-t border-border">
                  <th scope="row" className="p-4 text-left font-display text-xl font-normal">{FARES[k].label}</th>
                  <td className="p-4">8 kg + personal item</td>
                  <td className="p-4">{k === "light" ? "Not included" : k === "classic" ? "1 x 23 kg" : "2 x 23 kg"}</td>
                  <td className="p-4">{FARES[k].perks[2]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-muted-foreground mt-3">Premium Economy and Business add one extra checked bag to any fare.</p>
      </section>

      <section id="faq" className="mt-16 scroll-mt-24" aria-labelledby="faq-h">
        <h2 id="faq-h" className="font-display text-3xl">Questions</h2>
        <Accordion type="single" collapsible className="mt-4">
          {FAQ.map(([q, a], i) => (
            <AccordionItem key={q} value={`q${i}`} className="border-border">
              <AccordionTrigger className="text-left text-lg hover:no-underline hover:text-apricot" data-testid={`faq-${i}`}>{q}</AccordionTrigger>
              <AccordionContent className="text-muted-foreground text-base leading-relaxed">{a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      <section id="privacy" className="mt-16 scroll-mt-24 rounded-[1.75rem] bg-teal-deep text-cream p-8" aria-labelledby="priv-h">
        <h2 id="priv-h" className="font-display text-3xl">Privacy on this device</h2>
        <p className="mt-3 text-cream/80 max-w-2xl">Please use sample names and details. Bookings are saved with your browser's local storage under the key avela.bookings.v1 and never leave your device. Remove any trip from My trips, or clear this site's data to erase everything.</p>
        <Link href="/trips" className="inline-block mt-5 rounded-full bg-apricot text-teal-ink px-5 py-2.5 font-medium" data-testid="link-manage-trips">Manage saved trips</Link>
      </section>

      <section id="contact" className="mt-16 scroll-mt-24" aria-labelledby="contact-h">
        <h2 id="contact-h" className="font-display text-3xl">Contact</h2>
        <p className="text-muted-foreground mt-2 max-w-2xl">Avela is fictional, so there is no phone line or inbox to reach. If this were real, here's how it would look:</p>
        <dl className="mt-5 grid sm:grid-cols-3 gap-6">
          <div className="rounded-2xl border border-border bg-card p-5"><dt className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Care team</dt><dd className="font-display text-xl mt-1">Daily, 07:00 to 23:00 Lisbon time</dd></div>
          <div className="rounded-2xl border border-border bg-card p-5"><dt className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Home port</dt><dd className="font-display text-xl mt-1">Lisbon, Terminal 1</dd></div>
          <div className="rounded-2xl border border-border bg-card p-5"><dt className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Reply time</dt><dd className="font-display text-xl mt-1">Under 4 hours, usually</dd></div>
        </dl>
      </section>
    </div>
  );
}
