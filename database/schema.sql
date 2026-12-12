-- =====================================================================
-- E-Commerce Revenue System - PostgreSQL Schema
-- Database: ecommerce_revenue
-- =====================================================================

-- Optional: enable crypt()/gen_salt() for seeding hashed passwords.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Clean slate (comment out in production!)
DROP TABLE IF EXISTS revenues CASCADE;
DROP TABLE IF EXISTS payments CASCADE;
DROP TABLE IF EXISTS order_items CASCADE;
DROP TABLE IF EXISTS orders CASCADE;
DROP TABLE IF EXISTS products CASCADE;
DROP TABLE IF EXISTS categories CASCADE;
DROP TABLE IF EXISTS customers CASCADE;
DROP TABLE IF EXISTS admins CASCADE;

-- ---------------------------------------------------------------------
-- admins
-- ---------------------------------------------------------------------
CREATE TABLE admins (
    admin_id      SERIAL PRIMARY KEY,
    username      VARCHAR(80)  NOT NULL UNIQUE,
    email         VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role          VARCHAR(30)  NOT NULL DEFAULT 'admin',
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX ix_admins_username ON admins (username);
CREATE INDEX ix_admins_email    ON admins (email);

-- ---------------------------------------------------------------------
-- customers
-- ---------------------------------------------------------------------
CREATE TABLE customers (
    customer_id SERIAL PRIMARY KEY,
    first_name  VARCHAR(100) NOT NULL,
    last_name   VARCHAR(100) NOT NULL,
    email       VARCHAR(255) NOT NULL UNIQUE,
    phone       VARCHAR(30),
    address     VARCHAR(500),
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX ix_customers_email ON customers (email);

-- ---------------------------------------------------------------------
-- categories
-- ---------------------------------------------------------------------
CREATE TABLE categories (
    category_id   SERIAL PRIMARY KEY,
    category_name VARCHAR(120) NOT NULL UNIQUE,
    description   TEXT
);
CREATE INDEX ix_categories_category_name ON categories (category_name);

-- ---------------------------------------------------------------------
-- products
-- ---------------------------------------------------------------------
CREATE TABLE products (
    product_id     SERIAL PRIMARY KEY,
    category_id    INTEGER      NOT NULL REFERENCES categories(category_id) ON DELETE CASCADE,
    product_name   VARCHAR(200) NOT NULL,
    description    TEXT,
    price          NUMERIC(12,2) NOT NULL DEFAULT 0,
    stock_quantity INTEGER      NOT NULL DEFAULT 0,
    status         VARCHAR(30)  NOT NULL DEFAULT 'active',
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX ix_products_category_id  ON products (category_id);
CREATE INDEX ix_products_product_name ON products (product_name);

-- ---------------------------------------------------------------------
-- orders
-- ---------------------------------------------------------------------
CREATE TABLE orders (
    order_id     SERIAL PRIMARY KEY,
    customer_id  INTEGER       NOT NULL REFERENCES customers(customer_id) ON DELETE CASCADE,
    order_date   TIMESTAMPTZ   NOT NULL DEFAULT now(),
    total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
    order_status VARCHAR(30)   NOT NULL DEFAULT 'pending'
);
CREATE INDEX ix_orders_customer_id ON orders (customer_id);

-- ---------------------------------------------------------------------
-- order_items
-- ---------------------------------------------------------------------
CREATE TABLE order_items (
    order_item_id SERIAL PRIMARY KEY,
    order_id      INTEGER       NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
    product_id    INTEGER       NOT NULL REFERENCES products(product_id) ON DELETE RESTRICT,
    quantity      INTEGER       NOT NULL DEFAULT 1,
    unit_price    NUMERIC(12,2) NOT NULL DEFAULT 0,
    subtotal      NUMERIC(12,2) NOT NULL DEFAULT 0
);
CREATE INDEX ix_order_items_order_id   ON order_items (order_id);
CREATE INDEX ix_order_items_product_id ON order_items (product_id);

-- ---------------------------------------------------------------------
-- payments  (Order 1 ---- 1 Payment)
-- ---------------------------------------------------------------------
CREATE TABLE payments (
    payment_id     SERIAL PRIMARY KEY,
    order_id       INTEGER       NOT NULL UNIQUE REFERENCES orders(order_id) ON DELETE CASCADE,
    amount_paid    NUMERIC(12,2) NOT NULL DEFAULT 0,
    payment_method VARCHAR(50)   NOT NULL DEFAULT 'cash',
    payment_status VARCHAR(30)   NOT NULL DEFAULT 'pending',
    payment_date   TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX ix_payments_order_id ON payments (order_id);

-- ---------------------------------------------------------------------
-- revenues  (Payment 1 ---- 1 Revenue)
-- gross_revenue = amount_paid
-- tax_amount    = gross_revenue * 0.12
-- net_revenue   = gross_revenue - tax_amount
-- ---------------------------------------------------------------------
CREATE TABLE revenues (
    revenue_id    SERIAL PRIMARY KEY,
    payment_id    INTEGER       NOT NULL UNIQUE REFERENCES payments(payment_id) ON DELETE CASCADE,
    gross_revenue NUMERIC(12,2) NOT NULL DEFAULT 0,
    tax_amount    NUMERIC(12,2) NOT NULL DEFAULT 0,
    net_revenue   NUMERIC(12,2) NOT NULL DEFAULT 0,
    revenue_date  DATE          NOT NULL
);
CREATE INDEX ix_revenues_payment_id   ON revenues (payment_id);
CREATE INDEX ix_revenues_revenue_date ON revenues (revenue_date);

-- =====================================================================
-- Helpful reporting views (optional)
-- =====================================================================
CREATE OR REPLACE VIEW v_daily_revenue AS
SELECT revenue_date AS date,
       SUM(gross_revenue) AS gross_revenue,
       SUM(tax_amount)    AS tax_amount,
       SUM(net_revenue)   AS net_revenue,
       COUNT(*)           AS payment_count
FROM revenues
GROUP BY revenue_date
ORDER BY revenue_date;

CREATE OR REPLACE VIEW v_monthly_revenue AS
SELECT EXTRACT(YEAR FROM revenue_date)::INT  AS year,
       EXTRACT(MONTH FROM revenue_date)::INT AS month,
       SUM(gross_revenue) AS gross_revenue,
       SUM(tax_amount)    AS tax_amount,
       SUM(net_revenue)   AS net_revenue,
       COUNT(*)           AS payment_count
FROM revenues
GROUP BY 1, 2
ORDER BY 1, 2;
