// Photos for the landing page.
//
// For now these are free stock photos from Unsplash, picked by the design team.
// The Unsplash License allows free commercial use with no credit needed
// (https://unsplash.com/license). Replace them with Mirror's own shoots and
// creators who've agreed, as soon as you have them:
//
//   1. Put the photo in apps/web/public/landing/ (JPG or WebP, under ~300 KB).
//   2. Change its src below to "/landing/your-photo.jpg" and describe it in alt.
//
// If a photo fails to load, the page shows a brand-coloured block instead.

export type LandingImage = { src: string; alt: string };

const unsplash = (id: string, w: number) => `https://images.unsplash.com/photo-${id}?w=${w}&q=80&auto=format&fit=crop`;

export const landingImages = {
  // Six tiles in the hero grid (tall, small, tall / tall, small, small).
  hero: [
    { src: unsplash("1490481651871-ab68de25d43d", 600), alt: "" },
    { src: unsplash("1539109136881-3be0616acf4b", 400), alt: "" },
    { src: unsplash("1483985988355-763728e1935b", 600), alt: "" },
    { src: unsplash("1496747611176-843222e1e57c", 400), alt: "" },
    { src: unsplash("1502209524164-acea936639a2", 400), alt: "" },
    { src: unsplash("1558769132-cb1aea458c5e", 400), alt: "" },
  ] as LandingImage[],
  // The tall photo beside "About Mirror".
  about: { src: unsplash("1539109136881-3be0616acf4b", 900), alt: "" } as LandingImage,
  // Cards in the communities rail, in the same order as the communities list on the page.
  communities: [
    { src: unsplash("1490481651871-ab68de25d43d", 600), alt: "" },
    { src: unsplash("1502209524164-acea936639a2", 600), alt: "" },
    { src: unsplash("1483985988355-763728e1935b", 600), alt: "" },
    { src: unsplash("1496747611176-843222e1e57c", 600), alt: "" },
    { src: unsplash("1539109136881-3be0616acf4b", 600), alt: "" },
    { src: unsplash("1558769132-cb1aea458c5e", 600), alt: "" },
  ] as LandingImage[],
};
