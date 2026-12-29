CREATE TABLE "academic_calendar_events" (
  "id" text PRIMARY KEY NOT NULL,
  "scope" text NOT NULL,
  "organization_id" text,
  "academic_year" text NOT NULL,
  "title" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "category" text NOT NULL,
  "start_date" text NOT NULL,
  "end_date" text NOT NULL,
  "source_reference" text DEFAULT '' NOT NULL,
  "created_by_user_id" text,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "academic_calendar_scope_org_check" CHECK (
    ("scope" = 'MENFP' AND "organization_id" IS NULL) OR
    ("scope" = 'SCHOOL' AND "organization_id" IS NOT NULL)
  ),
  CONSTRAINT "academic_calendar_scope_check" CHECK ("scope" IN ('MENFP', 'SCHOOL')),
  CONSTRAINT "academic_calendar_dates_check" CHECK ("start_date" <= "end_date")
);
--> statement-breakpoint
ALTER TABLE "academic_calendar_events" ADD CONSTRAINT "academic_calendar_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "academic_calendar_events" ADD CONSTRAINT "academic_calendar_events_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "academic_calendar_scope_year_idx" ON "academic_calendar_events" USING btree ("scope","academic_year");
--> statement-breakpoint
CREATE INDEX "academic_calendar_org_year_idx" ON "academic_calendar_events" USING btree ("organization_id","academic_year");
--> statement-breakpoint
CREATE FUNCTION "prevent_menfp_calendar_mutation"() RETURNS trigger AS $$
BEGIN
  IF OLD."scope" = 'MENFP' OR NEW."scope" = 'MENFP' OR OLD."scope" <> NEW."scope" THEN
    RAISE EXCEPTION 'MENFP calendar events are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "academic_calendar_menfp_immutable"
