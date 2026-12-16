-- 手で書いたマイグレーション（2026/12/16）。
-- public の表は、Supabase の Data API（PostgREST・GraphQL）からも見える場所にある。
-- 画面に入れる公開用のキー（anon）やログインした人の鍵（authenticated）で、表を直接読み書きできないようにする。
-- api は DATABASE_URL の postgres の役割（RLS を通らない）で入るので、api の動きは変わらない。
-- 行を消したり、表の形を変えたりはしない。何回流しても同じ結果になる。

-- 1. 行ごとの制限（RLS）を付ける。policy は作らないので、anon と authenticated は 1 行も見えない。
ALTER TABLE "ai_usage" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "diagnoses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "diagnosis_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ingest_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "saved_praises" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

-- 2. anon と authenticated から、表の権限を全部外す（RLS の効かない TRUNCATE なども）。
--    この 2 つの役割は Supabase にだけあるので、無い DB では何もしない。
DO $$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'REVOKE ALL ON TABLE "ai_usage", "diagnoses", "diagnosis_requests", "events", "ingest_runs", "saved_praises" FROM %I',
        role_name
      );
    END IF;
  END LOOP;
END
$$;
