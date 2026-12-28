-- Configuration des matières et de leur barème par classe.
CREATE TABLE "class_subjects" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text NOT NULL,
  "class_id" text NOT NULL,
  "subject_id" text NOT NULL,
  "max_score" double precision DEFAULT 100 NOT NULL,
  "coefficient" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "class_subjects_max_score_positive" CHECK ("max_score" > 0),
  CONSTRAINT "class_subjects_coefficient_positive" CHECK ("coefficient" > 0)
);
--> statement-breakpoint
ALTER TABLE "class_subjects" ADD CONSTRAINT "class_subjects_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "class_subjects" ADD CONSTRAINT "class_subjects_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "class_subjects" ADD CONSTRAINT "class_subjects_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "class_subjects_org_class_subject_uq" ON "class_subjects" USING btree ("organization_id","class_id","subject_id");

-- Préserver les matières déjà utilisées dans les classes avant l'introduction
-- de la configuration explicite. Le barème historique est inconnu : 100 est
-- une valeur de transition modifiable par la Direction, pas une donnée inventée.
INSERT INTO "class_subjects" (
  "id", "organization_id", "class_id", "subject_id", "max_score", "coefficient"
)
SELECT
  'legacy_cls_sbj_' || md5(pairs.organization_id || ':' || pairs.class_id || ':' || pairs.subject_id),
  pairs.organization_id,
  pairs.class_id,
  pairs.subject_id,
  100,
  GREATEST(COALESCE(subjects.coefficient, 1), 1)
FROM (
  SELECT organization_id, class_id, subject_id FROM teacher_assignments
  UNION
  SELECT organization_id, class_id, subject_id FROM assessments
  UNION
  SELECT organization_id, class_id, subject_id FROM timetables
  UNION
  SELECT organization_id, class_id, subject_id FROM assignments
  UNION
  SELECT organization_id, class_id, subject_id FROM courses
) AS pairs
INNER JOIN classes
  ON classes.id = pairs.class_id
  AND classes.organization_id = pairs.organization_id
INNER JOIN subjects
  ON subjects.id = pairs.subject_id
  AND subjects.organization_id = pairs.organization_id
ON CONFLICT ("organization_id", "class_id", "subject_id") DO NOTHING;
