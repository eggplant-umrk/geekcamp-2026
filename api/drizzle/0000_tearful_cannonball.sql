CREATE TABLE "ai_usage" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "ai_usage_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
CREATE TABLE "diagnoses" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"level" integer NOT NULL,
	"rule_version" text NOT NULL,
	"body" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" text PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"source_event_id" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"difficulty" text NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	"body" jsonb NOT NULL,
	CONSTRAINT "events_source_source_event_id_unique" UNIQUE("source","source_event_id")
);
--> statement-breakpoint
CREATE TABLE "saved_praises" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"diagnosis_id" text NOT NULL,
	"saved_at" timestamp with time zone NOT NULL,
	"body" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "saved_praises" ADD CONSTRAINT "saved_praises_diagnosis_id_diagnoses_id_fk" FOREIGN KEY ("diagnosis_id") REFERENCES "public"."diagnoses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "diagnoses_user_id_idx" ON "diagnoses" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "diagnoses_created_at_idx" ON "diagnoses" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "events_starts_at_idx" ON "events" USING btree ("starts_at");--> statement-breakpoint
CREATE INDEX "saved_praises_user_id_idx" ON "saved_praises" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "saved_praises_diagnosis_id_idx" ON "saved_praises" USING btree ("diagnosis_id");