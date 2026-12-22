-- Geri bildirim tablosu istekleri: siparişe PO, eğitime sertifika dosyası (kapalı 'belge' deposu + record_files) ve tedarikçide seçmeli belge etiketi.
-- Geri bildirim tablosunun adresi support_settings 'feedback_url' anahtarındadır (depoya yazılmaz).
-- Geri alma: 2026-12-23_geri_bildirim_istekleri_geri.sql. Sıra: önce bu dosya, sonra app.js.

-- ---- 1) dosyalar
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('belge', 'belge', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp','image/heic'])
on conflict (id) do nothing;

create table if not exists public.record_files (
  id bigint generated always as identity primary key,
  deal_id bigint references public.deals(id) on delete cascade,
  training_id bigint references public.q_trainings(id) on delete cascade,
  kind text not null check (kind in ('po', 'sertifika', 'diger')),
  path text not null unique,
  name text,
  size_bytes bigint,
  uploaded_by uuid default auth.uid() references public.profiles(id) on delete set null,
  uploaded_by_name text,
  created_at timestamptz not null default now(),
  check ((deal_id is not null) <> (training_id is not null))
);
create index if not exists record_files_deal on public.record_files(deal_id);
create index if not exists record_files_training on public.record_files(training_id);

-- yol: d/<sipariş id>/dosya (Satış, Sipariş, Yönetici yükler; Muhasebe de görür) · e/<eğitim id>/dosya (kişinin kendisi, Kalite, Yönetici)
create or replace function public.record_file_ok(p_path text, p_write boolean) returns boolean
language sql stable security definer set search_path to 'public' as $function$
  select case split_part(p_path, '/', 1)
    when 'd' then public.has_role(case when p_write then array['sales','orders','admin'] else array['sales','orders','muhasebe','admin'] end)
                  and exists (select 1 from public.deals x where x.id::text = split_part(p_path, '/', 2))
    when 'e' then exists (select 1 from public.q_trainings x where x.id::text = split_part(p_path, '/', 2)
                  and (public.q_admin() or x.person_id = auth.uid()))
    else false end $function$;
revoke all on function public.record_file_ok(text, boolean) from public, anon;
grant execute on function public.record_file_ok(text, boolean) to authenticated;

create or replace function public.record_file_trg() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
begin
  new.uploaded_by := auth.uid(); new.uploaded_by_name := public._q_me(); new.created_at := now();
  new.name := left(coalesce(nullif(trim(new.name), ''), split_part(new.path, '/', 3)), 200);
  if new.path !~ ('^' || case when new.deal_id is not null then 'd/' || new.deal_id else 'e/' || new.training_id end || '/[^/]+$') then raise exception 'Geçersiz dosya yolu'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'belge' and o.name = new.path) then raise exception 'Dosya bulunamadı, tekrar yükleyin'; end if;
  return new;
end $function$;
drop trigger if exists record_file_bi on public.record_files;
create trigger record_file_bi before insert on public.record_files for each row execute function public.record_file_trg();

alter table public.record_files enable row level security;
revoke all on public.record_files from anon;
grant select, insert, delete on public.record_files to authenticated;
drop policy if exists record_files_read on public.record_files;
create policy record_files_read on public.record_files for select to authenticated using ((select public.record_file_ok(record_files.path, false)));
drop policy if exists record_files_ins on public.record_files;
create policy record_files_ins on public.record_files for insert to authenticated with check ((select public.record_file_ok(record_files.path, true)));
-- eğitim sertifikası kalite kaydıdır: yalnız Yönetici siler; PO dosyasını yükleyen de silebilir
drop policy if exists record_files_del on public.record_files;
create policy record_files_del on public.record_files for delete to authenticated
  using ((select public.has_role(array['admin'])) or (deal_id is not null and uploaded_by = (select auth.uid())));

drop policy if exists belge_read on storage.objects;
create policy belge_read on storage.objects for select to authenticated using (bucket_id = 'belge' and (select public.record_file_ok(objects.name, false)));
drop policy if exists belge_upload on storage.objects;
create policy belge_upload on storage.objects for insert to authenticated with check (bucket_id = 'belge' and (select public.record_file_ok(objects.name, true)));
-- yükleyen kendi dosyasını ancak kaydı yoksa (yarım kalan yükleme) ya da PO ise silebilir
drop policy if exists belge_delete on storage.objects;
create policy belge_delete on storage.objects for delete to authenticated using (bucket_id = 'belge' and ((select public.has_role(array['admin']))
  or (owner_id = (select auth.uid())::text and (name like 'd/%' or not exists (select 1 from public.record_files f where f.path = objects.name)))));

-- ---- 2) tedarikçi belge etiketleri (süzgeç için); ayrıntı eskisi gibi "certs" metninde
alter table public.suppliers add column if not exists cert_tags text[] not null default '{}';
alter table public.suppliers drop constraint if exists suppliers_cert_tags_check;
alter table public.suppliers add constraint suppliers_cert_tags_check check (cert_tags <@ array['9001','14001','AS9100','AS9102','CoC']);
update public.suppliers set cert_tags = array_remove(array[case when certs ~* 'ISO 9001' then '9001' end, case when certs ~* 'ISO 14001' then '14001' end], null)
 where cert_tags = '{}' and certs ~* 'ISO (9001|14001)';
