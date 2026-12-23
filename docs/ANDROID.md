# Mirror on the Google Play Store

The Play Store app is a thin Android "wrapper" (a Trusted Web Activity) around the
live website. Everything you change on the website shows up in the app instantly,
with no app update. You only rebuild the Android package to change the app's name,
icon or web address.

## 0. Before you start

- [ ] The site is live and you can sign in on the main address.
- [ ] In Vercel → Settings → Environment Variables, `NEXT_PUBLIC_CONTACT_EMAIL` is set (Mirror's Gmail for now). Redeploy after adding it.
- [ ] `/privacy`, `/terms` and `/delete-account` open on the live site. Google asks for these links.
- [ ] Ideally your own domain is set up first. You can start on the `.vercel.app` address, but moving domains later means rebuilding the package.

## 1. Google Play developer account (start today: verification takes days)

1. Go to play.google.com/console and sign up with Mirror's Google account.
2. Choose a **personal** account (no company registration needed). Pay the one-time $25.
3. Complete identity verification (ID and address). Google may take a few days.

New personal accounts must run a **closed test with at least 12 testers for 14 days in a row** before going public. Invite 20 or more, so a few dropping out doesn't reset the clock.

## 2. Make the Android package (PWABuilder, free, in the browser)

1. Open **pwabuilder.com**, paste your live address (e.g. `https://mirror-abc.vercel.app`) and click **Start**.
2. It checks the manifest, service worker and icons. These are all in place.
3. Click **Package for stores → Android → Generate package**, then open **Options**:

| Setting | Value |
|---|---|
| Package ID | Choose carefully: it can never change. Example: `com.mirrorapp.android` |
| App name | `Mirror` |
| Launcher name | `Mirror` |
| Start URL | `/home?source=app` |
| Theme colour / Background colour | `#0d2745` |
| Display mode | Standalone |
| Signing key | **Create new** |

4. Download the zip. It contains the **.aab** file (what you upload to Play), a **signing key** file and a text file with its passwords.

**Back up the signing key and its passwords in two safe places** (for example a password manager and an encrypted USB drive). Don't commit them to GitHub.

## 3. Create the app in Play Console

1. **Create app**: name *Mirror*, default language English, type **App**, **Free**.
2. **Store listing**:
   - Short description (80 characters max): `Fashion, culture & lifestyle communities. Share looks, find makers.`
   - Full description: what Mirror is, the communities, safety (no DMs, 13+ with guardian approval).
   - App icon: `docs/play-store/icon-512.png`
   - Feature graphic: `docs/play-store/feature-graphic.png`
   - At least 2 phone screenshots. Take them on your phone from the live app once testers have posted.
3. **App content** (left menu → Policy → App content):
   - **Privacy policy:** `https://YOUR-SITE/privacy`
   - **App access:** "All or some functionality is restricted". Create a reviewer account on Mirror (adult, email and password) and give Google the login.
   - **Ads:** Yes, the app contains ads.
   - **Content rating:** fill the questionnaire honestly. Users can interact and share content; no violence, no gambling.
   - **Target audience:** 13–15, 16–17 and 18+. Answer that the app is **not** designed primarily for children.
   - **Data safety:** see the answers below.
   - **Account deletion:** URL `https://YOUR-SITE/delete-account`, and yes, users can delete in-app (Settings → Delete account).

### Data safety answers

- **Does your app collect or share user data?** Yes, it collects it. It is **not shared** with third parties (hosting and database providers don't count as sharing).
- **Is data encrypted in transit?** Yes.
- **Can users request deletion?** Yes.
- **Data collected:**
  - Personal info: **Email address**, **Name** (display name/username), **User IDs**. Purpose: Account management, App functionality.
  - Photos: **Photos** (uploaded posts, profile photo, banner). Purpose: App functionality.
  - App activity: **App interactions**, **Other user-generated content** (posts, comments, likes, follows, store details, product listings and questions, saved items). Purpose: App functionality.
  - Personal info: **Other info** → date of birth (age checks). Purpose: App functionality, Fraud prevention, security and compliance.
- Not collected: location, contacts, phone number, financial info (until stores open), health, messages.

Update these answers when payments go live (financial info and purchase history will then be collected).

## 4. Closed test (the 14-day clock)

1. Play Console → **Testing → Closed testing → Create track**.
2. **Testers:** create an email list with your testers' **Google account** emails (the ones on their phones).
3. **Create release:** upload the **.aab** from PWABuilder. Release name `1.0 (1)`. Save, then **Review and roll out**.
4. Copy the **opt-in link** and send it to testers. Each tester must open it, tap **Become a tester**, then install Mirror from the Play Store.
5. Keep at least 12 testers opted in for 14 days in a row. Remind them not to leave the test.
6. After 14 days: **Apply for production access**, answer Google's questions about the test, and wait for approval.

## 5. Remove the browser bar (link the app to the website)

Until this step, the app may show a small address bar at the top.

1. Play Console → **Test and release → App integrity → App signing**.
2. Copy the **SHA-256 certificate fingerprint** of the **App signing key certificate**. Also copy the **Upload key certificate** SHA-256.
3. In Vercel → Settings → Environment Variables, add:

| Key | Value |
|---|---|
| `ANDROID_PACKAGE_NAME` | your Package ID, e.g. `com.mirrorapp.android` |
| `ANDROID_CERT_SHA256` | both fingerprints, separated by a comma |

4. Redeploy, then open `https://YOUR-SITE/.well-known/assetlinks.json`. It should show your package and fingerprints.
5. Close and reopen the app on your phone: the address bar is gone.

## Updating the app

- **Website changes** (features, fixes, text): nothing to do. The app shows them straight away.
- **New icon, name or domain:** generate a new package in PWABuilder with the **same Package ID and the same signing key** ("Use mine"), raise the version code by 1, and upload it as a new release.
