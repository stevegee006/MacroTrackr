-- Body (Trends) reads measurement records, but Profile weight was only
-- stored on the profile, so users who never logged a measurement saw an
-- empty Body tab. Seed one weight record from the profile for each of them.
INSERT INTO "body_measurements" ("id", "user_id", "measured_at", "weight_kg", "created_at")
SELECT gen_random_uuid(), p."user_id", p."updated_at"::date, p."weight_kg", now()
FROM "user_profiles" p
WHERE p."weight_kg" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "body_measurements" m
    WHERE m."user_id" = p."user_id" AND m."weight_kg" IS NOT NULL
  );
