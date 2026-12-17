-- Smart Health & Supply Chain Resilience — Database Schema
-- Matches the data model in the project plan doc (Section 13)

CREATE TABLE phc (
    phc_id VARCHAR(12) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    district VARCHAR(100) NOT NULL,
    state VARCHAR(100) NOT NULL,
    subdistrict VARCHAR(100),
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    beds INTEGER,
    doctors INTEGER,
    nurses INTEGER,
    -- TRUE for the small set of demo facilities with real operational
    -- data attached (inventory, consumption, forecasts). FALSE for the
    -- national reference layer (~29.5k real PHCs shown on the map for
    -- context/scale, with no synthetic operational data generated for
    -- them - see data/01b_build_full_phc_layer.py).
    is_active BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_phc_is_active ON phc(is_active);

CREATE TABLE medicine (
    medicine_id VARCHAR(10) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(100),
    unit VARCHAR(50),
    lead_time_days INTEGER NOT NULL DEFAULT 5
);

CREATE TABLE inventory (
    inventory_id SERIAL PRIMARY KEY,
    phc_id VARCHAR(10) NOT NULL REFERENCES phc(phc_id),
    medicine_id VARCHAR(10) NOT NULL REFERENCES medicine(medicine_id),
    date DATE NOT NULL,
    current_stock INTEGER NOT NULL,
    minimum_stock INTEGER NOT NULL,
    maximum_stock INTEGER NOT NULL,
    UNIQUE (phc_id, medicine_id, date)
);

CREATE TABLE consumption (
    id SERIAL PRIMARY KEY,
    date DATE NOT NULL,
    phc_id VARCHAR(10) NOT NULL REFERENCES phc(phc_id),
    medicine_id VARCHAR(10) NOT NULL REFERENCES medicine(medicine_id),
    quantity_used INTEGER NOT NULL,
    UNIQUE (phc_id, medicine_id, date)
);

CREATE TABLE patient_visit (
    id SERIAL PRIMARY KEY,
    date DATE NOT NULL,
    phc_id VARCHAR(10) NOT NULL REFERENCES phc(phc_id),
    patient_count INTEGER NOT NULL,
    beds_occupied INTEGER NOT NULL DEFAULT 0,
    disease_category VARCHAR(100),
    UNIQUE (phc_id, date)
);

CREATE TABLE prediction (
    id SERIAL PRIMARY KEY,
    phc_id VARCHAR(10) NOT NULL REFERENCES phc(phc_id),
    medicine_id VARCHAR(10) NOT NULL REFERENCES medicine(medicine_id),
    forecast_date DATE NOT NULL,
    predicted_demand NUMERIC,
    stockout_probability NUMERIC,
    risk_level VARCHAR(20),
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE alert (
    alert_id SERIAL PRIMARY KEY,
    phc_id VARCHAR(10) NOT NULL REFERENCES phc(phc_id),
    medicine_id VARCHAR(10) REFERENCES medicine(medicine_id),
    risk_level VARCHAR(20) NOT NULL,
    message TEXT,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE transfer (
    transfer_id SERIAL PRIMARY KEY,
    source_phc VARCHAR(10) NOT NULL REFERENCES phc(phc_id),
    destination_phc VARCHAR(10) NOT NULL REFERENCES phc(phc_id),
    medicine_id VARCHAR(10) NOT NULL REFERENCES medicine(medicine_id),
    batch_no VARCHAR(40),
    quantity INTEGER NOT NULL,
    projected_waste_avoided INTEGER NOT NULL DEFAULT 0,
    distance_km NUMERIC,
    status VARCHAR(20) NOT NULL DEFAULT 'proposed',
    proposal_reason TEXT,
    explanation TEXT, -- GroqCloud-generated reasoning
    inventory_applied_at TIMESTAMPTZ,
    created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_transfer_status ON transfer(status);

-- Helpful indexes for the queries the dashboard will run most
CREATE INDEX idx_inventory_phc_date ON inventory(phc_id, date);
CREATE INDEX idx_consumption_phc_med ON consumption(phc_id, medicine_id);
CREATE INDEX idx_patient_visit_phc_date ON patient_visit(phc_id, date);
CREATE INDEX idx_alert_phc ON alert(phc_id);
