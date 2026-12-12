INSERT INTO "Category" ("id", "name", "active", "updatedAt")
SELECT gen_random_uuid(), 'General', true, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "Category" WHERE "active")
ON CONFLICT ("name") DO NOTHING;
