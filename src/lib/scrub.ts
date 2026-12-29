// Hides phone numbers, emails and WhatsApp mentions in free text before it is saved (bid messages, chat), so jobs stay on
// Servigic. Phone numbers are found even when written with spaces or dashes ("0300 123 45 67", "0 3 0 0 ..."), in Urdu digits
// ("۰۳۰۰...") or in words, English, Roman Urdu or Urdu ("zero three zero zero ...", "sifar teen sifar sifar ...", "double five").
// Prices, sizes and house numbers are left alone: a phone number needs 10 or more digits in one run (a comma ends a run, so
// "1,500" or "Rs 2,000 3,500" never joins up), while "House 12, Street 4", "1.5 ton", "10x12" or "Rs 15000" are far shorter.

export const CONTACT_PLACEHOLDER = "[number hidden · please keep the chat in the app]";

const WORD_DIGITS: Record<string, string> = {
  zero: "0", oh: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9",
  sifar: "0", sifr: "0", aik: "1", ek: "1", ik: "1", do: "2", teen: "3", tin: "3", char: "4", chaar: "4", chār: "4",
  panch: "5", paanch: "5", pānch: "5", chay: "6", chhe: "6", chhay: "6", che: "6", chey: "6", saat: "7", sat: "7",
  aath: "8", ath: "8", aath_: "8", nau: "9", naw: "9", no: "9",
  "صفر": "0", "ایک": "1", "دو": "2", "تین": "3", "چار": "4", "پانچ": "5", "چھ": "6", "چھے": "6", "سات": "7", "آٹھ": "8", "نو": "9",
};
const REPEAT: Record<string, number> = { double: 2, triple: 3, dabal: 2, "ڈبل": 2 };

const wordAlt = [...Object.keys(WORD_DIGITS), ...Object.keys(REPEAT)]
  .filter((w) => !w.endsWith("_"))
  .sort((a, b) => b.length - a.length)
  .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  .join("|");
// One "unit" = a group of digits or one number word (a whole word: no letter right before or after it).
const UNIT = `(?:\\d+|(?<!\\p{L})(?:${wordAlt})(?!\\p{L}))`;
// A run = units joined only by spaces, dashes, dots, slashes or brackets (never commas), with an optional leading "+".
const RUN = new RegExp(`\\+?${UNIT}(?:[\\s\\-./()]*${UNIT})+`, "giu");
const UNIT_ONE = new RegExp(UNIT, "giu");
const OTHER = /[\w.-]+@[\w.-]+\.[a-z]{2,}|\bwhats\s?app\b|\bwatsapp\b|\bواٹس\s?ایپ\b/giu;

const toAsciiDigits = (s: string) => s.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

/** How many digits a run stands for ("double five" = 2, "0300" = 4). */
function digitCount(run: string): number {
  let n = 0;
  let repeat = 1;
  for (const m of run.matchAll(UNIT_ONE)) {
    const u = m[0].toLowerCase();
    if (REPEAT[u]) {
      repeat = REPEAT[u];
      continue;
    }
    n += (/^\d+$/.test(u) ? u.length : 1) * repeat;
    repeat = 1;
  }
  return n;
}

/** The text with contact details replaced, and whether anything was hidden. */
export function scrubContact(text: string): { text: string; hidden: boolean } {
  let hidden = false;
  let out = toAsciiDigits(text).replace(RUN, (run) => {
    if (digitCount(run) < 10) return run;
    hidden = true;
    return CONTACT_PLACEHOLDER;
  });
  out = out.replace(OTHER, () => {
    hidden = true;
    return CONTACT_PLACEHOLDER;
  });
  // Nothing found: return the text exactly as typed (Urdu digits included).
  return hidden ? { text: out, hidden } : { text, hidden: false };
}

export function scrubContactInfo(text: string): string {
  return scrubContact(text).text;
}
