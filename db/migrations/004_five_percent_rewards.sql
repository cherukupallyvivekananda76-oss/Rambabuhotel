-- Apply the rate change once, preserving future owner adjustments on reruns.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_attrdef d
    JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
    WHERE d.adrelid = 'loyalty_settings'::regclass
      AND a.attname = 'earn_percentage'
      AND pg_get_expr(d.adbin, d.adrelid) IN ('10', '10::numeric')
  ) THEN
    UPDATE loyalty_settings SET earn_percentage = 5, updated_at = now()
      WHERE id = 1 AND earn_percentage = 10;
    ALTER TABLE loyalty_settings ALTER COLUMN earn_percentage SET DEFAULT 5;
  END IF;
END $$;
