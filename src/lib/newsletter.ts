// The website newsletter ("The Baltik's Flyer"). Issues are edited in
// /admin/website/flyer and stored in public.newsletter_issues; the public
// website (baltiksbagel.com) reads published ones. Block shapes must match the
// website's FlyerBlock type (src/data/flyer.ts in baltiksbagel-site).

export type Cta = { label: string; href: string };

export type NewsletterBlock =
  | { type: "feature"; kicker?: string; headline: string; body: string[]; photo?: string; photoAlt?: string; footnote?: string }
  | { type: "product"; kicker?: string; headline: string; body: string[]; photo: string; photoAlt: string; price?: string; cta?: Cta }
  | { type: "list"; kicker?: string; headline: string; intro?: string; ordered?: boolean; items: string[]; outro?: string }
  | { type: "faq"; headline: string; items: { q: string; a: string }[] }
  | { type: "note"; kicker?: string; headline: string; body: string[]; cta?: Cta };

export type BlockType = NewsletterBlock["type"];

export const BLOCK_TYPES: { type: BlockType; label: string; hint: string }[] = [
  { type: "feature", label: "Feature story", hint: "Lead story with a big headline, paragraphs and an optional photo" },
  { type: "product", label: "Product", hint: "Photo, name, price and a button (e.g. a new sandwich or catering item)" },
  { type: "note", label: "Note", hint: "Short news in a white box, with an optional button" },
  { type: "list", label: "List", hint: "Numbered or bulleted list, like our values" },
  { type: "faq", label: "Q & A", hint: "Questions and answers" },
];

export type NewsletterIssue = {
  id: string;
  slug: string;
  number: number;
  issue_date: string;
  title: string;
  dek: string;
  blocks: NewsletterBlock[];
  status: "draft" | "published";
  published_at: string | null;
  updated_at: string;
  updated_by: string | null;
};

export const NEWSLETTER_BUCKET = "newsletter-images";
export const MAX_NEWSLETTER_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_BLOCKS = 30;

export function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

export function issueSlug(number: number, title: string) {
  const t = slugify(title);
  return t ? `no-${number}-${t}` : `no-${number}`;
}

// ---------------------------------------------------------------------------
// Server-side cleaning. Whatever the browser sends, only well-formed blocks
// with trimmed, length-limited text and safe links/photos get saved.
// ---------------------------------------------------------------------------

type Raw = Record<string, unknown>;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const opt = (v: unknown, max: number) => str(v, max) || undefined;
const lines = (v: unknown, maxItems: number, maxLen: number) =>
  (Array.isArray(v) ? v : [])
    .map((x) => str(x, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);

/** Links: site paths ("/menu") or https URLs only. */
function cleanHref(v: unknown): string | undefined {
  const h = str(v, 500);
  if (/^\/(?!\/)[\w\-./#?=&%]*$/.test(h)) return h;
  if (/^https:\/\/[^\s"'<>]+$/i.test(h)) return h;
  return undefined;
}

function cleanCta(v: unknown): Cta | undefined {
  if (!v || typeof v !== "object") return undefined;
  const c = v as Raw;
  const label = str(c.label, 60);
  const href = cleanHref(c.href);
  return label && href ? { label, href } : undefined;
}

/** Photos: only files in our own newsletter bucket. */
function cleanPhoto(v: unknown, storagePrefix: string): string | undefined {
  const p = str(v, 1000);
  return p.startsWith(storagePrefix) ? p : undefined;
}

export function cleanBlocks(input: unknown, storagePrefix: string): { blocks: NewsletterBlock[]; errors: string[] } {
  const errors: string[] = [];
  const blocks: NewsletterBlock[] = [];
  const list = Array.isArray(input) ? input.slice(0, MAX_BLOCKS) : [];
  list.forEach((raw, i) => {
    if (!raw || typeof raw !== "object") return;
    const b = raw as Raw;
    const n = i + 1;
    const headline = str(b.headline, 200);
    if (!headline) errors.push(`Story ${n}: add a headline.`);
    const kicker = opt(b.kicker, 60);
    switch (b.type) {
      case "feature": {
        const body = lines(b.body, 20, 4000);
        if (!body.length) errors.push(`Story ${n}: add some text.`);
        const photo = cleanPhoto(b.photo, storagePrefix);
        blocks.push({ type: "feature", kicker, headline, body, photo, photoAlt: photo ? opt(b.photoAlt, 300) : undefined, footnote: opt(b.footnote, 500) });
        break;
      }
      case "product": {
        const body = lines(b.body, 10, 2000);
        const photo = cleanPhoto(b.photo, storagePrefix);
        const photoAlt = str(b.photoAlt, 300);
        if (!photo) errors.push(`Story ${n}: upload a photo.`);
        if (photo && !photoAlt) errors.push(`Story ${n}: describe the photo (for screen readers).`);
        blocks.push({ type: "product", kicker, headline, body, photo: photo ?? "", photoAlt, price: opt(b.price, 40), cta: cleanCta(b.cta) });
        break;
      }
      case "list": {
        const items = lines(b.items, 30, 500);
        if (!items.length) errors.push(`Story ${n}: add at least one list item.`);
        blocks.push({ type: "list", kicker, headline, intro: opt(b.intro, 500), ordered: b.ordered === true, items, outro: opt(b.outro, 1000) });
        break;
      }
      case "faq": {
        const items = (Array.isArray(b.items) ? b.items : [])
          .map((x) => (x && typeof x === "object" ? { q: str((x as Raw).q, 300), a: str((x as Raw).a, 3000) } : null))
          .filter((x): x is { q: string; a: string } => !!x && !!x.q && !!x.a)
          .slice(0, 20);
        if (!items.length) errors.push(`Story ${n}: add at least one question and answer.`);
        blocks.push({ type: "faq", headline, items });
        break;
      }
      case "note": {
        const body = lines(b.body, 10, 2000);
        if (!body.length) errors.push(`Story ${n}: add some text.`);
        blocks.push({ type: "note", kicker, headline, body, cta: cleanCta(b.cta) });
        break;
      }
      default:
        errors.push(`Story ${n}: unknown story type.`);
    }
  });
  return { blocks, errors };
}
