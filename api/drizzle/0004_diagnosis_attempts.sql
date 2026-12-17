-- 診断の要求 1 回ぶんの記録（2026/12/17）。表を 1 つ足すだけ。今ある表と行は変えない。
-- 取り消すとき：DROP TABLE "diagnosis_attempts";（この表を消しても、api は記録なしで今までどおり動く）
CREATE TABLE "diagnosis_attempts" (
	"user_id" uuid NOT NULL,
	"request_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"served_by" text NOT NULL,
	"hourly_counted" boolean DEFAULT false NOT NULL,
	"ai_started_at" timestamp with time zone,
	"ai_output" jsonb,
	"diagnosis_id" text,
	CONSTRAINT "diagnosis_attempts_user_id_request_id_pk" PRIMARY KEY("user_id","request_id")
);
--> statement-breakpoint
-- 0003 と同じく、行ごとの制限（RLS）を付け、anon と authenticated から権限を外す（api の動きは変わらない）。
ALTER TABLE "diagnosis_attempts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON TABLE "diagnosis_attempts" FROM %I', role_name);
    END IF;
  END LOOP;
END
$$;
