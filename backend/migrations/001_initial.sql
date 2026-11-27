-- El-Beh El-Bawab Multi-Tenant SaaS Initial Schema Migration (001)
-- Normalized relational schema covering users, profiles, buildings, memberships,
-- categories, requests, offers, chat, notifications, payments, transactions,
-- reviews, announcements, subscriptions, reports, audit logs, and AI sessions.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT UNIQUE,
    phone TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    avatar_url TEXT,
    role TEXT NOT NULL CHECK(role IN ('resident', 'provider', 'building_admin', 'super_admin')),
    is_verified INTEGER NOT NULL DEFAULT 0,
    is_suspended INTEGER NOT NULL DEFAULT 0,
    reset_token TEXT,
    reset_token_expires_at INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_profiles (
    user_id INTEGER PRIMARY KEY,
    apartment_number TEXT,
    floor_number INTEGER,
    bio_experience TEXT DEFAULT '',
    services_offered_json TEXT DEFAULT '[]',
    availability_status TEXT NOT NULL DEFAULT 'available' CHECK(availability_status IN ('available', 'busy', 'offline')),
    rating_avg REAL NOT NULL DEFAULT 5.0,
    rating_count INTEGER NOT NULL DEFAULT 0,
    completed_jobs_count INTEGER NOT NULL DEFAULT 0,
    favorite_provider_ids_json TEXT DEFAULT '[]',
    preferred_language TEXT NOT NULL DEFAULT 'ar',
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS buildings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    city TEXT NOT NULL DEFAULT 'القاهرة',
    district TEXT NOT NULL DEFAULT '',
    invite_code TEXT UNIQUE NOT NULL,
    floors_count INTEGER NOT NULL DEFAULT 10,
    units_count INTEGER NOT NULL DEFAULT 24,
    building_info_json TEXT DEFAULT '{}',
    water_pump_status TEXT NOT NULL DEFAULT 'تعمل بكفاءة',
    elevator_status TEXT NOT NULL DEFAULT 'يعمل بانتظام',
    monthly_maintenance_fee REAL NOT NULL DEFAULT 300.0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    building_id INTEGER UNIQUE NOT NULL,
    plan_code TEXT NOT NULL DEFAULT 'free' CHECK(plan_code IN ('free', 'pro', 'enterprise')),
    plan_name_ar TEXT NOT NULL DEFAULT 'الباقة المجانية (MVP)',
    max_residents INTEGER NOT NULL DEFAULT 50,
    max_providers INTEGER NOT NULL DEFAULT 10,
    features_json TEXT NOT NULL DEFAULT '{"ai_assistant":true,"chat":true,"wallet":true,"analytics":false}',
    monthly_price_egp REAL NOT NULL DEFAULT 0.0,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'trial', 'past_due', 'cancelled')),
    current_period_start TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    current_period_end TIMESTAMP,
    billing_history_json TEXT NOT NULL DEFAULT '[]',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS building_memberships (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    building_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    role_in_building TEXT NOT NULL CHECK(role_in_building IN ('resident', 'provider', 'building_admin')),
    apartment_number TEXT,
    floor_number INTEGER,
    status TEXT NOT NULL DEFAULT 'approved' CHECK(status IN ('pending', 'approved', 'rejected', 'suspended')),
    joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(building_id, user_id),
    FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS service_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    name_ar TEXT NOT NULL,
    name_en TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '✨',
    description_ar TEXT DEFAULT '',
    dynamic_schema_json TEXT NOT NULL DEFAULT '[]',
    is_active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS provider_services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider_id INTEGER NOT NULL,
    building_id INTEGER NOT NULL,
    category_id INTEGER NOT NULL,
    base_fee REAL NOT NULL DEFAULT 30.0,
    description TEXT DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    UNIQUE(provider_id, building_id, category_id),
    FOREIGN KEY (provider_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE,
    FOREIGN KEY (category_id) REFERENCES service_categories(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS service_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    building_id INTEGER NOT NULL,
    resident_id INTEGER NOT NULL,
    assigned_provider_id INTEGER,
    accepted_offer_id INTEGER,
    category_slug TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    dynamic_fields_json TEXT NOT NULL DEFAULT '{}',
    apartment_number TEXT DEFAULT '',
    floor_number INTEGER,
    location_notes TEXT DEFAULT '',
    urgency TEXT NOT NULL DEFAULT 'normal' CHECK(urgency IN ('normal', 'urgent', 'scheduled')),
    preferred_datetime TEXT,
    estimated_budget REAL DEFAULT 0.0,
    instructions TEXT DEFAULT '',
    payment_method TEXT NOT NULL DEFAULT 'cash' CHECK(payment_method IN ('cash', 'instapay', 'wallet')),
    status TEXT NOT NULL DEFAULT 'published' CHECK(status IN (
        'draft', 'published', 'offers_received', 'offer_accepted',
        'provider_assigned', 'provider_on_the_way', 'in_progress',
        'completed_by_provider', 'confirmed_by_resident', 'cancelled', 'disputed'
    )),
    cancellation_reason TEXT,
    cancelled_by INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE,
    FOREIGN KEY (resident_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (assigned_provider_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS request_status_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    request_id INTEGER NOT NULL,
    old_status TEXT,
    new_status TEXT NOT NULL,
    changed_by_user_id INTEGER,
    note TEXT DEFAULT '',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
    FOREIGN KEY (changed_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS request_attachments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    request_id INTEGER NOT NULL,
    uploaded_by INTEGER NOT NULL,
    file_url TEXT NOT NULL,
    file_name TEXT NOT NULL,
    attachment_type TEXT NOT NULL DEFAULT 'request_photo' CHECK(attachment_type IN ('request_photo', 'receipt', 'chat_image')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
    FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS provider_offers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    request_id INTEGER NOT NULL,
    building_id INTEGER NOT NULL,
    provider_id INTEGER NOT NULL,
    service_fee REAL NOT NULL DEFAULT 0.0,
    estimated_items_cost REAL NOT NULL DEFAULT 0.0,
    total_estimated_cost REAL NOT NULL DEFAULT 0.0,
    estimated_arrival_minutes INTEGER NOT NULL DEFAULT 20,
    estimated_completion_text TEXT DEFAULT '',
    availability_note TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    cost_breakdown_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'accepted', 'rejected', 'counter_requested', 'withdrawn')),
    counter_offer_price REAL,
    counter_note TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
    FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE,
    FOREIGN KEY (provider_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    building_id INTEGER NOT NULL,
    request_id INTEGER NOT NULL,
    resident_id INTEGER NOT NULL,
    provider_id INTEGER NOT NULL,
    last_message_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(request_id, resident_id, provider_id),
    FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE,
    FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
    FOREIGN KEY (resident_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (provider_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL,
    building_id INTEGER NOT NULL,
    sender_id INTEGER NOT NULL,
    message_type TEXT NOT NULL DEFAULT 'text' CHECK(message_type IN ('text', 'image', 'offer', 'status_update')),
    content TEXT NOT NULL,
    attachment_url TEXT,
    metadata_json TEXT DEFAULT '{}',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
    FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    building_id INTEGER,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    notif_type TEXT NOT NULL DEFAULT 'general',
    reference_type TEXT,
    reference_id INTEGER,
    channel TEXT NOT NULL DEFAULT 'in_app' CHECK(channel IN ('in_app', 'push_queued', 'whatsapp_queued')),
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    building_id INTEGER NOT NULL,
    request_id INTEGER UNIQUE NOT NULL,
    resident_id INTEGER NOT NULL,
    provider_id INTEGER NOT NULL,
    items_cost REAL NOT NULL DEFAULT 0.0,
    service_fee REAL NOT NULL DEFAULT 0.0,
    tip_amount REAL NOT NULL DEFAULT 0.0,
    total_amount REAL NOT NULL DEFAULT 0.0,
    payment_method TEXT NOT NULL DEFAULT 'cash' CHECK(payment_method IN ('cash', 'instapay', 'wallet')),
    instapay_reference TEXT DEFAULT '',
    receipt_url TEXT DEFAULT '',
    provider_submitted_bill INTEGER NOT NULL DEFAULT 0,
    resident_confirmed_bill INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending_bill' CHECK(status IN (
        'pending_bill', 'awaiting_resident_confirm', 'awaiting_verification',
        'verified_paid', 'refunded', 'disputed'
    )),
    verified_by INTEGER,
    verified_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE,
    FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
    FOREIGN KEY (resident_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (provider_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS financial_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    building_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    payment_id INTEGER,
    request_id INTEGER,
    tx_type TEXT NOT NULL CHECK(tx_type IN (
        'service_fee', 'shopping_expense', 'tip', 'provider_earning',
        'refund', 'wallet_topup', 'maintenance_fee'
    )),
    direction TEXT NOT NULL DEFAULT 'credit' CHECK(direction IN ('credit', 'debit')),
    amount REAL NOT NULL,
    payment_method TEXT NOT NULL DEFAULT 'cash',
    status TEXT NOT NULL DEFAULT 'completed' CHECK(status IN ('pending', 'completed', 'refunded')),
    description TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE SET NULL,
    FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    building_id INTEGER NOT NULL,
    request_id INTEGER UNIQUE NOT NULL,
    resident_id INTEGER NOT NULL,
    provider_id INTEGER NOT NULL,
    rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
    comment TEXT DEFAULT '',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE,
    FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE,
    FOREIGN KEY (resident_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (provider_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    building_id INTEGER NOT NULL,
    author_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('normal', 'important', 'urgent')),
    is_pinned INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    building_id INTEGER,
    reporter_id INTEGER NOT NULL,
    target_user_id INTEGER,
    request_id INTEGER,
    report_type TEXT NOT NULL DEFAULT 'dispute' CHECK(report_type IN ('dispute', 'provider_issue', 'resident_issue', 'abuse')),
    subject TEXT NOT NULL,
    details TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'investigating', 'resolved', 'dismissed')),
    resolution_note TEXT DEFAULT '',
    resolved_by INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE SET NULL,
    FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    building_id INTEGER,
    actor_user_id INTEGER,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id INTEGER,
    details_json TEXT DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ai_conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT UNIQUE NOT NULL,
    building_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    language TEXT NOT NULL DEFAULT 'ar',
    messages_json TEXT NOT NULL DEFAULT '[]',
    current_draft_json TEXT NOT NULL DEFAULT '{}',
    missing_fields_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'published', 'archived')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Performance & multi-tenant indexes
CREATE INDEX IF NOT EXISTS idx_memberships_user ON building_memberships(user_id, status);
CREATE INDEX IF NOT EXISTS idx_memberships_building ON building_memberships(building_id, status);
CREATE INDEX IF NOT EXISTS idx_requests_building_status ON service_requests(building_id, status, urgency);
CREATE INDEX IF NOT EXISTS idx_requests_resident ON service_requests(resident_id);
CREATE INDEX IF NOT EXISTS idx_requests_provider ON service_requests(assigned_provider_id);
CREATE INDEX IF NOT EXISTS idx_offers_request ON provider_offers(request_id, status);
CREATE INDEX IF NOT EXISTS idx_offers_provider ON provider_offers(provider_id, status);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at);
CREATE INDEX IF NOT EXISTS idx_transactions_building_user ON financial_transactions(building_id, user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_announcements_building ON announcements(building_id, is_pinned, created_at);
CREATE INDEX IF NOT EXISTS idx_reviews_provider ON reviews(provider_id, created_at);
