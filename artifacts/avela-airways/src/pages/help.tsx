import { useEffect } from "react";
import { Link } from "wouter";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { usePageMeta } from "@/lib/meta";
import { FARES, type FareFamily } from "@/lib/data";

const FAQ = [
  ["Can I cancel?", "Yes. Open My trips, choose Cancel booking and confirm. You get a few seconds to undo. Cancelled trips can then be removed from your device."],
  ["Can I book for children?", "Children aged 2 to 11 can travel with at least one adult. Up to 9 travellers per booking."],
  ["How do I keep a ticket?", "Open the ticket and choose Print or save PDF. Your browser's print dialog lets you save to a file."],
];

export default function Help() {
  usePageMeta("Help, baggage and contact", "Baggage allowances and frequent questions for Avela Airways.");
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

      <section id="contact" className="mt-16 scroll-mt-24" aria-labelledby="contact-h">
        <h2 id="contact-h" className="font-display text-3xl">Contact</h2>
        <p className="text-muted-foreground mt-2 max-w-2xl">For help with a saved trip, open My trips.</p>
        <Link href="/trips" className="inline-block mt-5 rounded-full bg-teal-deep text-cream px-5 py-2.5 font-medium" data-testid="link-contact-trips">Open My trips</Link>
      </section>
    </div>
  );
}
