DELETE FROM notifications WHERE kind IN ('order', 'sale');
ALTER TABLE notifications DROP COLUMN order_id;
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'follow', 'like', 'comment', 'reply', 'mention', 'quote',
  'join_request', 'join_approved', 'community', 'strike', 'system',
  'product_question', 'product_reply', 'product'));
DROP TABLE payouts;
DROP TABLE order_events;
DROP TABLE orders;
ALTER TABLE stores DROP COLUMN delivery_mode, DROP COLUMN fee_lagos_kobo, DROP COLUMN fee_other_kobo,
  DROP COLUMN pickup_available, DROP COLUMN pickup_note, DROP COLUMN payout_bank_code, DROP COLUMN payout_bank_name,
  DROP COLUMN payout_account_number, DROP COLUMN payout_account_name, DROP COLUMN fee_bps, DROP COLUMN founding_until;
