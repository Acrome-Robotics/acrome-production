-- 1) Kalite kayıtlarında silme yerine "iptal + gerekçe": iptali Kalite + Yönetici yapar (q_cancel), kalıcı silme yalnız Yönetici.
-- 2) Tedarikçi kartında tedarik türü: alt yüklenici / mal / hizmet / online alım.
-- Geri alma: 2026-12-22_kalite_iptal_tedarik_turu_geri.sql. Sıra: önce bu dosya, sonra app.js.

-- ---- 1) iptal alanları
alter table public.ncr         add column if not exists cancel_reason text check (length(cancel_reason) <= 500), add column if not exists cancelled_at timestamptz, add column if not exists cancelled_by_name text;
alter table public.kys_records add column if not exists cancel_reason text check (length(cancel_reason) <= 500), add column if not exists cancelled_at timestamptz, add column if not exists cancelled_by_name text;
alter table public.q_devices   add column if not exists cancel_reason text check (length(cancel_reason) <= 500), add column if not exists cancelled_at timestamptz, add column if not exists cancelled_by_name text;
alter table public.q_trainings add column if not exists cancel_reason text check (length(cancel_reason) <= 500), add column if not exists cancelled_at timestamptz, add column if not exists cancelled_by_name text;
alter table public.kys_records drop constraint if exists kys_records_status_check;
alter table public.kys_records add constraint kys_records_status_check check (status in ('Açık', 'İncelemede', 'Kapandı', 'İptal'));

-- Tek giriş noktası: gerekçe zorunlu; kaydın kendi durumu da "iptal"e çekilir. Yürürlükteki proje belgesi (kind doc) iptal edilmez, revizyonla değişir.
create or replace function public.q_cancel(p_table text, p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare r text := trim(coalesce(p_reason, '')); me text := public._q_me(); d text := to_char(now() at time zone 'Europe/Istanbul', 'YYYY-MM-DD'); n int;
begin
  if not public.q_admin() then raise exception 'Kayıt iptalini Kalite ya da Yönetici yapar.'; end if;
  if length(r) < 5 then raise exception 'İptal gerekçesi yazılmalı.'; end if;
  if p_table = 'ncr' then
    update public.ncr set status = 'iptal', cancel_reason = r, cancelled_at = now(), cancelled_by_name = me where id = p_id and status not in ('kapali', 'iptal');
  elsif p_table = 'q_devices' then
    update public.q_devices set status = 'kullanim_disi', cancel_reason = r, cancelled_at = now(), cancelled_by_name = me where id = p_id and not (status = 'kullanim_disi' and cancelled_at is not null);
  elsif p_table = 'q_trainings' then
    update public.q_trainings set status = 'iptal', cancel_reason = r, cancelled_at = now(), cancelled_by_name = me where id = p_id and status not in ('tamamlandi', 'iptal');
  elsif p_table = 'kys_records' then
    update public.kys_records set cancel_reason = r, cancelled_at = now(), cancelled_by_name = me,
      status = case when kind = 'form' then 'İptal' else status end,
      data = case when kind = 'row' and code = 'ACR-LS-RK-01' then jsonb_set(jsonb_set(data, '{row,11}', '"İptal"'), '{closed}', to_jsonb(d))
                  when kind = 'row' and code = 'ACR-LS-RK-02' then jsonb_set(data, '{row,12}', '"İptal"')
                  when kind = 'row' and code in ('ACR-LS-RK-03', 'ACR-LS-RK-04') then data || jsonb_build_object('st', 'İptal', 'closed', d)
                  else data end
      where id = p_id and kind <> 'doc' and cancelled_at is null;
  else raise exception 'Bilinmeyen kayıt türü.'; end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Kayıt iptal edilemedi: bulunamadı, zaten iptal ya da kapanmış.'; end if;
end $function$;
revoke all on function public.q_cancel(text, bigint, text) from public, anon;
grant execute on function public.q_cancel(text, bigint, text) to authenticated;

-- kalıcı silme yalnız Yönetici (kendi eğitim talebini geri çekme aynı kalır)
drop policy if exists kys_records_del on public.kys_records;
create policy kys_records_del on public.kys_records for delete to authenticated using ((select public.has_role(array['admin'])));
drop policy if exists q_devices_del on public.q_devices;
create policy q_devices_del on public.q_devices for delete to authenticated using ((select public.has_role(array['admin'])));
drop policy if exists q_kpis_del on public.q_kpis;
create policy q_kpis_del on public.q_kpis for delete to authenticated using ((select public.has_role(array['admin'])));
drop policy if exists q_kpi_values_del on public.q_kpi_values;
create policy q_kpi_values_del on public.q_kpi_values for delete to authenticated using ((select public.has_role(array['admin'])));
drop policy if exists q_trainings_del on public.q_trainings;
create policy q_trainings_del on public.q_trainings for delete to authenticated using ((select public.has_role(array['admin'])) or (status = 'talep' and requested_by = (select auth.uid())));

-- ---- 2) tedarik türü
alter table public.suppliers add column if not exists sup_type text;
alter table public.suppliers drop constraint if exists suppliers_sup_type_check;
alter table public.suppliers add constraint suppliers_sup_type_check check (sup_type in ('alt_yuklenici', 'mal', 'hizmet', 'online'));
-- "Pazar yeri & genel alışveriş" grubu online alımdır; diğerleri kartta elle seçilir
update public.suppliers set sup_type = 'online' where grp = 'pazar' and sup_type is null;
