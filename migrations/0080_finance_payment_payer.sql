ALTER TABLE "payments" ADD COLUMN "payer_name" text NOT NULL DEFAULT 'Non renseigné';
--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "payer_name" text NOT NULL DEFAULT 'Non renseigné';
