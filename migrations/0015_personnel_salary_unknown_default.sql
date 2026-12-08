-- An unspecified salary is unknown, not zero. Preserve existing personnel records.
ALTER TABLE "personnel" ALTER COLUMN "salary" SET DEFAULT '';
