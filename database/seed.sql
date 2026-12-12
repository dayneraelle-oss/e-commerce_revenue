-- =====================================================================
-- E-Commerce Revenue System - Sample Seed Data
-- Run AFTER database/schema.sql
-- Login: username = admin  |  password = admin123
-- =====================================================================

-- ---------------------------------------------------------------------
-- Admin (password = admin123, hashed with pgcrypto bcrypt)
-- ---------------------------------------------------------------------
INSERT INTO admins (admin_id, username, email, password_hash, role)
VALUES (1, 'admin', 'admin@shop.com', crypt('admin123', gen_salt('bf')), 'admin');

-- ---------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------
INSERT INTO customers (customer_id, first_name, last_name, email, phone, address) VALUES
(1, 'Alice',  'Johnson', 'alice.johnson@example.com',  '555-0101', '101 Maple St, Springfield'),
(2, 'Bob',    'Smith',   'bob.smith@example.com',      '555-0102', '202 Oak Ave, Springfield'),
(3, 'Carol',  'Williams','carol.williams@example.com', '555-0103', '303 Pine Rd, Shelbyville'),
(4, 'David',  'Brown',   'david.brown@example.com',    '555-0104', '404 Cedar Blvd, Ogdenville'),
(5, 'Emma',   'Davis',   'emma.davis@example.com',     '555-0105', '505 Birch Ln, Capital City');

-- ---------------------------------------------------------------------
-- Categories
-- ---------------------------------------------------------------------
INSERT INTO categories (category_id, category_name, description) VALUES
(1, 'Electronics',      'Phones, audio, accessories and gadgets'),
(2, 'Clothing',         'Apparel and fashion for everyone'),
(3, 'Home & Kitchen',   'Cookware, utensils and home essentials'),
(4, 'Books',            'Fiction, non-fiction and bestsellers');

-- ---------------------------------------------------------------------
-- Products
-- ---------------------------------------------------------------------
INSERT INTO products (product_id, category_id, product_name, description, price, stock_quantity, status) VALUES
(1, 1, 'Wireless Headphones',   'Over-ear noise cancelling headphones', 89.99, 50,  'active'),
(2, 1, 'Smartphone Stand',      'Adjustable aluminum phone stand',      19.99, 120, 'active'),
(3, 1, 'Bluetooth Speaker',     'Portable waterproof speaker',          49.99, 35,  'active'),
(4, 2, 'Cotton T-Shirt',        '100% organic cotton crew neck',        24.99, 200, 'active'),
(5, 2, 'Denim Jeans',           'Classic fit stretch denim',            59.99, 80,  'active'),
(6, 3, 'Ceramic Coffee Mug',    '12oz microwave safe mug',              14.99, 150, 'active'),
(7, 3, 'Stainless Steel Pan',   'Non-stick 10-inch frying pan',         39.99, 60,  'active'),
(8, 4, 'Bestseller Novel',      'Award winning fiction paperback',      17.99, 100, 'active');

-- ---------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------
INSERT INTO orders (order_id, customer_id, order_date, total_amount, order_status) VALUES
(1,  1, '2026-01-15 10:00:00+00', 119.97, 'paid'),
(2,  2, '2026-02-10 11:30:00+00',  92.96, 'paid'),
(3,  3, '2026-03-05 09:15:00+00',  99.97, 'paid'),
(4,  4, '2026-04-20 14:45:00+00',  89.98, 'paid'),
(5,  5, '2026-05-12 16:00:00+00', 204.97, 'paid'),
(6,  1, '2026-06-18 12:10:00+00',  95.94, 'paid'),
(7,  2, '2026-07-22 13:25:00+00', 139.97, 'paid'),
(8,  3, '2026-08-14 10:40:00+00', 129.97, 'paid'),
(9,  4, '2026-09-30 15:05:00+00', 143.96, 'paid'),
(10, 5, '2026-12-01 09:00:00+00', 169.97, 'pending'),
(11, 2, '2026-11-11 11:11:00+00',  99.95, 'paid');

