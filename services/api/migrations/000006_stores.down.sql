DELETE FROM reports WHERE target_type IN ('product', 'product_comment');
ALTER TABLE reports DROP CONSTRAINT reports_target_type_check;
ALTER TABLE reports ADD CONSTRAINT reports_target_type_check CHECK (target_type IN ('post', 'comment', 'user'));

DELETE FROM notifications WHERE kind IN ('product_question', 'product_reply', 'product');
ALTER TABLE notifications DROP COLUMN product_id;
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'follow', 'like', 'comment', 'reply', 'mention', 'quote',
  'join_request', 'join_approved', 'community', 'strike', 'system'));

DROP TABLE product_comments;
DROP TABLE product_saves;
DROP TABLE products;
DROP TABLE stores;
DROP FUNCTION product_comments_count();
DROP FUNCTION product_saves_count();
DROP FUNCTION products_store_count();
