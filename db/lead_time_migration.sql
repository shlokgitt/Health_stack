ALTER TABLE medicine ADD COLUMN IF NOT EXISTS lead_time_days INTEGER NOT NULL DEFAULT 5;

UPDATE medicine SET lead_time_days = CASE medicine_id
    WHEN 'MED001' THEN 4   -- Paracetamol
    WHEN 'MED002' THEN 3   -- ORS
    WHEN 'MED003' THEN 5   -- Amoxicillin
    WHEN 'MED004' THEN 7   -- Insulin
    WHEN 'MED005' THEN 6   -- Metformin
    WHEN 'MED006' THEN 5   -- Iron Folic Acid
    WHEN 'MED007' THEN 4   -- Cough Syrup
    WHEN 'MED008' THEN 5   -- Ciprofloxacin
    WHEN 'MED009' THEN 4   -- Antacid
    WHEN 'MED010' THEN 4   -- Antiseptic Solution
    ELSE lead_time_days
END;