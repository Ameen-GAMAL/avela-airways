import { Plane } from "lucide-react";
import { airportBy, fmtDuration, fmtTime, type Flight } from "@/lib/data";

export function FlightLine({ f, size = "md" }: { f: Flight; size?: "md" | "sm" }) {
  const arr = f.departMin + f.durationMin;
  const plus = Math.floor(arr / 1440);
  const big = size === "md" ? "text-3xl sm:text-4xl" : "text-2xl";
  return (
    <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3 sm:gap-5">
      <div>
        <div className={`font-display ${big} leading-none`}>{fmtTime(f.departMin)}</div>
        <div className="mt-1 text-sm text-muted-foreground"><span className="font-mono text-foreground">{f.from}</span> {airportBy(f.from)?.city}</div>
      </div>
      <div className="text-center min-w-0">
        <div className="text-xs text-muted-foreground">{fmtDuration(f.durationMin)}</div>
        <div className="relative my-1.5 h-px bg-input" aria-hidden="true">
          {f.via && <span className="absolute left-1/2 -translate-x-1/2 -top-[4px] h-2 w-2 rounded-full bg-apricot ring-4 ring-card" />}
          <Plane className="absolute -right-1 -top-2 h-4 w-4 text-teal-deep rotate-45" />
        </div>
        <div className={`text-xs ${f.via ? "text-foreground" : "text-teal-deep font-medium"}`}>
          {f.via ? `1 stop, ${fmtDuration(f.layoverMin ?? 0)} in ${airportBy(f.via)?.city}` : "Nonstop"}
        </div>
      </div>
      <div className="text-right">
        <div className={`font-display ${big} leading-none`}>
          {fmtTime(arr)}
          {plus > 0 && <sup className="text-xs font-sans text-apricot ml-0.5" aria-label={`plus ${plus} day`}>+{plus}</sup>}
        </div>
        <div className="mt-1 text-sm text-muted-foreground">{airportBy(f.to)?.city} <span className="font-mono text-foreground">{f.to}</span></div>
      </div>
    </div>
  );
}