-- ---------------------------------------------------------------------
-- Order Items (subtotal = quantity * unit_price)
-- ---------------------------------------------------------------------
INSERT INTO order_items (order_id, product_id, quantity, unit_price, subtotal) VALUES
(1,  1, 1, 89.99,  89.99),
(1,  6, 2, 14.99,  29.98),
(2,  4, 3, 24.99,  74.97),
(2,  8, 1, 17.99,  17.99),
(3,  2, 2, 19.99,  39.98),
(3,  5, 1, 59.99,  59.99),
(4,  3, 1, 49.99,  49.99),
(4,  7, 1, 39.99,  39.99),
(5,  1, 2, 89.99, 179.98),
(5,  4, 1, 24.99,  24.99),
(6,  6, 4, 14.99,  59.96),
(6,  8, 2, 17.99,  35.98),
(7,  5, 2, 59.99, 119.98),
(7,  2, 1, 19.99,  19.99),
(8,  7, 2, 39.99,  79.98),
(8,  3, 1, 49.99,  49.99),
(9,  1, 1, 89.99,  89.99),
(9,  8, 3, 17.99,  53.97),
(10, 1, 1, 89.99,  89.99),
(10, 7, 2, 39.99,  79.98),
(11, 2, 5, 19.99,  99.95);

-- ---------------------------------------------------------------------
-- Payments (Order 1 ---- 1 Payment)
-- ---------------------------------------------------------------------
INSERT INTO payments (payment_id, order_id, amount_paid, payment_method, payment_status, payment_date) VALUES
(1,  1,  119.97, 'credit_card', 'completed', '2026-01-15 10:05:00+00'),
(2,  2,   92.96, 'paypal',      'completed', '2026-02-10 11:35:00+00'),
(3,  3,   99.97, 'credit_card', 'completed', '2026-03-05 09:20:00+00'),
(4,  4,   89.98, 'debit_card',  'completed', '2026-04-20 14:50:00+00'),
(5,  5,  204.97, 'credit_card', 'completed', '2026-05-12 16:05:00+00'),
(6,  6,   95.94, 'cash',        'completed', '2026-06-18 12:15:00+00'),
(7,  7,  139.97, 'paypal',      'completed', '2026-07-22 13:30:00+00'),
(8,  8,  129.97, 'credit_card', 'completed', '2026-08-14 10:45:00+00'),
(9,  9,  143.96, 'debit_card',  'completed', '2026-09-30 15:10:00+00'),
(10, 10, 169.97, 'credit_card', 'pending',   '2026-12-01 09:00:00+00'),
(11, 11,  99.95, 'cash',        'completed', '2026-11-11 11:15:00+00');

-- ---------------------------------------------------------------------
-- Revenues (only completed payments)
-- gross = amount_paid, tax = gross * 0.12, net = gross - tax
-- ---------------------------------------------------------------------
INSERT INTO revenues (revenue_id, payment_id, gross_revenue, tax_amount, net_revenue, revenue_date) VALUES
(1,  1,  119.97, 14.40, 105.57, '2026-01-15'),
(2,  2,   92.96, 11.16,  81.80, '2026-02-10'),
(3,  3,   99.97, 12.00,  87.97, '2026-03-05'),
(4,  4,   89.98, 10.80,  79.18, '2026-04-20'),
(5,  5,  204.97, 24.60, 180.37, '2026-05-12'),
(6,  6,   95.94, 11.51,  84.43, '2026-06-18'),
(7,  7,  139.97, 16.80, 123.17, '2026-07-22'),
(8,  8,  129.97, 15.60, 114.37, '2026-08-14'),
(9,  9,  143.96, 17.28, 126.68, '2026-09-30'),
(10, 11,  99.95, 11.99,  87.96, '2026-11-11');

-- ---------------------------------------------------------------------
-- Reset sequences to max ids so future inserts do not collide
-- ---------------------------------------------------------------------
SELECT setval('admins_admin_id_seq',        (SELECT MAX(admin_id)        FROM admins));
SELECT setval('customers_customer_id_seq',  (SELECT MAX(customer_id)     FROM customers));
SELECT setval('categories_category_id_seq', (SELECT MAX(category_id)     FROM categories));
SELECT setval('products_product_id_seq',    (SELECT MAX(product_id)      FROM products));
SELECT setval('orders_order_id_seq',        (SELECT MAX(order_id)        FROM orders));
SELECT setval('order_items_order_item_id_seq', (SELECT MAX(order_item_id) FROM order_items));
SELECT setval('payments_payment_id_seq',    (SELECT MAX(payment_id)      FROM payments));
SELECT setval('revenues_revenue_id_seq',    (SELECT MAX(revenue_id)      FROM revenues));
