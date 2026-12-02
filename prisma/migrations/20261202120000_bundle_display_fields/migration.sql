-- Bundle display fields for the Services page and booking cards, then the
-- December 2026 lineup. Orders keep their own estimates (items.estimateCents)
-- and name their Bundle by id, so the old rows are deactivated, never deleted.
ALTER TABLE "bundles" ADD COLUMN "tagline" TEXT;
ALTER TABLE "bundles" ADD COLUMN "valueLine" TEXT;
ALTER TABLE "bundles" ADD COLUMN "tag" TEXT;

UPDATE "bundles" SET "active" = false, "position" = CASE "id" WHEN 'revival' THEN 4 WHEN 'restoration' THEN 5 WHEN 'collector' THEN 6 END, "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" IN ('revival', 'restoration', 'collector');

UPDATE "bundles" SET
    "name" = 'Fall Boot Deal',
    "tag" = 'SEASONAL',
    "tagline" = '3 pairs of boots. Ends December 21.',
    "perks" = ARRAY['UGGs, Timberlands, any boot type', 'Deep clean, stain lift, scuff repair, suede revival', 'We pick the right treatment after inspecting', 'Suede fee waived · Typical turnaround 3–7 business days'],
    "position" = 0,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'fall-boots';

INSERT INTO "bundles" ("id", "name", "priceCents", "tagline", "tag", "perks", "valueLine", "pairServiceIds", "position", "updatedAt") VALUES
    ('fresh-three', 'The Fresh Three', 13500, 'Three pairs, fully refreshed.', NULL, ARRAY['Premium Clean on all 3 pairs', 'Suede fee waived', 'Typical turnaround about 72 hours'], 'Worth $150–180 · Save up to $45', ARRAY['premium'], 1, CURRENT_TIMESTAMP),
    ('revival-pack', 'The Revival Pack', 21000, 'Bring back the bright.', 'BEST VALUE', ARRAY['Everything in The Fresh Three', 'Sole whitening (oxidation) on all 3 pairs', 'Typical turnaround 5–7 business days'], 'Worth $270–300 · Save up to $90', ARRAY['premium'], 2, CURRENT_TIMESTAMP),
    ('collectors-triple', 'The Collector’s Triple', 26500, 'For the pairs that matter most.', NULL, ARRAY['Everything in The Fresh Three', 'Midsole oxidation restoration on 2 pairs', 'Paint/dye touch-up on 1 pair', 'Priority turnaround: restorations typically done in 5 business days'], 'Worth $330–360 · Save up to $95', ARRAY['premium'], 3, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
