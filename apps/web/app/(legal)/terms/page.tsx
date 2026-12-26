import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL } from "@/lib/legal";

export const metadata: Metadata = { title: "Terms" };

export default function TermsPage() {
  const email = CONTACT_EMAIL || "our contact email";
  return (
    <>
      <h1>Terms of Use</h1>
      <p className="lead">The agreement between you and Mirror when you use the app. By creating an account, you agree to these terms, our <Link href="/guidelines">Community Guidelines</Link> and our <Link href="/privacy">Privacy Policy</Link>.</p>

      <h2>Who can use Mirror</h2>
      <ul>
        <li>You must be at least 13 years old.</li>
        <li>If you&apos;re 13 to 17, a parent or guardian must approve your account, and they agree to these terms for you.</li>
        <li>You must give your real date of birth. Accounts found to have lied about age may be removed.</li>
        <li>One person, one account. Brands and businesses may run their own accounts.</li>
      </ul>

      <h2>Your account</h2>
      <p>Keep your password safe; you&apos;re responsible for what happens on your account. Tell us at {email} if you think someone else has got in. You can delete your account at any time from <b>Settings → Delete account</b>.</p>

      <h2>Your content</h2>
      <p><b>What you post stays yours.</b> To show it on Mirror, you give us permission to store, display and share it within Mirror: in feeds, communities, search, quotes by other members, and to promote Mirror itself. This permission is free, worldwide and non-exclusive. It ends when you delete the content or your account, though copies may take up to 30 days to clear from backups.</p>
      <p>Only post what you have the right to post. Credit designers, tailors, models and photographers. If someone has posted your work without permission, report it or email {email} and we&apos;ll act on it.</p>

      <h2>Rules and moderation</h2>
      <p>Everyone must follow the <Link href="/guidelines">Community Guidelines</Link>. We may remove content or limit accounts that break them:</p>
      <ul>
        <li>Each serious rule break can earn a <b>strike</b>. Five strikes within 12 months and the account is banned.</li>
        <li>Some things mean an <b>immediate ban</b>: anything sexual involving a minor, confirmed fraud or scams, and threats of violence.</li>
        <li>Community owners and moderators can remove posts, turn off comments, and mute, remove or ban members in their communities.</li>
      </ul>
      <p>If you think we got a decision wrong, email {email} and a person will look at it again.</p>

      <h2>Communities</h2>
      <p>Anyone can start a community and becomes its owner. Owners and the moderators they choose run it day to day, and must apply the Community Guidelines fairly. Mirror can step in, change owners or close a community if it breaks the rules or is left unmanaged.</p>

      <h2>Ads</h2>
      <p>Mirror shows labelled &ldquo;Sponsored&rdquo; posts from fashion, beauty, lifestyle and travel businesses. We don&apos;t allow ads for gambling, loans, crypto, alcohol or politics, and teens only see ads suitable for everyone. Advertisers don&apos;t receive your personal data.</p>

      <h2>Buying and selling</h2>
      <p>Adults can open a store and list products now. Pay only through Mirror&apos;s checkout; never pay a seller outside Mirror, because Mirror can&apos;t protect those payments. These terms apply to stores, along with separate seller terms we will publish before checkout opens:</p>
      <ul>
        <li><b>Fees:</b> sellers pay 8% of each sale; founding sellers pay 5% for their first 6 months. Buyers paying from outside Nigeria pay a 3% fee. Freelancers offering creative services pay 10%, and their clients pay 3%.</li>
        <li><b>Buyer protection:</b> your payment is held by Mirror until your order arrives. You get a 6-digit delivery code; give it to the rider (or the seller, at pick-up) only once the item is in your hands, because entering it confirms delivery. You then have 48 hours to confirm or report a problem. If you report nothing, the money goes to the seller. If an order is late, you can also report it. If something is wrong, payment stays frozen while our team reviews it, and you may get a refund.</li>
        <li><b>Sellers</b> must describe items honestly, use their own photos, keep stock up to date, ship what was ordered, and must not sell counterfeit or copied designs, or anything illegal. Fragrances must be genuine; samples poured from a real bottle must say so. Each person can have one store.</li>
        <li><b>Product questions are public.</b> Don&apos;t share phone numbers, bank details or payment links in them. Mirror can remove listings or suspend stores that break these rules.</li>
        <li>Members aged 15 to 17 can buy or sell only with a guardian&apos;s permission, with payouts going to the guardian&apos;s account.</li>
      </ul>

      <h2>Mirror&apos;s part</h2>
      <p>We work hard to keep Mirror running and safe, but we provide it &ldquo;as is&rdquo;. We can&apos;t promise it will always be available or free of mistakes, and we&apos;re not responsible for what members post. As far as Nigerian law allows, we aren&apos;t liable for indirect losses, such as lost profits, from using Mirror. Nothing here limits rights you have under consumer protection law.</p>

      <h2>Ending things</h2>
      <p>You can stop using Mirror and delete your account at any time. We may suspend or close accounts that break these terms or the law, or that put others at risk.</p>

      <h2>Changes and the law</h2>
      <p>If we change these terms in an important way, we&apos;ll tell you in the app first. If you keep using Mirror afterwards, you accept the new terms. These terms are governed by the laws of the Federal Republic of Nigeria, and the courts of Lagos State will handle any disputes we can&apos;t resolve together.</p>
    </>
  );
}
