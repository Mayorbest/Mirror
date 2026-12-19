-- Starter communities so the app isn't empty on day one. Safe to edit or delete later.
INSERT INTO communities (slug, name, description, min_age) VALUES
  ('native-fashion',      'Native Fashion',      'Aso-oke, adire, kente, ankara and every native look in between.', 13),
  ('high-school-fashion', 'High School Fashion', 'Uniform hacks, prom looks and school-day style.', 13),
  ('streetwear',          'Streetwear',          'Sneakers, drops, fits and the culture around them.', 13),
  ('culture-heritage',    'Culture & Heritage',  'Festivals, landmarks, crafts, food, music and history.', 13),
  ('tailoring-club',      'Tailoring Club',      'Tailors, fabrics, patterns and fittings.', 13),
  ('beauty-hair',         'Beauty & Hair',       'Makeup, skincare, braids, wigs and barbering.', 13),
  ('swim-lingerie',       'Swim & Lingerie',     'Swimwear and lingerie. Adults only.', 18)
ON CONFLICT (slug) DO NOTHING;
