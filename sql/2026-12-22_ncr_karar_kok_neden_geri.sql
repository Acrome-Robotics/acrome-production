-- 2026-12-22_ncr_karar_kok_neden.sql geri alma. Önce eski app.js yayına alınır (yeni ekran mrb_type sütununu yazar).
-- Dikkat: mrb_type sütunundaki seçimler silinir; gerekiyorsa önce yedekle.
drop trigger if exists ncr_rca_check on public.ncr;
drop function if exists public.ncr_rca_check_trg();
alter table public.ncr drop column if exists mrb_type;
