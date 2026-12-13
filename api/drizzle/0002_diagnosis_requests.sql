CREATE TABLE "diagnosis_requests" (
	"user_id" uuid NOT NULL,
	"hour_jst" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "diagnosis_requests_user_id_hour_jst_pk" PRIMARY KEY("user_id","hour_jst")
);
