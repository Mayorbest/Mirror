import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  const email = CONTACT_EMAIL || "our contact email";
  return (
    <>
      <h1>Privacy Policy</h1>
      <p className="lead">What Mirror collects about you, why, who can see it, and how to control it. We&apos;ve written it to be read, not skimmed past.</p>

      <h2>Who we are</h2>
      <p>Mirror is a fashion, culture and lifestyle app built in Lagos, Nigeria. In this policy, &ldquo;Mirror&rdquo;, &ldquo;we&rdquo; and &ldquo;us&rdquo; mean the team that runs it. We look after your personal data in line with the Nigeria Data Protection Act 2023. You can reach us about anything in this policy at {email}.</p>

      <h2>What we collect</h2>
      <ul>
        <li><b>Your account:</b> email address, password (stored only in scrambled form, so we can&apos;t read it), date of birth, username and display name.</li>
        <li><b>If you sign in with Google:</b> your Google account ID and email address. We don&apos;t get your Google password.</li>
        <li><b>Your profile:</b> anything you choose to add, such as a photo, banner, bio, pronouns, location, website, badges and social handles.</li>
        <li><b>What you do on Mirror:</b> posts, photos, comments, tags, likes, quotes, saved posts, follows, blocks, communities you join or run, and reports you make.</li>
        <li><b>If you open a store:</b> your store name, logo, banner, location, delivery and returns details, product listings and photos, and questions and answers on your products. Items you save, and whether you asked to be told when they can be bought, are private to you.</li>
        <li><b>For teen accounts (13 to 17):</b> a parent or guardian&apos;s email address and a record of whether they approved the account.</li>
        <li><b>Safety records:</b> reports about content or accounts, strikes and bans.</li>
        <li><b>Technical details:</b> your IP address and browser or device type when you use Mirror, kept to secure accounts and stop abuse, and the sign-in cookies described below.</li>
      </ul>
      <p>We don&apos;t collect your contacts, your precise location or your phone number. When stores open, payments will be handled by our payment provider (Flutterwave). We won&apos;t see or store your full card number.</p>

      <h2>Why we use it</h2>
      <ul>
        <li><b>To run Mirror for you:</b> your account, your feed, your communities and your notifications. (Legal basis: our agreement with you.)</li>
        <li><b>To keep people safe:</b> age rules, guardian approval for teens, hiding adults-only communities from teens, reviewing reports and removing harmful content. (Legal basis: our legitimate interest in a safe service, consent for teens, and legal duties.)</li>
        <li><b>To protect accounts:</b> stopping fake sign-ups, password guessing and spam. (Legal basis: legitimate interest.)</li>
        <li><b>To contact you</b> about your account, like guardian approvals and important changes. We won&apos;t send marketing emails unless you&apos;ve said yes.</li>
      </ul>

      <h2>Who can see what</h2>
      <ul>
        <li><b>Public:</b> your profile, your store and product listings, product questions, and posts and comments you make on your profile or in public communities. Anyone, including people who aren&apos;t signed in, can see these.</li>
        <li><b>Private communities:</b> posts there are visible only to approved members.</li>
        <li><b>Only you:</b> your saved posts, your email, your date of birth and your notifications.</li>
        <li><b>Community admins</b> can see who has joined or asked to join their community.</li>
        <li><b>Mirror&apos;s safety team</b> can see what&apos;s needed to handle reports and keep Mirror safe.</li>
      </ul>
      <p>There are no private messages on Mirror, so there are no private chats for anyone to read.</p>

      <h2>Who we share it with</h2>
      <p>We don&apos;t sell your personal data. We share it only with companies that help us run Mirror, and only what they need:</p>
      <ul>
        <li><b>Vercel</b> hosts the app and stores uploaded photos.</li>
        <li><b>Neon</b> runs our database.</li>
        <li><b>Google</b>, if you choose to sign in with Google.</li>
        <li><b>Our email provider</b> sends account emails.</li>
        <li><b>Flutterwave</b>, when stores open, processes payments.</li>
      </ul>
      <p><b>Advertisers don&apos;t get your personal data.</b> Ads are chosen by category and age group only, and advertisers see only total views and clicks. We&apos;ll share information with authorities only when the law requires it, or to protect someone from serious harm.</p>

      <h2>Where your data is kept</h2>
      <p>Our providers store data on servers outside Nigeria, mainly in Germany and South Africa, and sometimes in the United States. We use providers that protect data to recognised international standards, as the Nigeria Data Protection Act requires for transfers abroad.</p>

      <h2>How long we keep it</h2>
      <ul>
        <li>Your account and content stay for as long as your account exists, unless you delete them.</li>
        <li>When you <Link href="/delete-account">delete your account</Link>, we remove it and everything tied to it from our database straight away. Copies in backups and uploaded photo files are cleared within 30 days.</li>
        <li>Records of serious safety problems, like bans for scams, threats or child abuse, may be kept longer where needed to keep people safe or meet legal duties.</li>
      </ul>

      <h2>Your rights</h2>
      <p>Under the Nigeria Data Protection Act you can:</p>
      <ul>
        <li>see the personal data we hold about you, and get a copy;</li>
        <li>correct it (most of it you can edit yourself in <b>Edit Profile</b>);</li>
        <li>delete your account at any time from <b>Settings → Delete account</b>;</li>
        <li>object to, or ask us to limit, how we use your data;</li>
        <li>withdraw consent where we rely on it. A guardian can withdraw consent for a teen&apos;s account.</li>
      </ul>
      <p>To ask for any of these, email {email}. We&apos;ll reply within 30 days. If you&apos;re not happy with how we handle your data, you can complain to the Nigeria Data Protection Commission (NDPC).</p>

      <h2>Children and teens</h2>
      <p>Mirror is not for children under 13. If someone tells us they&apos;re under 13, we refuse the sign-up and keep nothing. People aged 13 to 17 need a parent or guardian to approve their account by email, they never see adults-only communities, and nobody can send them private messages, because Mirror has none. A parent or guardian can ask us to delete a teen&apos;s account at {email}.</p>

      <h2>Cookies</h2>
      <p>We use only the cookies Mirror needs to work: two that keep you signed in. We don&apos;t use advertising or tracking cookies. Your light or dark theme choice is saved on your own device, not with us.</p>

      <h2>Security</h2>
      <p>Connections to Mirror are encrypted, passwords are stored scrambled, and sign-in sessions expire and can be ended. No system is perfectly secure. If something goes wrong that affects your data, we&apos;ll tell you and the authorities as the law requires.</p>

      <h2>Changes</h2>
      <p>If we make important changes to this policy, we&apos;ll tell you in the app before they take effect.</p>
    </>
  );
}
