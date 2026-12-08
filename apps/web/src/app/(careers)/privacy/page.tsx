import type { Metadata } from "next";

import { Container, PageHeader } from "@/components/careers/primitives";
import { getCompany } from "@/lib/careers/data";
import { PageTransition } from "@/components/transitions";

export const metadata: Metadata = { title: "Candidate privacy notice" };

// Placeholder. Replace with your organisation's real candidate privacy notice
// (or point site_config.privacy_notice_url at an existing page).
export default async function PrivacyPage() {
  const company = await getCompany();
  return (
    <PageTransition>
      <>
        <PageHeader eyebrow="Privacy" title="Candidate privacy notice" />
        <Container className="max-w-3xl space-y-4 py-12 leading-relaxed text-muted">
          <p>
            When you apply for a role at {company.legal_name ?? company.name}, we collect the information you
            provide in your application (such as your contact details, resume and answers to our questions)
            to assess your suitability for the role and to communicate with you about your application.
          </p>
          <p>
            Your information is only accessible to the people involved in hiring for the role, and is stored
            securely. You can ask us to access, correct or delete your data at any time.
          </p>
          <p className="rounded-xl border border-dashed border-line p-4 text-sm">
            This is a placeholder notice. Replace it with your organisation&apos;s reviewed candidate privacy
            notice before going live.
          </p>
        </Container>
      </>
    </PageTransition>
  );
}
