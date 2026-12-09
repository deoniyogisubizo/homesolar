import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { PageBody, PageHeader } from "@/components/admin/PageHeader";
import { NotificationSettingsForm } from "@/components/admin/settings/NotificationSettingsForm";
import { guardPage } from "@/lib/admin/page-guard";
import { getSetting } from "@/lib/admin/settings";
import { smtpReadiness } from "@/lib/admin/mail";

export const metadata = { title: "Notification settings" };

export default async function NotificationSettingsPage() {
  await guardPage("notifications:write");
  const [notifications, smtp] = await Promise.all([getSetting("notifications"), smtpReadiness()]);
  const missingRecipients = Object.entries(notifications.recipients)
    .filter(([, recipients]) => recipients.length === 0)
    .map(([event]) => event);

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Choose who receives operational alerts and which events trigger them."
        breadcrumbs={[{ label: "Settings" }, { label: "Notifications" }]}
      />
      <PageBody>
        {!smtp.ready ? (
          <div className="mb-4 flex items-start gap-3 rounded-[8px] border border-warning/30 bg-warning-pale px-4 py-3 text-[13px] text-warning">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Email alerts are disabled until SMTP is configured.</p>
              <p className="mt-1">
                Missing: {smtp.missing.join(", ") || "SMTP credentials"}. Every alert is written to the email log
                with a failure reason instead of being reported as sent.{" "}
                <Link href="/admin/settings/email" className="font-semibold underline underline-offset-2">
                  Configure SMTP
                </Link>
                .
              </p>
            </div>
          </div>
        ) : null}
        {missingRecipients.length ? (
          <div className="mb-4 rounded-[8px] border border-admin-line bg-tile px-4 py-3 text-[12px] text-admin-muted">
            No recipients are saved for: {missingRecipients.join(", ")}. Alerts for those events stay disabled even
            when the toggle is on.
          </div>
        ) : null}
        <NotificationSettingsForm initial={notifications} />
      </PageBody>
    </>
  );
}
