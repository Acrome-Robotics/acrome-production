-- Dış izleyici rolü (dis_kalite): Acrome dışından bir kalite yetkilisi yalnız kalite belgelerini okur, hiçbir şey yazamaz.
-- 1) app_roles() bu rolde BOŞ döner: rol isteyen her kural ve fonksiyon (ileride eklenecekler dahil) kişiyi rolsüz sayar.
-- 2) Rol istemeyen birkaç kural (yalnız oturum arayanlar) kısıtlayıcı kuralla ayrıca kapatılır.
-- 3) Belgeler yalnız kys_dis_belgeler() ile, süzülmüş gelir; kys_* tablolarına erişim verilmez.
--    Görünen: genel doküman ve boş form şablonları + kişiye tanımlı projenin (profiles.kys_project_id) yayınlanmış belgeleri ve form kayıtları.
--    Görünmeyen: şirket geneli kayıt / liste ve raporlar, diğer projeler, iptal edilen form kayıtları, taslaklar, eski revizyonlar, süreç özetleri, uygulama notları.
-- Mevcut okuma kurallarına dokunulmaz (2026-12-22_okuma_kurali_hiz*.sql ile çakışmaz). Geri alma: 2026-12-22_dis_izleyici_geri.sql
-- Önce 2026-12-22_kalite_iptal_tedarik_turu.sql uygulanmış olmalı (cancelled_at).
-- Hesap: adres signup_exceptions'a eklenir, kişi kayıt olur (erişimsiz başlar), yönetici rolü ve projeyi verir. İstisna silinince erişim kesilir.
set local search_path = public;
set local lock_timeout = '3s';

do $$ begin
  if (select regexp_replace(prosrc, '\s+', ' ', 'g') from pg_proc where oid = 'public.app_roles()'::regprocedure)
     is distinct from ' select coalesce((select roles from profiles where id = auth.uid() and public.email_allowed(email)), ''{}''::text[]) ' then
    raise exception 'app_roles() bu dosya yazıldıktan sonra değişmiş; dosya güncellenmeli';
  end if;
end $$;

alter table public.profiles add column if not exists kys_project_id bigint references public.kys_projects(id) on delete set null;
alter table public.profiles drop constraint profiles_roles_check;
alter table public.profiles add constraint profiles_roles_check check (roles <@ array['viewer','sales','production','orders','support','purchasing','stock','muhasebe','kalite','admin','personel','dis_kalite']);
alter table public.profiles add constraint profiles_dis_tek_rol check (not ('dis_kalite' = any(roles)) or cardinality(roles) = 1);

create or replace function public.app_roles() returns text[] language sql stable security definer set search_path to 'public' as $function$
  select coalesce((select case when 'dis_kalite' = any(roles) then '{}'::text[] else roles end from profiles where id = auth.uid() and public.email_allowed(email)), '{}'::text[]) $function$;

create or replace function public.is_dis_izleyici() returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from profiles where id = auth.uid() and 'dis_kalite' = any(roles)) $function$;
revoke all on function public.is_dis_izleyici() from public, anon;
grant execute on function public.is_dis_izleyici() to authenticated;

create policy dis_izleyici_yok on public.q_trainings as restrictive for all to authenticated using (not (select public.is_dis_izleyici())) with check (not (select public.is_dis_izleyici()));
create policy dis_izleyici_yok on public.user_prefs as restrictive for all to authenticated using (not (select public.is_dis_izleyici())) with check (not (select public.is_dis_izleyici()));
create policy dis_izleyici_yok on public.support_notifications as restrictive for all to authenticated using (not (select public.is_dis_izleyici())) with check (not (select public.is_dis_izleyici()));
create policy dis_izleyici_yok on public.expense_reports as restrictive for all to authenticated using (not (select public.is_dis_izleyici())) with check (not (select public.is_dis_izleyici()));
create policy dis_izleyici_yok on public.fx_rates as restrictive for all to authenticated using (not (select public.is_dis_izleyici())) with check (not (select public.is_dis_izleyici()));
create policy dis_izleyici_yok on storage.objects as restrictive for all to authenticated using (not (select public.is_dis_izleyici())) with check (not (select public.is_dis_izleyici()));

