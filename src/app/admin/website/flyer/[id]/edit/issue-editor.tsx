"use client";

import Image from "next/image";
import { useActionState, useEffect, useState, useTransition, type ChangeEvent } from "react";
import { submitOnEnter } from "@/lib/submit-on-enter";
import {
  BLOCK_TYPES,
  MAX_BLOCKS,
  MAX_NEWSLETTER_IMAGE_BYTES,
  slugify,
  type BlockType,
  type NewsletterBlock,
  type NewsletterIssue,
} from "@/lib/newsletter";
import {
  deleteIssue,
  saveIssue,
  setIssueStatus,
  uploadNewsletterImage,
  type ActionState,
} from "../../actions";

const initialState: ActionState = { error: null, success: null };

const inputClass =
  "rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-200";
const labelClass = "text-sm font-medium text-stone-700";
const hintClass = "text-xs text-stone-500";

// Editable form of a story: text areas hold paragraphs (blank line between)
// and list items (one per line); converted back to blocks on save.
type EditBlock = {
  key: string;
  type: BlockType;
  kicker: string;
  headline: string;
  body: string;
  photo: string;
  photoAlt: string;
  footnote: string;
  price: string;
  ctaLabel: string;
  ctaHref: string;
  intro: string;
  outro: string;
  ordered: boolean;
  items: string;
  faq: { q: string; a: string }[];
};

let keySeq = 0;
const newKey = () => `b${Date.now()}-${keySeq++}`;

function blank(type: BlockType): EditBlock {
  return {
    key: newKey(), type, kicker: "", headline: "", body: "", photo: "", photoAlt: "", footnote: "",
    price: "", ctaLabel: "", ctaHref: "", intro: "", outro: "", ordered: type === "list", items: "",
    faq: type === "faq" ? [{ q: "", a: "" }] : [],
  };
}

function toEdit(b: NewsletterBlock): EditBlock {
  const e = blank(b.type);
  e.headline = b.headline;
  if ("kicker" in b) e.kicker = b.kicker ?? "";
  if ("body" in b) e.body = b.body.join("\n\n");
  if ("photo" in b) e.photo = b.photo ?? "";
  if ("photoAlt" in b) e.photoAlt = b.photoAlt ?? "";
  if (b.type === "feature") e.footnote = b.footnote ?? "";
  if (b.type === "product") e.price = b.price ?? "";
  if ("cta" in b && b.cta) {
    e.ctaLabel = b.cta.label;
    e.ctaHref = b.cta.href;
  }
  if (b.type === "list") {
    e.intro = b.intro ?? "";
    e.outro = b.outro ?? "";
    e.ordered = !!b.ordered;
    e.items = b.items.join("\n");
  }
  if (b.type === "faq") e.faq = b.items.length ? b.items : [{ q: "", a: "" }];
  return e;
}

const paragraphs = (s: string) => s.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
const cta = (e: EditBlock) => (e.ctaLabel.trim() && e.ctaHref.trim() ? { label: e.ctaLabel, href: e.ctaHref } : undefined);

function fromEdit(e: EditBlock): NewsletterBlock {
  switch (e.type) {
    case "feature":
      return { type: "feature", kicker: e.kicker, headline: e.headline, body: paragraphs(e.body), photo: e.photo || undefined, photoAlt: e.photoAlt, footnote: e.footnote };
    case "product":
      return { type: "product", kicker: e.kicker, headline: e.headline, body: paragraphs(e.body), photo: e.photo, photoAlt: e.photoAlt, price: e.price, cta: cta(e) };
    case "list":
      return { type: "list", kicker: e.kicker, headline: e.headline, intro: e.intro, ordered: e.ordered, items: e.items.split("\n").map((s) => s.trim()).filter(Boolean), outro: e.outro };
    case "faq":
      return { type: "faq", headline: e.headline, items: e.faq };
    case "note":
      return { type: "note", kicker: e.kicker, headline: e.headline, body: paragraphs(e.body), cta: cta(e) };
  }
}

const typeLabel = (t: BlockType) => BLOCK_TYPES.find((b) => b.type === t)?.label ?? t;

