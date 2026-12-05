import type { Metadata } from 'next';
import Link from 'next/link';
import { Detail, LegalPage, Section } from '@/features/marketing/legal-page';
import { APP_NAME } from '@/lib/constants';
import { appCheckSiteKey } from '@/lib/env/client';
import { operatorConfirmed } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Privacy policy',
  alternates: { canonical: '/privacy' },
  robots: { index: operatorConfirmed, follow: true },
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" intro={`What ${APP_NAME} stores, where it goes, and what you can control.`}>
      <Section title="Who runs this service">
        <p>This deployment of {APP_NAME} is run by <Detail name="name" label="operator name" />. Contact: <Detail name="contact" label="contact address" />.</p>
      </Section>

      <Section title="No end-to-end encryption">
        <p><strong>{APP_NAME} is not end-to-end encrypted.</strong> Connections are encrypted in transit, but messages and files are stored with cloud providers in a form that those providers and the operator can technically access. Do not send anything that requires end-to-end secrecy.</p>
      </Section>

      <Section title="What is stored">
        <ul>
          <li><strong>Account:</strong> your email address and sign-in method (email and password, or Google). Passwords are handled by Firebase Authentication and are not kept in the app’s own database. Other users are not shown your email address.</li>
          <li><strong>Profile:</strong> username, display name, photo and “About” text.</li>
          <li><strong>Conversations:</strong> messages, reactions, attachments, group details and membership, pinned messages, and how far each member has read.</li>
          <li><strong>Relationships and settings:</strong> contacts, contact requests and their notes, people you block, invite links (only a fingerprint of each secret), in-app notifications and your preferences.</li>
          <li><strong>Presence:</strong> whether you are online, when you were last seen and short-lived typing signals.</li>
          <li><strong>Push notifications:</strong> an identifier for each browser where you switch them on.</li>
          <li><strong>Reports:</strong> what you submit when you report someone.</li>
          <li><strong>Abuse protection:</strong> counters of how often your account performs certain actions.</li>
        </ul>
        <p>{APP_NAME} includes no advertising or analytics tools of its own.</p>
      </Section>

      <Section title="Services that process data">
        <ul>
          <li><strong>Google Firebase</strong> handles sign-in, the databases and the delivery of push notifications.</li>
          <li><strong>Cloudinary</strong> stores uploaded photos, videos, documents and voice messages.</li>
          <li><strong>The web host</strong> serves the app and runs its server code.</li>
          {appCheckSiteKey && <li><strong>Google reCAPTCHA Enterprise</strong>, through Firebase App Check, checks that requests come from this app.</li>}
          <li><strong>Your browser maker’s push service</strong> (for example Apple, Google or Mozilla) carries push notifications.</li>
          <li><strong>Google</strong>, if you choose to sign in with Google.</li>
        </ul>
        <p>These providers also process technical information such as IP addresses, under their own policies. Data is stored in <Detail name="dataRegion" label="storage regions" />.</p>
      </Section>

      <Section title="Who can see what">
        <ul>
          <li>Messages and attachments are for the members of the conversation. A conversation attachment opens through a link that lasts about 10 minutes; anyone given that link during that time could open the file.</li>
          <li><strong>Profile photos and group photos are public:</strong> anyone with the address of the image can view it.</li>
          <li>Signed-in users can see your username, display name and photo, and your “About” text unless you limit it to your contacts. Turning off “Appear in search” removes you from search, but a person with your profile link or QR code, or who shares a conversation with you, can still open your profile.</li>
          <li>People you share a conversation with can keep, forward, screenshot or export what you send them.</li>
          <li>A push notification can include the sender’s name and the message text. Turn off “Show message text”, or switch on “Private notifications” for a conversation, to leave the text out.</li>
        </ul>
      </Section>

      <Section title="Stored in your browser">
        <p>To work offline and remember your choices, the app keeps data on your device: recently viewed conversations, drafts and unsent messages (up to 30 days), files you picked but have not sent (up to 7 days), wallpaper pictures, your sign-in session, and small settings such as the theme. Signing out removes your cached messages, drafts, unsent messages, waiting files and wallpaper pictures. Your browser may separately cache photos and files you opened. Anyone who can use your unlocked, signed-in device can read what is there.</p>
      </Section>

      <Section title="Your controls">
        <ul>
          <li>In Settings you can control online status, last seen, read receipts, typing indicators, search visibility, who can see your “About” text, who can start a chat with you and whether you accept contact requests.</li>
          <li>Blocking someone stops direct messages and new invitations between you. It does not separate you inside groups you both already belong to.</li>
          <li>“Sign out everywhere” ends other sessions; a device may keep access for up to an hour.</li>
          <li>You can clear data kept on a device under Media &amp; storage, and export a conversation from its details.</li>
        </ul>
      </Section>

      <Section title="Reporting">
        <p>A report stores who filed it, who it is about, the reason, anything you add, and a copy of either the reported message (its text, file name and time, not the file itself) or the reported public profile. The surrounding conversation is not copied. Ordinary users cannot read reports; the operator can.</p>
      </Section>

      <Section title="Deletion and how long data is kept">
        <ul>
          <li>Messages, profiles and files are kept until they are deleted. There is no automatic expiry for conversations.</li>
          <li>“Delete for me” only hides a message from you. Deleting for everyone removes its text, reactions and attachment from the conversation. A file also sent elsewhere as a forwarded copy stays for that copy, and it cannot remove what others already saved or were notified of.</li>
          <li><strong>Deleting your account</strong> removes your profile, username, private settings, contacts, notification list, pending requests, push registrations, profile photo, presence data, the reports you filed and your sign-in. Conversations with nobody left in them are deleted with their files.</li>
          <li><strong>Messages and files you sent remain</strong> in conversations that other people are still in. Some records held by others, such as group history lines, may still mention you.</li>
          <li>Reports about you remain until the operator reviews and removes them. Abuse-protection records and unused uploads may remain until the operator cleans them up.</li>
        </ul>
        <p>No particular retention period, backup or recovery is promised. To ask about your data, contact <Detail name="contact" label="contact address" />.</p>
      </Section>

      <Section title="Age and changes">
        <p>The service is for people aged <Detail name="minimumAge" label="minimum age" /> or over. This page may change as the app changes. See also the <Link href="/terms">terms of use</Link>.</p>
      </Section>
    </LegalPage>
  );
}
