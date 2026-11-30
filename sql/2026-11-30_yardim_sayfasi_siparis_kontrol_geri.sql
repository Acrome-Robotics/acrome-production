-- Geri alma: yardım sayfası (acrome.com/support) sipariş kontrolünü kaldırır.
-- Bundan sonra yardım sayfası yalnız kendi listesindeki sipariş numaralarını kabul eder; ERP verisine dokunmaz.
drop function if exists public.support_check_order(text, text);
drop schema if exists support_link cascade;
