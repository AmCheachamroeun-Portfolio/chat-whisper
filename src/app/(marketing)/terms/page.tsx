import type { Metadata } from 'next';
import Link from 'next/link';
import { Detail, LegalPage, Section } from '@/features/marketing/legal-page';
import { APP_NAME } from '@/lib/constants';
import { operatorConfirmed } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Terms of use',
  alternates: { canonical: '/terms' },
  robots: { index: operatorConfirmed, follow: true },
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use" intro={`The basic rules for using ${APP_NAME}.`}>
      <Section title="The service">
        <p>{APP_NAME} is a messaging app run by <Detail name="name" label="operator name" /> as a portfolio project. Using it means accepting these terms. If you do not accept them, do not use it.</p>
      </Section>

      <Section title="Your account">
        <ul>
          <li>You must be at least <Detail name="minimumAge" label="minimum age" />.</li>
          <li>Keep your sign-in details to yourself. You are responsible for what is done with your account.</li>
          <li>Do not pretend to be someone else, or take a username in order to mislead.</li>
        </ul>
      </Section>

      <Section title="Acceptable use">
        <p>Do not use the service to:</p>
        <ul>
          <li>break the law, or share content you have no right to share;</li>
          <li>harass, threaten or exploit anyone, or send spam;</li>
          <li>share sexual content involving minors, or content that promotes violence or hatred;</li>
          <li>spread malware, probe or overload the service, or get around its limits and permissions;</li>
          <li>collect other people’s information without their permission.</li>
        </ul>
        <p>Files are not scanned for malware. Take care with files from people you do not trust.</p>
      </Section>

      <Section title="Your content">
        <p>What you send remains yours. You allow the service to store, copy and deliver it as needed to run the features you use. Group owners and admins can remove messages and members within their groups.</p>
      </Section>

      <Section title="Reports and enforcement">
        <p>You can report a message or a profile in the app. The operator may review reports and may remove content, restrict access or delete accounts that break these terms. No particular response time is promised.</p>
      </Section>

      <Section title="Availability">
        <p>The service is provided as it is, without a promise that it will be available, free of faults, or that messages and notifications will always arrive. It may change, be limited or shut down, and data may be lost. Keep your own copy of anything important, and do not rely on it for emergencies.</p>
      </Section>

      <Section title="Ending your use">
        <p>You can delete your account at any time in Settings. What happens to your data is described in the <Link href="/privacy">privacy policy</Link>.</p>
      </Section>

      <Section title="Law and contact">
        <p>These terms are governed by <Detail name="governingLaw" label="governing law" />. Nothing here removes rights that the law does not allow to be removed. Contact: <Detail name="contact" label="contact address" />.</p>
      </Section>
    </LegalPage>
  );
}
