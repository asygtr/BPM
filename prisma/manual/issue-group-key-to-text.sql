ALTER TABLE "issue_groups"
ALTER COLUMN "key" TYPE TEXT
USING "key"::text;

DROP TYPE IF EXISTS "IssueGroupType";
