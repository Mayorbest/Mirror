ALTER TABLE stores DROP COLUMN rating_sum, DROP COLUMN rating_count;
ALTER TABLE products DROP COLUMN rating_sum, DROP COLUMN rating_count;
DROP TABLE product_reviews;
DROP TABLE password_resets;
