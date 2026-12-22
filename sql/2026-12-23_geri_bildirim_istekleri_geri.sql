-- 2026-12-23_geri_bildirim_istekleri.sql geri alma. Önce eski app.js yayına alınır.
-- Yüklenen dosyalar ve kayıtları silinmez (veri kaybolmasın): yalnız yeni yükleme ve erişim kapanır. Etiket sütunu da durur.
drop policy if exists belge_upload on storage.objects;
drop policy if exists belge_read on storage.objects;
drop policy if exists belge_delete on storage.objects;
drop policy if exists record_files_ins on public.record_files;
drop policy if exists record_files_read on public.record_files;
drop policy if exists record_files_del on public.record_files;
delete from public.support_settings where key = 'feedback_url';
