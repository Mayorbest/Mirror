// Photos for the landing page.
//
// How to add one:
//   1. Put the photo in apps/web/public/landing/ (JPG or WebP, under ~300 KB).
//   2. Write its file name below, e.g. src: "/landing/hero-main.jpg", and describe it in alt.
// Any slot left as null shows the brand-coloured placeholder instead.
//
// Only use photos you own or have written permission to use (your own shoots,
// creators who agreed, or properly licensed stock).

export type LandingImage = { src: string; alt: string } | null;

export const landingImages: {
  heroMain: LandingImage; // front card in the hero, landscape 4:3, e.g. 1200 x 900
  heroBack: LandingImage; // card behind it, portrait 4:5, e.g. 960 x 1200
  culture: LandingImage[]; // six squares in "More than clothes", 1:1, e.g. 800 x 800
} = {
  heroMain: null,
  heroBack: null,
  culture: [null, null, null, null, null, null],
};
