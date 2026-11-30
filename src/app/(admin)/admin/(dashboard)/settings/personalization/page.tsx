import { PageBody, PageHeader } from "@/components/admin/PageHeader";
import { PersonalizationSettingsForm } from "@/components/admin/settings/PersonalizationSettingsForm";
import { guardPage } from "@/lib/admin/page-guard";
import { getSetting } from "@/lib/admin/settings";

export const metadata = { title: "Personalization and tools" };

export default async function PersonalizationSettingsPage() {
  await guardPage("settings:write");
  const personalization = await getSetting("personalization");

  return (
    <>
      <PageHeader
        title="Personalization and tools"
        description="Control recently viewed products, recent searches, the smart feed, compare, the solar calculator, guides and product questions. Every feature is off for first-time visitors until it has data."
        breadcrumbs={[{ label: "Settings" }, { label: "Personalization and tools" }]}
      />
      <PageBody>
        <PersonalizationSettingsForm initial={personalization} />
      </PageBody>
    </>
  );
}
