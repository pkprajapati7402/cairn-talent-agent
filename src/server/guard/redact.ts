const PUBLIC_ALUMNX_EMAILS = new Set(["support@alumnx.com"]);
const PUBLIC_ALUMNX_PHONES = new Set(["919949014298", "9949014298"]);
const PUBLIC_ALUMNX_DOMAINS = new Set([
  "alumnx.com",
  "www.alumnx.com",
  "linkedin.com",
  "www.linkedin.com",
  "chat.whatsapp.com",
]);

export interface RedactionResult {
  text: string;
  redactedCount: number;
  categories: string[];
}

export function redactPersonalData(input: string): RedactionResult {
  let text = input;
  let redactedCount = 0;
  const categories = new Set<string>();

  // 1. Emails (preserve official support@alumnx.com)
  text = text.replace(
    /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
    (match) => {
      if (PUBLIC_ALUMNX_EMAILS.has(match.toLowerCase())) {
        return match;
      }
      redactedCount++;
      categories.add("email");
      return "[REDACTED_EMAIL]";
    },
  );

  // 2. Phone numbers (preserve Alumnx public helpline)
  text = text.replace(
    /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4,5}\b/g,
    (match) => {
      const digits = match.replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 14) {
        return match;
      }
      // Avoid redacting currency amounts or dates like 2026-2027
      if (/^(?:19|20)\d{2}/.test(digits) && digits.length <= 8) {
        return match;
      }
      if (PUBLIC_ALUMNX_PHONES.has(digits)) {
        return match;
      }
      redactedCount++;
      categories.add("phone");
      return "[REDACTED_PHONE]";
    },
  );

  // 3. Explicit personal URLs (preserve Alumnx KB domains)
  text = text.replace(/https?:\/\/[^\s)>,]+/gi, (rawMatch) => {
    const cleaned = rawMatch.replace(/[.,;:!?]+$/, "");
    const trailing = rawMatch.slice(cleaned.length);
    try {
      const u = new URL(cleaned);
      if (PUBLIC_ALUMNX_DOMAINS.has(u.hostname.toLowerCase())) {
        return rawMatch;
      }
    } catch {
      // fall through
    }
    redactedCount++;
    categories.add("url");
    return `[REDACTED_URL]${trailing}`;
  });

  // 4. Labeled personal fields (e.g. "My name is ...", "Name: ...", "Address: ...")
  text = text.replace(
    /\b([Mm]y\s+name\s+is\s+|[Ii]\s+am\s+|[Nn]ame\s*:\s*)([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/g,
    (_full, prefix: string) => {
      redactedCount++;
      categories.add("name");
      return `${prefix}[REDACTED_NAME]`;
    },
  );

  text = text.replace(
    /\b(address\s*:\s*)([^\n]{6,120})/gi,
    (_full, prefix: string) => {
      redactedCount++;
      categories.add("address");
      return `${prefix}[REDACTED_ADDRESS]`;
    },
  );

  return {
    text,
    redactedCount,
    categories: Array.from(categories),
  };
}
