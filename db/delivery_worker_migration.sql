BEGIN;

ALTER TABLE transfer_delivery
    ADD COLUMN IF NOT EXISTS driver_name VARCHAR(120),
    ADD COLUMN IF NOT EXISTS delivery_within_hours INTEGER
        CHECK (
            delivery_within_hours IS NULL
            OR (delivery_within_hours >= 1 AND delivery_within_hours <= 168)
        );

COMMIT;
