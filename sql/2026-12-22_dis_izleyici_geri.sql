-- 2026-12-22_dis_izleyici.sql geri alma. Dış izleyici hesapları silinmez, erişimsiz kalır (rol boşaltılır).
set local search_path = public;
set local lock_timeout = '3s';

update public.profiles set roles = '{}' where 'dis_kalite' = any(roles);

drop policy if exists dis_izleyici_yok on public.q_trainings;
drop policy if exists dis_izleyici_yok on public.user_prefs;
drop policy if exists dis_izleyici_yok on public.support_notifications;
drop policy if exists dis_izleyici_yok on public.expense_reports;
drop policy if exists dis_izleyici_yok on public.fx_rates;
drop policy if exists dis_izleyici_yok on storage.objects;
drop function if exists public.kys_dis_belgeler();
drop function if exists public._kys_dis_gorur(jsonb, text);
drop function if exists public.is_dis_izleyici();

create or replace function public.app_roles() returns text[] language sql stable security definer set search_path to 'public' as $function$
  select coalesce((select roles from profiles where id = auth.uid() and public.email_allowed(email)), '{}'::text[]) $function$;

alter table public.profiles drop constraint if exists profiles_dis_tek_rol;
alter table public.profiles drop constraint profiles_roles_check;
alter table public.profiles add constraint profiles_roles_check check (roles <@ array['viewer','sales','production','orders','support','purchasing','stock','muhasebe','kalite','admin','personel']);
alter table public.profiles drop column if exists kys_project_id;
