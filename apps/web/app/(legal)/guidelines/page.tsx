import type { Metadata } from "next";

export const metadata: Metadata = { title: "Community Guidelines" };

export default function GuidelinesPage() {
  return (
    <>
      <h1>Community Guidelines</h1>
      <p className="lead">Mirror is for celebrating what we wear and the culture around it. These rules keep it a place people want to be, from 13-year-olds sharing school fits to designers running their brands.</p>

      <h2>1. Be good to each other</h2>
      <ul>
        <li>Disagree with the look, not the person. Critique is welcome; cruelty isn&apos;t.</li>
        <li>No harassment, bullying, body-shaming, or attacks on anyone&apos;s tribe, religion, race, gender, sexuality or disability.</li>
        <li>No threats, and no encouraging violence or self-harm.</li>
      </ul>

      <h2>2. Keep it safe for young members</h2>
      <ul>
        <li><b>Nothing sexual involving anyone under 18, ever.</b> This means an immediate ban, and we report it to the relevant authorities where the law requires.</li>
        <li>Don&apos;t ask anyone, especially teens, to move to private chats on other apps, or to share personal details or photos.</li>
        <li>Mirror has no DMs on purpose. Ask your questions in the comments.</li>
      </ul>

      <h2>3. No nudity or sexual content</h2>
      <ul>
        <li>Fashion is welcome, including swimwear and lingerie in the 18+ Swim &amp; Lingerie community, but posts must not be sexually explicit or show nudity.</li>
        <li>Adults-only communities are hidden from teen accounts. Keep 18+ fashion there.</li>
        <li>Turn on <b>Contains revealing content</b> when you post swimwear, lingerie, sheer outfits or similar, wherever you post it. Adults see these posts normally (no blur). They&apos;re hidden from members under 16, and from 16 and 17 year olds unless they choose to see them.</li>
        <li>If you forget, a moderator can add the tag for you. Leaving it off again and again can earn a strike.</li>
      </ul>

      <h2>4. Be honest</h2>
      <ul>
        <li>No scams, fake giveaways, fake listings, or asking for payment outside Mirror&apos;s checkout. Product questions are public, so keep phone numbers and bank details out of them.</li>
        <li>No counterfeit or copied designs for sale.</li>
        <li>Don&apos;t pretend to be someone else or another brand.</li>
        <li>Don&apos;t lie about your age.</li>
        <li>Reviews must be honest and about the product. Say truthfully how you got it. No fake reviews, no reviewing your own store from another account, and no paying or being paid for reviews. Sellers can reply, but can&apos;t ask buyers to change a review for money or favours.</li>
      </ul>

      <h2>5. Credit the makers</h2>
      <ul>
        <li>Tag or name the designer, tailor, stylist, model or photographer when you can.</li>
        <li>Don&apos;t post other people&apos;s work as your own.</li>
      </ul>

      <h2>6. No spam</h2>
      <ul>
        <li>No repeated posts, mass tagging or mentions, or comment-flooding.</li>
        <li>Paid promotion belongs in Mirror&apos;s ads, not disguised as posts.</li>
      </ul>

      <h2>7. Respect each community&apos;s rules</h2>
      <p>Communities can add their own rules on top of these, like &ldquo;native wear only&rdquo; or &ldquo;no selling&rdquo;. Their owners and moderators can remove posts, turn off comments, and mute, remove or ban members.</p>

      <h2>What happens if rules are broken</h2>
      <ul>
        <li>Content that breaks the rules is removed.</li>
        <li>Serious breaks earn a strike. <b>Five strikes within 12 months and the account is banned.</b></li>
        <li>An immediate ban for: anything sexual involving a minor, confirmed scams or fraud, and threats of violence.</li>
      </ul>

      <h2>See something? Say something</h2>
      <p>Use <b>Report</b> on any post, comment or profile. Reports are private; the person won&apos;t know who reported them. You can also <b>Block</b> anyone, so you stop seeing each other. Our team checks reports every day, and the most serious ones (child safety, threats and scams) first.</p>
    </>
  );
}
