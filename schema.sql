
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS customers (
    user_id TEXT PRIMARY KEY,
    first_name TEXT,
    username TEXT,
    role TEXT NOT NULL DEFAULT 'CUSTOMER',
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS customer_settings (
    user_id TEXT PRIMARY KEY,
    language TEXT DEFAULT 'my',
    announcements INTEGER DEFAULT 1,
    promotions INTEGER DEFAULT 0,
    price_updates INTEGER DEFAULT 0,
    order_updates INTEGER DEFAULT 1,
    show_game_images INTEGER DEFAULT 1,
    show_package_images INTEGER DEFAULT 1,
    FOREIGN KEY (user_id) REFERENCES customers(user_id)
);

CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    server_required INTEGER DEFAULT 0,
    image_file_id TEXT,
    active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS packages (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL,
    name TEXT NOT NULL,
    customer_price INTEGER NOT NULL CHECK (customer_price > 0),
    reseller_price INTEGER CHECK (reseller_price > 0),
    cost_price INTEGER CHECK (cost_price >= 0),
    image_file_id TEXT,
    active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (game_id) REFERENCES games(id)
);

CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    customer_id TEXT NOT NULL,
    game_id TEXT NOT NULL,
    package_id TEXT NOT NULL,
    game_user_id TEXT NOT NULL,
    server_id TEXT,
    nickname TEXT,
    region TEXT,
    verification_status TEXT DEFAULT 'UNVERIFIED',
    quantity INTEGER DEFAULT 1 CHECK (quantity > 0),
    total_price INTEGER NOT NULL CHECK (total_price >= 0),
    total_cost INTEGER,
    payment_method TEXT,
    payment_status TEXT DEFAULT 'UNPAID',
    status TEXT DEFAULT 'PENDING',
    mode TEXT NOT NULL DEFAULT 'DEMO' CHECK (mode = 'DEMO'),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES customers(user_id),
    FOREIGN KEY (game_id) REFERENCES games(id),
    FOREIGN KEY (package_id) REFERENCES packages(id)
);

CREATE TABLE IF NOT EXISTS resellers (
    user_id TEXT PRIMARY KEY,
    application_id TEXT UNIQUE NOT NULL,
    shop_name TEXT NOT NULL,
    experience TEXT,
    reason TEXT,
    status TEXT DEFAULT 'PENDING',
    review_reason TEXT,
    reviewed_by TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES customers(user_id)
);

CREATE TABLE IF NOT EXISTS wallets (
    user_id TEXT PRIMARY KEY,
    balance INTEGER NOT NULL DEFAULT 50000 CHECK (balance >= 0),
    currency TEXT DEFAULT 'MMK',
    mode TEXT NOT NULL DEFAULT 'DEMO' CHECK (mode = 'DEMO'),
    status TEXT DEFAULT 'ACTIVE',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES customers(user_id)
);

CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    order_id TEXT,
    type TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK (amount > 0),
    description TEXT,
    mode TEXT NOT NULL DEFAULT 'DEMO' CHECK (mode = 'DEMO'),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES wallets(user_id),
    FOREIGN KEY (order_id) REFERENCES orders(id)
);

CREATE TABLE IF NOT EXISTS receipts (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    customer_id TEXT NOT NULL,
    file_id TEXT NOT NULL,
    file_unique_id TEXT UNIQUE,
    status TEXT DEFAULT 'PENDING',
    review_reason TEXT,
    reviewed_by TEXT,
    mode TEXT NOT NULL DEFAULT 'DEMO' CHECK (mode = 'DEMO'),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES orders(id),
    FOREIGN KEY (customer_id) REFERENCES customers(user_id)
);

CREATE TABLE IF NOT EXISTS announcements (
    id TEXT PRIMARY KEY,
    title TEXT,
    message TEXT NOT NULL,
    image_file_id TEXT,
    category TEXT DEFAULT 'ANNOUNCEMENT',
    status TEXT DEFAULT 'DRAFT',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK (amount >= 0),
    description TEXT,
    mode TEXT NOT NULL DEFAULT 'DEMO' CHECK (mode = 'DEMO'),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS daily_reports (
    report_date TEXT PRIMARY KEY,
    total_orders INTEGER DEFAULT 0,
    completed_orders INTEGER DEFAULT 0,
    total_sales INTEGER DEFAULT 0,
    total_cost INTEGER DEFAULT 0,
    total_expenses INTEGER DEFAULT 0,
    net_profit INTEGER DEFAULT 0,
    sent_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_orders_customer
ON orders(customer_id);

CREATE INDEX IF NOT EXISTS idx_orders_status
ON orders(status);

CREATE INDEX IF NOT EXISTS idx_orders_created
ON orders(created_at);

CREATE INDEX IF NOT EXISTS idx_transactions_user
ON transactions(user_id);

CREATE INDEX IF NOT EXISTS idx_receipts_order
ON receipts(order_id);

INSERT OR IGNORE INTO games
(id, name, server_required)
VALUES
('ML', 'Mobile Legends', 1),
('PUBG', 'PUBG Mobile', 0),
('FF', 'Free Fire', 0);
