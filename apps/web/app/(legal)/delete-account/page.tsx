import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL } from "@/lib/legal";

export const metadata: Metadata = { title: "Delete your account" };

/** Google Play asks every app with accounts to link a page like this. */
export default function DeleteAccountPage() {
  return (
    <>
      <h1>Delete your Mirror account</h1>
      <p className="lead">You can delete your account yourself at any time. It takes under a minute.</p>

      <h2>In the app</h2>
      <ul>
        <li>Sign in and open <b>Settings</b> (the gear icon).</li>
        <li>Scroll to <b>Delete account</b> and tap it.</li>
        <li>Type your username to confirm, then tap <b>Delete my account</b>.</li>
      </ul>
      <p><Link href="/settings">Go to Settings →</Link></p>

      <h2>What gets deleted</h2>
      <p>Your profile, posts, photos, comments, likes, saved posts, follows, community memberships and notifications are removed straight away. Copies in backups and uploaded photo files are cleared within 30 days. If other people quoted your posts, their quotes stay but show &ldquo;The original post is no longer available.&rdquo;</p>
      <p>Records of serious safety problems, like bans for scams, threats or child abuse, may be kept where we need them to protect people or meet legal duties.</p>

      <h2>Can&apos;t sign in?</h2>
      <p>
        {CONTACT_EMAIL ? <>Email <a href={`mailto:${CONTACT_EMAIL}?subject=Delete%20my%20Mirror%20account`}>{CONTACT_EMAIL}</a></> : "Email us"} from the address on your account with the subject &ldquo;Delete my Mirror account&rdquo; and your username. We&apos;ll confirm it&apos;s you and delete the account within 30 days. Parents and guardians can do the same for a teen&apos;s account.
      </p>
    </>
  );
}
