BEGIN;

ALTER TABLE transfer
    ADD COLUMN IF NOT EXISTS requested_quantity INTEGER,
    ADD COLUMN IF NOT EXISTS offered_quantity INTEGER,
    ADD COLUMN IF NOT EXISTS offer_message TEXT,
    ADD COLUMN IF NOT EXISTS unable_reason TEXT,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS surplus_offer_id BIGINT;

UPDATE transfer
SET requested_quantity = quantity
WHERE requested_quantity IS NULL;

ALTER TABLE transfer
    ALTER COLUMN requested_quantity SET NOT NULL;

CREATE TABLE IF NOT EXISTS phc_surplus_offer (
    offer_id BIGSERIAL PRIMARY KEY,
    phc_id VARCHAR(10) NOT NULL REFERENCES phc(phc_id),
    medicine_id VARCHAR(10) NOT NULL REFERENCES medicine(medicine_id),
    batch_no VARCHAR(40) NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    remaining_quantity INTEGER NOT NULL CHECK (
        remaining_quantity >= 0 AND remaining_quantity <= quantity
    ),
    status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'closed', 'withdrawn')),
    created_by BIGINT REFERENCES app_user(user_id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (phc_id, medicine_id, batch_no)
        REFERENCES inventory_batch(phc_id, medicine_id, batch_no)
);

ALTER TABLE transfer
    DROP CONSTRAINT IF EXISTS transfer_surplus_offer_fk;

ALTER TABLE transfer
    ADD CONSTRAINT transfer_surplus_offer_fk
    FOREIGN KEY (surplus_offer_id)
    REFERENCES phc_surplus_offer(offer_id);

CREATE TABLE IF NOT EXISTS transfer_event (
    event_id BIGSERIAL PRIMARY KEY,
    transfer_id INTEGER NOT NULL REFERENCES transfer(transfer_id) ON DELETE CASCADE,
    actor_user_id BIGINT REFERENCES app_user(user_id),
    actor_phc_id VARCHAR(10) REFERENCES phc(phc_id),
    event_type VARCHAR(40) NOT NULL,
    message TEXT CHECK (message IS NULL OR char_length(message) <= 1000),
    quantity INTEGER CHECK (quantity IS NULL OR quantity > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transfer_delivery (
    transfer_id INTEGER PRIMARY KEY REFERENCES transfer(transfer_id) ON DELETE CASCADE,
    driver_phone VARCHAR(20),
    contact_phone VARCHAR(20),
    pickup_window_start TIMESTAMPTZ NOT NULL,
    pickup_window_end TIMESTAMPTZ NOT NULL,
    instructions TEXT CHECK (instructions IS NULL OR char_length(instructions) <= 1000),
    status VARCHAR(24) NOT NULL DEFAULT 'dispatch_requested'
        CHECK (status IN (
            'dispatch_requested',
            'picked_up',
            'delivered',
            'delivery_issue'
        )),
    notification_status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (notification_status IN ('pending', 'sent', 'failed')),
    provider_message_id TEXT,
    last_error TEXT,
    assigned_by_user_id BIGINT NOT NULL REFERENCES app_user(user_id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (pickup_window_end > pickup_window_start)
);

CREATE TABLE IF NOT EXISTS integration_outbox (
    outbox_id BIGSERIAL PRIMARY KEY,
    idempotency_key VARCHAR(120) NOT NULL UNIQUE,
    event_type VARCHAR(60) NOT NULL,
    transfer_id INTEGER NOT NULL REFERENCES transfer(transfer_id) ON DELETE CASCADE,
    payload JSONB NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'processing', 'sent', 'failed')),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    locked_at TIMESTAMPTZ,
    sent_at TIMESTAMPTZ,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transfer_source_status_created
    ON transfer(source_phc, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transfer_destination_status_created
    ON transfer(destination_phc, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transfer_events_transfer_created
    ON transfer_event(transfer_id, created_at, event_id);
CREATE INDEX IF NOT EXISTS idx_surplus_offer_active
    ON phc_surplus_offer(status, medicine_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_outbox_pending
    ON integration_outbox(status, available_at, created_at);

COMMIT;
