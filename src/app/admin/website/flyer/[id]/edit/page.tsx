import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { NewsletterIssue } from "@/lib/newsletter";
import { IssueEditor } from "./issue-editor";

// Where published issues appear. Until launch the website lives on its Vercel
// address; set WEBSITE_URL=https://www.baltiksbagel.com once it's live.
const WEBSITE_URL = process.env.WEBSITE_URL ?? "https://baltiksbagel-site.vercel.app";

export default async function EditIssuePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const admin = createAdminClient();
  const { data } = await admin
    .from("newsletter_issues")
    .select("id, slug, number, issue_date, title, dek, blocks, status, published_at, updated_at, updated_by")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const issue = data as NewsletterIssue;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/website/flyer" className="text-sm font-medium text-brand-700 hover:underline">
          ← Back to the Flyer
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-stone-900">
          No. {issue.number}: {issue.title}
        </h1>
      </div>
      <IssueEditor issue={issue} websiteUrl={WEBSITE_URL} />
    </div>
  );
}
