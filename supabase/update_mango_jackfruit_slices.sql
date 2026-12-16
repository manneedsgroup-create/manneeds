-- Update Mango Chips -> Dried Mango Slices and Jackfruit Chips -> Dried Jackfruit Slices
UPDATE public.products
SET
  name = 'Dried Mango Slices',
  flavour = 'Sweet Alphonso Slices',
  description = 'Made with pure ripe mango, gently dried with cane sugar and a little lemon juice to naturally keep fungus and moulds away—100% oil-free.',
  ingredients = 'Pure Alphonso Mango, Cane Sugar, Little Lemon Juice (natural fungus & mould protection), Oil-Free',
  purity_processing = 'Gently dried with cane sugar & a little lemon juice to naturally prevent fungus and mould; 100% oil-free'
WHERE id = 8;

UPDATE public.products
SET
  name = 'Dried Jackfruit Slices',
  flavour = 'Golden Kathal Slices',
  description = 'Made with pure ripe jackfruit, gently dried with cane sugar and a little lemon juice to naturally keep fungus and moulds away—100% oil-free.',
  ingredients = 'Pure Ripe Jackfruit, Cane Sugar, Little Lemon Juice (natural fungus & mould protection), Oil-Free',
  purity_processing = 'Gently dried with cane sugar & a little lemon juice to naturally prevent fungus and mould; 100% oil-free'
WHERE id = 9;