export function IssueEditor({ issue, websiteUrl }: { issue: NewsletterIssue; websiteUrl: string }) {
  const [dirty, setDirty] = useState(false);
  // Saving clears "unsaved changes" once the server confirms it.
  const [state, formAction, saving] = useActionState(async (prev: ActionState, fd: FormData) => {
    const result = await saveIssue(prev, fd);
    if (result.success) setDirty(false);
    return result;
  }, initialState);
  const [blocks, setBlocks] = useState<EditBlock[]>(() => issue.blocks.map(toEdit));
  const [title, setTitle] = useState(issue.title);
  const [slug, setSlug] = useState(issue.slug);
  const [slugTouched, setSlugTouched] = useState(issue.status === "published");
  const [number, setNumber] = useState(String(issue.number));
  const [issueDate, setIssueDate] = useState(issue.issue_date);
  const [dek, setDek] = useState(issue.dek);
  const [statusMsg, setStatusMsg] = useState<ActionState>(initialState);
  const [busy, startTransition] = useTransition();

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const touch = () => setDirty(true);
  const update = (key: string, patch: Partial<EditBlock>) => {
    setBlocks((bs) => bs.map((b) => (b.key === key ? { ...b, ...patch } : b)));
    touch();
  };
  const move = (i: number, d: -1 | 1) => {
    setBlocks((bs) => {
      const j = i + d;
      if (j < 0 || j >= bs.length) return bs;
      const copy = [...bs];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
    touch();
  };
  const remove = (key: string) => {
    if (!window.confirm("Remove this story?")) return;
    setBlocks((bs) => bs.filter((b) => b.key !== key));
    touch();
  };
  const add = (type: BlockType) => {
    setBlocks((bs) => [...bs, blank(type)]);
    touch();
  };

  const autoSlug = (t: string, n: string) => {
    const s = slugify(t);
    return s ? `no-${n}-${s}` : `no-${n}`;
  };

  const publishToggle = () =>
    startTransition(async () => {
      setStatusMsg(await setIssueStatus(issue.id, issue.status === "published" ? "draft" : "published"));
    });
  const onDelete = () => {
    if (!window.confirm(`Delete "${issue.title}"? This can't be undone.`)) return;
    startTransition(async () => {
      setStatusMsg(await deleteIssue(issue.id));
    });
  };

  const published = issue.status === "published";
  const liveUrl = `${websiteUrl}/flyer/${issue.slug}`;

  return (
    <div className="space-y-6">
      {/* Status + publish controls */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span
            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${published ? "bg-green-100 text-green-800" : "bg-stone-100 text-stone-700"}`}
          >
            {published ? "Published" : "Draft"}
          </span>
          {published ? (
            <a href={liveUrl} target="_blank" rel="noreferrer" className="font-medium text-brand-700 hover:underline">
              View on the website ↗
            </a>
          ) : (
            <span className="text-stone-500">Only admins can see drafts.</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {dirty && <span className="text-sm text-amber-700">Save your changes before publishing.</span>}
          <button
            type="button"
            onClick={publishToggle}
            disabled={busy || dirty}
            className={`rounded-lg px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${
              published ? "border border-stone-300 bg-white text-stone-800 hover:bg-stone-50" : "bg-green-700 text-white hover:bg-green-800"
            }`}
          >
            {busy ? "Working…" : published ? "Unpublish" : "Publish"}
          </button>
        </div>
        {(statusMsg.error || statusMsg.success) && (
          <p
            role="status"
            className={`w-full rounded-lg px-3 py-2 text-sm ${statusMsg.error ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"}`}
          >
            {statusMsg.error ?? statusMsg.success}
          </p>
        )}
      </section>

      <form action={formAction} onKeyDown={submitOnEnter} className="space-y-6">
        <input type="hidden" name="id" value={issue.id} />
        <input type="hidden" name="blocks" value={JSON.stringify(blocks.map(fromEdit))} />

        {/* Issue details */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="mb-4 font-semibold text-stone-900">Issue details</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_8rem_11rem]">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="f-title" className={labelClass}>Title *</label>
              <input
                id="f-title"
                name="title"
                required
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (!slugTouched) setSlug(autoSlug(e.target.value, number));
                  touch();
                }}
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="f-number" className={labelClass}>Issue no.</label>
              <input
                id="f-number"
                name="number"
                type="number"
                min={1}
                value={number}
                onChange={(e) => {
                  setNumber(e.target.value);
                  if (!slugTouched) setSlug(autoSlug(title, e.target.value));
                  touch();
                }}
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="f-date" className={labelClass}>Date</label>
              <input id="f-date" name="issue_date" type="date" value={issueDate} onChange={(e) => { setIssueDate(e.target.value); touch(); }} className={inputClass} />
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-3">
              <label htmlFor="f-dek" className={labelClass}>Intro line</label>
              <textarea id="f-dek" name="dek" rows={2} value={dek} onChange={(e) => { setDek(e.target.value); touch(); }} maxLength={1000} className={inputClass} />
              <p className={hintClass}>One or two sentences under the title, e.g. what&apos;s in this issue.</p>
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-3">
              <label htmlFor="f-slug" className={labelClass}>Web address</label>
              <div className="flex items-center gap-2 text-sm text-stone-500">
                <span className="shrink-0">…/flyer/</span>
                <input
                  id="f-slug"
                  name="slug"
                  value={slug}
                  onChange={(e) => {
                    setSlug(e.target.value);
                    setSlugTouched(true);
                    touch();
                  }}
                  className={`${inputClass} w-full`}
                />
              </div>
              <p className={hintClass}>
                Filled in from the title. {published && "This issue is published: changing the address breaks links people have shared."}
              </p>
            </div>
          </div>
        </section>

        {/* Stories */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="mb-1 font-semibold text-stone-900">Stories</h2>
          <p className="mb-5 text-sm text-stone-500">They appear on the website in this order.</p>

          {blocks.length === 0 && <p className="mb-5 rounded-lg bg-stone-50 px-4 py-6 text-center text-sm text-stone-500">No stories yet. Add one below.</p>}

          <ol className="space-y-5">
            {blocks.map((b, i) => (
              <li key={b.key} className="rounded-xl border border-stone-200 bg-stone-50/60 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-stone-800">
                    {i + 1}. {typeLabel(b.type)}
                    {b.headline && <span className="font-normal text-stone-500">: {b.headline}</span>}
                  </p>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move story ${i + 1} up`} className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-sm disabled:opacity-40">↑</button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === blocks.length - 1} aria-label={`Move story ${i + 1} down`} className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-sm disabled:opacity-40">↓</button>
                    <button type="button" onClick={() => remove(b.key)} className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-sm text-red-700 hover:bg-red-50">Remove</button>
                  </div>
                </div>
                <BlockFields block={b} index={i} onChange={(patch) => update(b.key, patch)} />
              </li>
            ))}
          </ol>

          <div className="mt-5 border-t border-stone-200 pt-5">
            <p className="mb-2 text-sm font-medium text-stone-700">Add a story</p>
            <div className="flex flex-wrap gap-2">
              {BLOCK_TYPES.map((t) => (
                <button
                  key={t.type}
                  type="button"
                  title={t.hint}
                  onClick={() => add(t.type)}
                  disabled={blocks.length >= MAX_BLOCKS}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-40"
                >
                  + {t.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Save bar */}
        <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-3 border-t border-stone-200 bg-white/95 px-4 py-3 backdrop-blur">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save"}
          </button>
          {dirty && !saving && <span className="text-sm text-amber-700">Unsaved changes</span>}
          {state.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
          {state.success && !dirty && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{state.success}</p>}
        </div>
      </form>

      <section className="rounded-2xl border border-red-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">Delete this issue</h2>
        <p className="mt-1 text-sm text-stone-500">Removes it from the website and the archive for good.</p>
        <button type="button" onClick={onDelete} disabled={busy} className="mt-3 rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
          Delete issue
        </button>
      </section>
    </div>
  );
}

function BlockFields({ block: b, index, onChange }: { block: EditBlock; index: number; onChange: (p: Partial<EditBlock>) => void }) {
  const id = (f: string) => `s${index}-${f}`;
  const text = (f: keyof EditBlock, label: string, opts: { hint?: string; required?: boolean; placeholder?: string } = {}) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id(f)} className={labelClass}>{label}{opts.required && " *"}</label>
      <input id={id(f)} value={b[f] as string} placeholder={opts.placeholder} onChange={(e) => onChange({ [f]: e.target.value } as Partial<EditBlock>)} className={inputClass} />
      {opts.hint && <p className={hintClass}>{opts.hint}</p>}
    </div>
  );
  const area = (f: keyof EditBlock, label: string, rows: number, hint?: string) => (
    <div className="flex flex-col gap-1.5 sm:col-span-2">
      <label htmlFor={id(f)} className={labelClass}>{label}</label>
      <textarea id={id(f)} rows={rows} value={b[f] as string} onChange={(e) => onChange({ [f]: e.target.value } as Partial<EditBlock>)} className={inputClass} />
      {hint && <p className={hintClass}>{hint}</p>}
    </div>
  );

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {b.type !== "faq" && text("kicker", "Label", { hint: "Small tag above the headline, e.g. “New hotness”. Optional.", placeholder: "Optional" })}
      {text("headline", "Headline", { required: true })}

      {(b.type === "feature" || b.type === "product" || b.type === "note") &&
        area("body", "Text", b.type === "feature" ? 8 : 4, "Leave a blank line between paragraphs.")}

      {(b.type === "feature" || b.type === "product") && (
        <PhotoField block={b} index={index} required={b.type === "product"} onChange={onChange} />
      )}

      {b.type === "feature" && area("footnote", "Footnote", 2, "Small italic line under the story. Optional.")}
      {b.type === "product" && text("price", "Price", { placeholder: "e.g. $12.95", hint: "Shown on a sticker over the photo. Optional." })}

      {(b.type === "product" || b.type === "note") && (
        <>
          {text("ctaLabel", "Button text", { placeholder: "e.g. Order catering", hint: "Optional. Needs a link too." })}
          {text("ctaHref", "Button link", { placeholder: "/menu or https://…", hint: "A page on the site (starts with /) or a full https:// address." })}
        </>
      )}

      {b.type === "list" && (
        <>
          {area("intro", "Intro", 2, "Optional line before the list.")}
          {area("items", "List items", 5, "One per line.")}
          <label className="flex items-center gap-2 text-sm text-stone-700 sm:col-span-2">
            <input type="checkbox" checked={b.ordered} onChange={(e) => onChange({ ordered: e.target.checked })} className="size-4" />
            Numbered list (otherwise bullets)
          </label>
          {area("outro", "Closing line", 2, "Optional line after the list.")}
        </>
      )}

      {b.type === "faq" && (
        <div className="space-y-3 sm:col-span-2">
          {b.faq.map((qa, qi) => (
            <div key={qi} className="grid grid-cols-1 gap-2 rounded-lg border border-stone-200 bg-white p-3">
              <label htmlFor={id(`q${qi}`)} className={labelClass}>Question {qi + 1}</label>
              <input id={id(`q${qi}`)} value={qa.q} onChange={(e) => onChange({ faq: b.faq.map((x, k) => (k === qi ? { ...x, q: e.target.value } : x)) })} className={inputClass} />
              <label htmlFor={id(`a${qi}`)} className={labelClass}>Answer</label>
              <textarea id={id(`a${qi}`)} rows={3} value={qa.a} onChange={(e) => onChange({ faq: b.faq.map((x, k) => (k === qi ? { ...x, a: e.target.value } : x)) })} className={inputClass} />
              <button type="button" onClick={() => onChange({ faq: b.faq.filter((_, k) => k !== qi) })} disabled={b.faq.length === 1} className="justify-self-start text-sm font-medium text-red-700 hover:underline disabled:opacity-40">
                Remove this question
              </button>
            </div>
          ))}
          <button type="button" onClick={() => onChange({ faq: [...b.faq, { q: "", a: "" }] })} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-stone-50">
            + Add a question
          </button>
        </div>
      )}
    </div>
  );
}

function PhotoField({ block: b, index, required, onChange }: { block: EditBlock; index: number; required: boolean; onChange: (p: Partial<EditBlock>) => void }) {
  const [uploading, startUpload] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_NEWSLETTER_IMAGE_BYTES) {
      setError(`That photo is ${(file.size / 1024 / 1024).toFixed(1)}MB. Please use one under 2MB (try exporting it smaller).`);
      return;
    }
    setError(null);
    const fd = new FormData();
    fd.append("image", file);
    startUpload(async () => {
      const res = await uploadNewsletterImage(fd);
      if (res.error) setError(res.error);
      else if (res.url) onChange({ photo: res.url });
    });
  };

  return (
    <div className="flex flex-col gap-2 sm:col-span-2">
      <span className={labelClass}>Photo{required && " *"}</span>
      <div className="flex flex-wrap items-start gap-4">
        {b.photo ? (
          <Image src={b.photo} alt="" width={240} height={240} className="h-28 w-28 rounded-lg border border-stone-200 bg-white object-cover" />
        ) : (
          <div className="grid h-28 w-28 place-items-center rounded-lg border border-dashed border-stone-300 bg-white text-xs text-stone-400">No photo</div>
        )}
        <div className="flex flex-col gap-2">
          <label className="w-fit cursor-pointer rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50">
            {uploading ? "Uploading…" : b.photo ? "Replace photo" : "Upload photo"}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onFile} disabled={uploading} className="sr-only" />
          </label>
          {b.photo && !required && (
            <button type="button" onClick={() => onChange({ photo: "", photoAlt: "" })} className="w-fit text-sm font-medium text-red-700 hover:underline">
              Remove photo
            </button>
          )}
          <p className={hintClass}>JPG, PNG or WebP, up to 2MB.</p>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        </div>
      </div>
      {b.photo && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`s${index}-photoAlt`} className={labelClass}>Photo description</label>
          <input id={`s${index}-photoAlt`} value={b.photoAlt} onChange={(e) => onChange({ photoAlt: e.target.value })} placeholder="e.g. Prime rib sandwich on a French Onion bagel" className={inputClass} />
          <p className={hintClass}>Read aloud by screen readers for guests who can&apos;t see the photo.</p>
        </div>
      )}
    </div>
  );
}
