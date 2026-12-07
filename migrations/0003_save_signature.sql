-- D1 Save Signature Schema for 青云问道录（第 9 步）
-- 存档签名列：服务端保存时签发 HMAC-SHA256 签名并存于此，下次保存时验签。
-- 注意：SQLite 不支持 ADD COLUMN IF NOT EXISTS，本文件只应执行一次。
-- 若重复执行报 "duplicate column name" 错误，即表示列已存在，无需处理。
ALTER TABLE accounts ADD COLUMN save_signature TEXT;
ALTER TABLE accounts ADD COLUMN legacy_unsigned_save_accepted INTEGER NOT NULL DEFAULT 0;
