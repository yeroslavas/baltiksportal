import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { NewIssueForm } from "./new-issue-form";

type Row = {
  id: string;
  number: number;
  title: string;
  issue_date: string;
  status: "draft" | "published";
  updated_at: string;
  updated_by: string | null;
};

const fmtDate = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export default async function AdminFlyerPage() {
  // The admin layout already guards /admin; checked here too for safety.
  await requireAdmin();
  const admin = createAdminClient();
  const { data } = await admin
    .from("newsletter_issues")
    .select("id, number, title, issue_date, status, updated_at, updated_by")
    .order("number", { ascending: false });
  const issues = (data ?? []) as Row[];
  const nextNumber = (issues[0]?.number ?? 0) + 1;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-stone-900">The Baltik&apos;s Flyer</h1>
        <p className="mt-1 text-sm text-stone-500">
          Newsletter issues for baltiksbagel.com/flyer. Drafts are private; published issues appear on the website
          within a minute.
        </p>
      </div>

      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 font-semibold text-stone-900">New issue</h2>
        <NewIssueForm nextNumber={nextNumber} today={today} />
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white shadow-sm">
        <h2 className="border-b border-stone-200 px-6 py-4 font-semibold text-stone-900">All issues ({issues.length})</h2>
        {issues.length === 0 ? (
          <p className="px-6 py-8 text-sm text-stone-500">No issues yet. Start one above.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="border-b border-stone-200 text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-6 py-3 font-medium">No.</th>
                  <th className="px-6 py-3 font-medium">Title</th>
                  <th className="px-6 py-3 font-medium">Date</th>
                  <th className="px-6 py-3 font-medium">Status</th>
                  <th className="px-6 py-3 font-medium">Last edited</th>
                </tr>
              </thead>
              <tbody>
                {issues.map((i) => (
                  <tr key={i.id} className="border-b border-stone-100 last:border-0">
                    <td className="px-6 py-3 text-stone-500">{i.number}</td>
                    <td className="px-6 py-3">
                      <Link href={`/admin/website/flyer/${i.id}/edit`} className="font-medium text-brand-700 hover:underline">
                        {i.title}
                      </Link>
                    </td>
                    <td className="px-6 py-3 text-stone-600">{fmtDate(i.issue_date)}</td>
                    <td className="px-6 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                          i.status === "published" ? "bg-green-100 text-green-800" : "bg-stone-100 text-stone-700"
                        }`}
                      >
                        {i.status === "published" ? "Published" : "Draft"}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-stone-500">
                      {fmtDate(i.updated_at)}
                      {i.updated_by ? ` · ${i.updated_by}` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