-- izin listesi: yeni eklenen bir belge türü kendiliğinden görünmez
create or replace function public._kys_dis_gorur(i jsonb, p_code text) returns boolean language sql immutable set search_path to 'public' as $function$
  select coalesce(case when i->>'pk' is null then i->>'kind' in ('doc', 'form') else i->>'pk' = p_code end, false) $function$;
revoke all on function public._kys_dis_gorur(jsonb, text) from public, anon, authenticated;

-- Kalite / Yönetici çağırırsa rol önizlemesi için içerikte belgesi bulunan ilk proje gösterilir (zaten hepsini okuyabilirler)
create or replace function public.kys_dis_belgeler() returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare pid bigint; pc text; c public.kys_content; mods jsonb; ext jsonb;
begin
  if public.is_dis_izleyici() then
    select p.kys_project_id into pid from public.profiles p where p.id = auth.uid() and public.email_allowed(p.email);
  elsif public.q_admin() then
    select p.id into pid from public.kys_projects p where p.code in
      (select i->>'pk' from public.kys_content k, jsonb_array_elements(k.modules) m, jsonb_array_elements(m->'items') i) order by p.id limit 1;
  else
    raise exception 'Bu işlem için yetkiniz yok';
  end if;
  select code into pc from public.kys_projects where id = pid;
  if pc is null then raise exception 'Hesabınıza henüz proje tanımlanmamış; Acrome ile iletişime geçin'; end if;
  select * into c from public.kys_content where id = 1;

  select coalesce(jsonb_agg(x.m order by x.o), '[]'::jsonb) into mods from (
    select mm.o, jsonb_build_object('id', mm.m->'id', 'title', mm.m->'title', 'owner', mm.m->'owner', 'order', mm.m->'order', 'flow', mm.m->'flow',
      'items', coalesce((select jsonb_agg(ii.i - 'practice' order by ii.n) from jsonb_array_elements(mm.m->'items') with ordinality ii(i, n) where public._kys_dis_gorur(ii.i, pc)), '[]'::jsonb)) m
    from jsonb_array_elements(c.modules) with ordinality mm(m, o)) x;
  select coalesce(jsonb_agg((e.x - 'item') || jsonb_build_object('item', (e.x->'item') - 'practice') order by e.n), '[]'::jsonb) into ext
    from jsonb_array_elements(coalesce(c.extra, '[]'::jsonb)) with ordinality e(x, n) where public._kys_dis_gorur(e.x->'item', pc);

  return jsonb_build_object(
    'meta', jsonb_build_object('docNo', c.meta->'docNo', 'rev', c.meta->'rev', 'date', c.meta->'date', 'footer', c.meta->'footer',
      'projectFile', jsonb_build_object('chain', c.meta->'projectFile'->'chain')),
    'modules', mods, 'extra', ext,
    'project', (select jsonb_build_object('id', p.id, 'code', p.code, 'name', p.name, 'tag', p.tag, 'kind', p.kind, 'customer', p.customer, 'short', p.short, 'summary', p.summary,
        'status', p.status, 'start_date', p.start_date, 'end_date', p.end_date, 'manager', p.manager, 'quality_lead', p.quality_lead, 'facts', p.facts, 'tests', p.tests)
      from public.kys_projects p where p.id = pid),
    'records', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'code', r.code, 'record_no', r.record_no, 'label', r.label, 'status', r.status, 'project_id', r.project_id,
        'updated_at', r.updated_at, 'v', r.data->'v') order by r.id desc)
      from public.kys_records r where r.project_id = pid and r.kind = 'form' and r.cancelled_at is null and exists (
        select 1 from jsonb_array_elements(mods) m, jsonb_array_elements(m->'items') i where i->>'code' = r.code)), '[]'::jsonb));
end $function$;
revoke all on function public.kys_dis_belgeler() from public, anon;
grant execute on function public.kys_dis_belgeler() to authenticated;
