-- 2026-12-22_kalite_iptal_tedarik_turu.sql geri alma. Önce eski app.js yayına alınır.
-- İptal gerekçeleri ve tedarik türü sütunları silinmez (veri kaybolmasın); yalnız yetkiler ve işlev eski haline döner.
-- İptal edilmiş form kaydı varsa durum denetimi eski haline döndürülemez; o kayıtlar "Kapandı" yapılır.
drop function if exists public.q_cancel(text, bigint, text);
update public.kys_records set status = 'Kapandı' where status = 'İptal';
alter table public.kys_records drop constraint if exists kys_records_status_check;
alter table public.kys_records add constraint kys_records_status_check check (status in ('Açık', 'İncelemede', 'Kapandı'));
drop policy if exists kys_records_del on public.kys_records;
create policy kys_records_del on public.kys_records for delete to authenticated using ((select public.q_admin()));
drop policy if exists q_devices_del on public.q_devices;
create policy q_devices_del on public.q_devices for delete to authenticated using ((select public.q_admin()));
drop policy if exists q_kpis_del on public.q_kpis;
create policy q_kpis_del on public.q_kpis for delete to authenticated using ((select public.q_admin()));
drop policy if exists q_kpi_values_del on public.q_kpi_values;
create policy q_kpi_values_del on public.q_kpi_values for delete to authenticated using ((select public.q_admin()));
drop policy if exists q_trainings_del on public.q_trainings;
create policy q_trainings_del on public.q_trainings for delete to authenticated using ((select public.q_admin()) or (status = 'talep' and requested_by = (select auth.uid())));
