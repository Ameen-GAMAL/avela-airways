export type FaqIntent = {
  id: string;
  language: "en" | "ar";
  question: string;
  facts: string;
  promptVersion: string;
};

// Bump this when FAQ facts or answer instructions change to invalidate old replies.
const FAQ_PROMPT_VERSION = "faq-v1";

const faqDefinitions: Array<Omit<FaqIntent, "promptVersion"> & { variants: string[] }> = [
  {
    id: "avela-is-real",
    language: "en",
    question: "Is Avela Airways a real airline?",
    facts: "Avela Airways is fictional. This website's Avela schedules and tickets are a demo; it does not sell or issue real Avela tickets.",
    variants: [
      "is avela real",
      "is avela airways real",
      "is avela a real airline",
      "is this a real airline",
      "does avela airways exist",
      "does avela exist",
    ],
  },
  {
    id: "avela-is-real",
    language: "ar",
    question: "هل شركة أفلا للطيران حقيقية؟",
    facts: "شركة أفلا للطيران خيالية. الجداول والتذاكر الخاصة بأفلا في هذا الموقع تجريبية، ولا يبيع الموقع تذاكر حقيقية باسم أفلا.",
    variants: [
      "هل أفلا حقيقية",
      "هل شركة أفلا حقيقية",
      "هل شركة أفلا للطيران حقيقية",
      "هل أفلا شركة طيران حقيقية",
      "هل هذه شركة طيران حقيقية",
      "هل أفلا موجودة",
    ],
  },
  {
    id: "account-needed",
    language: "en",
    question: "Do I need an account to use Avela?",
    facts: "No account is required to use this public demo. Demo trip information is stored in the current browser.",
    variants: [
      "do i need an account",
      "do i need an account to use avela",
      "do i need to create an account",
      "do i need to sign up",
      "can i use avela without an account",
      "can i use this without signing up",
    ],
  },
  {
    id: "account-needed",
    language: "ar",
    question: "هل أحتاج إلى حساب لاستخدام أفلا؟",
    facts: "لا تحتاج إلى حساب لاستخدام هذا العرض التجريبي. تُحفظ معلومات الرحلات التجريبية في المتصفح الحالي.",
    variants: [
      "هل أحتاج إلى حساب",
      "هل أحتاج إلى حساب لاستخدام أفلا",
      "هل يجب أن أنشئ حسابا",
      "هل أحتاج إلى التسجيل",
      "هل يمكنني استخدام أفلا بدون حساب",
      "هل يمكنني استخدام الموقع بدون تسجيل",
    ],
  },
  {
    id: "assistant-capabilities",
    language: "en",
    question: "What can Ask Avela help me with?",
    facts: "Ask Avela can help with general trip planning and destination ideas. When asked, it can look up indicative fare quotes and destination weather using the site's travel data tools. It cannot book real flights or issue tickets.",
    variants: [
      "what can ask avela help me with",
      "what can ask avela help with",
      "what can i ask avela",
      "what does ask avela do",
      "how can avela help me",
    ],
  },
  {
    id: "assistant-capabilities",
    language: "ar",
    question: "بماذا يمكن لمساعد أفلا أن يساعدني؟",
    facts: "يمكن لمساعد أفلا المساعدة في التخطيط العام للرحلات واقتراح الوجهات. وعند الطلب، يمكنه البحث عن أسعار استرشادية وحالة الطقس باستخدام أدوات بيانات السفر في الموقع. لا يمكنه حجز رحلات حقيقية أو إصدار تذاكر.",
    variants: [
      "بماذا يمكن لمساعد أفلا أن يساعدني",
      "كيف يمكن لمساعد أفلا مساعدتي",
      "ماذا يمكنني أن أسأل أفلا",
      "ما الذي يفعله مساعد أفلا",
    ],
  },
];

function normalizeQuestion(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const phraseToFaq = new Map<string, FaqIntent>();
for (const definition of faqDefinitions) {
  const intent: FaqIntent = {
    id: definition.id,
    language: definition.language,
    question: definition.question,
    facts: definition.facts,
    promptVersion: FAQ_PROMPT_VERSION,
  };
  for (const variant of definition.variants) {
    phraseToFaq.set(normalizeQuestion(variant), intent);
  }
  phraseToFaq.set(normalizeQuestion(definition.question), intent);
}

/** Only an exact, curated standalone phrase is eligible for FAQ caching. */
export function matchStandaloneFaq(question: string): FaqIntent | undefined {
  return phraseToFaq.get(normalizeQuestion(question));
}

type CacheEntry = { reply: string; expiresAt: number };

export class FaqReplyCache {
  private readonly entries = new Map<string, CacheEntry>();
  private readonly pending = new Map<string, Promise<string>>();

  constructor(
    private readonly options: {
      ttlMs?: number;
      maxEntries?: number;
      now?: () => number;
    } = {},
  ) {}

  private get ttlMs() {
    return this.options.ttlMs ?? 7 * 24 * 60 * 60 * 1000;
  }

  private get maxEntries() {
    return this.options.maxEntries ?? 128;
  }

  private now() {
    return this.options.now?.() ?? Date.now();
  }

  private key(intent: FaqIntent) {
    return JSON.stringify([intent.id, intent.language, intent.promptVersion]);
  }

  get(intent: FaqIntent): string | undefined {
    const key = this.key(intent);
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.reply;
  }

  async getOrLoad(intent: FaqIntent, load: () => Promise<string>): Promise<string> {
    const cached = this.get(intent);
    if (cached !== undefined) return cached;

    const key = this.key(intent);
    const inFlight = this.pending.get(key);
    if (inFlight) return inFlight;

    const pending = Promise.resolve()
      .then(load)
      .then((reply) => {
        const normalizedReply = reply.trim();
        if (normalizedReply) this.set(key, normalizedReply);
        return normalizedReply;
      })
      .finally(() => {
        if (this.pending.get(key) === pending) this.pending.delete(key);
      });

    this.pending.set(key, pending);
    return pending;
  }

  private set(key: string, reply: string) {
    if (this.maxEntries <= 0 || this.ttlMs <= 0) return;
    this.entries.delete(key);
    while (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
    this.entries.set(key, { reply, expiresAt: this.now() + this.ttlMs });
  }
}
