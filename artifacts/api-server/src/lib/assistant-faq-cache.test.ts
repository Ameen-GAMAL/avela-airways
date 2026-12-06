import assert from "node:assert/strict";
import { test } from "node:test";
import { FaqReplyCache, matchStandaloneFaq } from "./assistant-faq-cache";

test("matches curated FAQ paraphrases after case and punctuation normalization", () => {
  const canonical = matchStandaloneFaq("Is Avela Airways a real airline?");
  const paraphrase = matchStandaloneFaq("DOES Avela Airways exist!");
  const arabic = matchStandaloneFaq("هل شركة أفلا للطيران حقيقية؟");

  assert.ok(canonical);
  assert.equal(paraphrase?.id, canonical.id);
  assert.equal(paraphrase?.language, "en");
  assert.equal(arabic?.id, canonical.id);
  assert.equal(arabic?.language, "ar");
  assert.equal(matchStandaloneFaq("Is Avela Airways a real airline for my trip?"), undefined);
  assert.equal(matchStandaloneFaq("Can you find fares from London to Lisbon?"), undefined);
  assert.equal(matchStandaloneFaq("What will the weather be in Lisbon?"), undefined);
  assert.equal(matchStandaloneFaq("Can I book this flight?"), undefined);
});

test("reuses a reply for the same canonical FAQ and separates language and prompt versions", async () => {
  const english = matchStandaloneFaq("Is Avela Airways a real airline?");
  const arabic = matchStandaloneFaq("هل شركة أفلا للطيران حقيقية؟");
  assert.ok(english);
  assert.ok(arabic);

  const cache = new FaqReplyCache();
  let loads = 0;
  const first = await cache.getOrLoad(english, async () => {
    loads++;
    return "Avela is a fictional airline demo.";
  });
  const sameIntent = await cache.getOrLoad(
    matchStandaloneFaq("Does Avela Airways exist!")!,
    async () => {
      loads++;
      return "This should not be used.";
    },
  );
  const translated = await cache.getOrLoad(arabic, async () => {
    loads++;
    return "أفلا شركة طيران تجريبية خيالية.";
  });
  const newPromptVersion = await cache.getOrLoad(
    { ...english, promptVersion: "faq-v2" },
    async () => {
      loads++;
      return "Updated answer.";
    },
  );

  assert.equal(first, sameIntent);
  assert.equal(translated, "أفلا شركة طيران تجريبية خيالية.");
  assert.equal(newPromptVersion, "Updated answer.");
  assert.equal(loads, 3);
});

test("expires old entries and evicts the least recently used entry at capacity", async () => {
  let now = 1_000;
  const cache = new FaqReplyCache({ ttlMs: 100, maxEntries: 2, now: () => now });
  const realIntent = matchStandaloneFaq("Is Avela Airways a real airline?")!;
  const accountIntent = matchStandaloneFaq("Do I need an account?")!;
  const assistantIntent = matchStandaloneFaq("What can Ask Avela help me with?")!;

  await cache.getOrLoad(realIntent, async () => "real");
  await cache.getOrLoad(accountIntent, async () => "account");
  assert.equal(cache.get(realIntent), "real");
  await cache.getOrLoad(assistantIntent, async () => "assistant");
  assert.equal(cache.get(accountIntent), undefined);
  assert.equal(cache.get(realIntent), "real");

  now += 101;
  assert.equal(cache.get(realIntent), undefined);
});

test("shares concurrent loads and never caches a failed or empty reply", async () => {
  const intent = matchStandaloneFaq("Do I need an account?")!;
  const cache = new FaqReplyCache();
  let loads = 0;
  let resolveLoad!: (reply: string) => void;
  const loader = () => {
    loads++;
    return new Promise<string>((resolve) => {
      resolveLoad = resolve;
    });
  };

  const first = cache.getOrLoad(intent, loader);
  const second = cache.getOrLoad(intent, loader);
  await Promise.resolve();
  assert.equal(loads, 1);
  resolveLoad("No account is required.");
  assert.deepEqual(await Promise.all([first, second]), [
    "No account is required.",
    "No account is required.",
  ]);

  const failedIntent = matchStandaloneFaq("What can Ask Avela help me with?")!;
  await assert.rejects(cache.getOrLoad(failedIntent, async () => {
    throw new Error("provider unavailable");
  }));
  assert.equal(cache.get(failedIntent), undefined);
  assert.equal(await cache.getOrLoad(failedIntent, async () => "   "), "");
  assert.equal(cache.get(failedIntent), undefined);
});
