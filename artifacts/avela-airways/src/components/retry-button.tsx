import { useEffect, useState } from "react";
import { RotateCw } from "lucide-react";

export function RetryButton({ retryAfter, onRetry, testId }: { retryAfter: number; onRetry: () => void; testId: string }) {
  const [left, setLeft] = useState(Math.max(0, Math.ceil(retryAfter)));
  useEffect(() => {
    setLeft(Math.max(0, Math.ceil(retryAfter)));
  }, [retryAfter]);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((l) => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return (
    <button onClick={onRetry} disabled={left > 0} className="mt-4 inline-flex items-center gap-2 rounded-full bg-teal-deep text-cream px-5 py-2.5 text-sm disabled:opacity-50 disabled:cursor-not-allowed" data-testid={testId}>
      <RotateCw className="h-4 w-4" aria-hidden="true" />
      {left > 0 ? `Try again in ${left}s` : "Try again"}
    </button>
  );
}