BEFORE UPDATE OR DELETE ON "academic_calendar_events"
FOR EACH ROW EXECUTE FUNCTION "prevent_menfp_calendar_mutation"();
--> statement-breakpoint
INSERT INTO "academic_calendar_events" ("id","academic_year","title","description","category","start_date","end_date","scope","organization_id","source_reference","created_by_user_id") VALUES
('menfp-2026-opening','2026-2027','Ouverture des classes','Ouverture officielle de l’année scolaire.','OPENING','2026-09-07','2026-09-07','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2026-dead-2nov','2026-2027','Jour des morts','Date nationale indiquée dans le calendrier scolaire.','HOLIDAY','2026-11-02','2026-11-02','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2026-control-1','2026-2027','Premier contrôle','Première période de contrôle.','ASSESSMENT','2026-11-09','2026-11-13','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2026-vertieres','2026-2027','Bataille de Vertières','Commémoration nationale.','HOLIDAY','2026-11-18','2026-11-18','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2026-bac-permanent','2026-2027','Bac permanent — première session','Épreuves du Bac permanent indiquées dans les dates importantes du calendrier MENFP.','EXAM','2026-12-14','2026-12-17','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2026-year-break','2026-2027','Fermeture des classes','Début de la pause de fin d’année.','CLOSURE','2026-12-21','2026-12-21','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2027-independence','2026-2027','Jour de l’indépendance','Jour de l’indépendance nationale.','HOLIDAY','2027-01-01','2027-01-01','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2027-reopening','2026-2027','Reprise des classes','Reprise après la pause de fin d’année.','OPENING','2027-01-04','2027-01-04','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2027-control-2','2026-2027','Deuxième contrôle','Deuxième période de contrôle.','ASSESSMENT','2027-01-25','2027-01-29','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2027-carnival-closure','2026-2027','Fermeture des classes — Carnaval','Fermeture des classes avant le Carnaval.','CLOSURE','2027-02-05','2027-02-05','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2027-carnival-extra-day','2026-2027','Congé — calendrier mensuel MENFP','Le 10 février est indiqué en vert dans le calendrier mensuel (congé) ; reprise des classes indiquée le 11 février.','HOLIDAY','2027-02-10','2027-02-10','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2027-carnival','2026-2027','Carnaval','Jours de Carnaval.','HOLIDAY','2027-02-08','2027-02-09','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2027-easter','2026-2027','Vacances de Pâques','Congé de Pâques.','HOLIDAY','2027-03-25','2027-03-26','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2027-easter-return','2026-2027','Reprise des classes après Pâques','Reprise des classes.','OPENING','2027-03-29','2027-03-29','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2027-control-3','2026-2027','Troisième contrôle','Troisième période de contrôle.','ASSESSMENT','2027-04-12','2027-04-16','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2027-educators','2026-2027','Jour des Éducateurs','Journée des Éducateurs.','HOLIDAY','2027-05-17','2027-05-17','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2027-flag','2026-2027','Fête du drapeau','Fête nationale du drapeau.','HOLIDAY','2027-05-18','2027-05-18','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2027-corpus','2026-2027','Fête-Dieu','Date indiquée dans le calendrier scolaire.','HOLIDAY','2027-05-27','2027-05-27','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2027-control-4','2026-2027','Quatrième contrôle et examens officiels','Période de contrôle et d’examens officiels.','ASSESSMENT','2027-05-31','2027-07-02','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2027-9af-exams','2026-2027','Examens officiels — 9e AF, CEF, ENI et formation professionnelle','Examens officiels pour les catégories mentionnées par le MENFP.','EXAM','2027-06-14','2027-06-17','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2027-ns4-exams','2026-2027','Examens officiels — NS4 et Bac permanent','Examens officiels NS4 et Bac permanent.','EXAM','2027-06-28','2027-07-01','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-2027-summer','2026-2027','Vacances d’été','Début des vacances d’été.','CLOSURE','2027-07-02','2027-07-02','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-admin-decisions','2026-2027','Dépôt / saisie des listes de décision 2025–2026','Échéance administrative indiquée dans le calendrier MENFP.','ADMINISTRATIVE','2026-08-03','2026-09-04','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-admin-training-1','2026-2027','Première session de formation des enseignants','Journées pédagogiques / DFP.','ADMINISTRATIVE','2026-08-23','2026-09-04','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-admin-class-lists','2026-2027','Listes de formation de classe et inscriptions aux examens d’État','Dépôt / saisie des listes et formulaires d’inscription.','ADMINISTRATIVE','2026-09-14','2026-12-18','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-admin-school-councils','2026-2027','Mise en place des conseils d’écoles','Échéance DAEPP.','ADMINISTRATIVE','2026-09-01','2026-09-30','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-admin-operating-permit','2026-2027','Dépôt des pièces pour permis de fonctionner','Date limite DAEPP.','ADMINISTRATIVE','2026-10-30','2026-10-30','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-admin-state-exams','2026-2027','Formulaires d’inscription aux examens d’État 2027','Dépôt des formulaires BUNEXE.','ADMINISTRATIVE','2026-10-06','2026-12-29','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-admin-bac-permanent','2026-2027','Inscription à la première session du Bac permanent','Session de décembre 2026 / BUNEXE.','ADMINISTRATIVE','2026-10-27','2026-11-17','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-admin-training-2','2026-2027','Deuxième session de formation des enseignants','DFP.','ADMINISTRATIVE','2026-12-28','2026-12-31','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-admin-census','2026-2027','Recensement scolaire 2026–2027','Remplissage en ligne des formulaires / DPCE.','ADMINISTRATIVE','2027-01-11','2027-02-04','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-admin-training-3','2026-2027','Troisième session de formation des enseignants','DFP.','ADMINISTRATIVE','2027-02-16','2027-02-18','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL),
('menfp-admin-new-schools','2026-2027','Demande d’ouverture de nouvelles écoles','Date limite de dépôt des pièces / DAEPP.','ADMINISTRATIVE','2027-03-31','2027-03-31','MENFP',NULL,'https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf',NULL);
