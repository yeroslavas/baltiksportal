"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  cleanBlocks,
  issueSlug,
  MAX_NEWSLETTER_IMAGE_BYTES,
  NEWSLETTER_BUCKET,
  slugify,
} from "@/lib/newsletter";

export type ActionState = { error: string | null; success: string | null };

const IMAGE_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

// Public URL prefix of the newsletter bucket; only photos under it are kept.
function storagePrefix() {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${NEWSLETTER_BUCKET}/`;
}

function revalidateFlyer(id?: string) {
  revalidatePath("/admin/website/flyer");
  if (id) revalidatePath(`/admin/website/flyer/${id}/edit`);
}

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export async function createIssue(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireAdmin();
  const get = (k: string) => String(formData.get(k) ?? "").trim();
  const title = get("title");
  const number = Number(get("number"));
  const issueDate = get("issue_date");

  if (!title) return { error: "Give the issue a title.", success: null };
  if (!Number.isInteger(number) || number < 1) return { error: "Issue number must be a whole number, 1 or higher.", success: null };
  if (!isDate(issueDate)) return { error: "Pick a date for the issue.", success: null };

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("newsletter_issues")
    .insert({
      title: title.slice(0, 200),
      number,
      issue_date: issueDate,
      slug: issueSlug(number, title),
      created_by: user.email,
      updated_by: user.email,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return { error: `Issue No. ${number} (or that web address) already exists.`, success: null };
    return { error: error.message, success: null };
  }
  revalidateFlyer();
  redirect(`/admin/website/flyer/${data.id}/edit`);
}

export async function saveIssue(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireAdmin();
  const get = (k: string) => String(formData.get(k) ?? "").trim();
  const id = get("id");
  const title = get("title");
  const number = Number(get("number"));
  const issueDate = get("issue_date");
  const dek = get("dek");
  const slug = slugify(get("slug"));

  if (!id) return { error: "Missing issue.", success: null };
  if (!title) return { error: "Give the issue a title.", success: null };
  if (!Number.isInteger(number) || number < 1) return { error: "Issue number must be a whole number, 1 or higher.", success: null };
  if (!isDate(issueDate)) return { error: "Pick a date for the issue.", success: null };
  if (!slug) return { error: "The web address can only use letters, numbers and dashes.", success: null };
  if (dek.length > 1000) return { error: "Keep the intro under 1,000 characters.", success: null };

  let rawBlocks: unknown;
  try {
    rawBlocks = JSON.parse(get("blocks") || "[]");
  } catch {
    return { error: "Couldn't read the stories. Please try again.", success: null };
  }
  const { blocks, errors } = cleanBlocks(rawBlocks, storagePrefix());
  if (errors.length) return { error: errors.join(" "), success: null };

  const admin = createAdminClient();
  const { error } = await admin
    .from("newsletter_issues")
    .update({
      title: title.slice(0, 200),
      number,
      issue_date: issueDate,
      dek,
      slug,
      blocks,
      updated_by: user.email,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) {
    if (error.code === "23505") return { error: `Issue No. ${number} or that web address is already used by another issue.`, success: null };
    return { error: error.message, success: null };
  }
  revalidateFlyer(id);
  return { error: null, success: "Saved." };
}

export async function setIssueStatus(id: string, status: "draft" | "published"): Promise<ActionState> {
  const user = await requireAdmin();
  const admin = createAdminClient();

  if (status === "published") {
    // Don't publish an issue that wouldn't pass the editor's own checks.
    const { data: issue, error: readErr } = await admin
      .from("newsletter_issues")
      .select("blocks")
      .eq("id", id)
      .single();
    if (readErr) return { error: readErr.message, success: null };
    const { blocks, errors } = cleanBlocks(issue.blocks, storagePrefix());
    if (errors.length) return { error: errors.join(" "), success: null };
    if (!blocks.length) return { error: "Add at least one story before publishing.", success: null };
  }

  const { error } = await admin
    .from("newsletter_issues")
    .update({
      status,
      published_at: status === "published" ? new Date().toISOString() : null,
      updated_by: user.email,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { error: error.message, success: null };
  revalidateFlyer(id);
  return { error: null, success: status === "published" ? "Published! It will appear on the website within a minute." : "Unpublished. It's a draft again." };
}

export async function deleteIssue(id: string): Promise<ActionState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("newsletter_issues").delete().eq("id", id);
  if (error) return { error: error.message, success: null };
  revalidateFlyer();
  redirect("/admin/website/flyer");
}

/** Uploads one story photo; returns its public URL. Random file names keep
 *  draft photos unguessable. */
export async function uploadNewsletterImage(formData: FormData): Promise<{ url?: string; error?: string }> {
  await requireAdmin();
  const file = formData.get("image");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a photo first." };
  const ext = IMAGE_EXT[file.type];
  if (!ext) return { error: "Photo must be a JPG, PNG, or WebP." };
  if (file.size > MAX_NEWSLETTER_IMAGE_BYTES) return { error: "Photo must be 2MB or smaller." };

  const admin = createAdminClient();
  const path = `${randomUUID()}.${ext}`;
  const { error } = await admin.storage
    .from(NEWSLETTER_BUCKET)
    .upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type });
  if (error) return { error: error.message };
  return { url: admin.storage.from(NEWSLETTER_BUCKET).getPublicUrl(path).data.publicUrl };
}
