DELETE FROM notifications WHERE kind = 'welcome';
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'follow', 'like', 'comment', 'reply', 'mention', 'quote', 'join_request', 'join_approved', 'community', 'strike', 'system', 'product_question', 'product_reply', 'product', 'order', 'sale'));
