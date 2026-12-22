-- Uygunsuzluk: MRB karar türü (hurda / tamir / ...) ve kapanışta 5 Neden ya da Balık kılçığı şartı.
-- Var olan kayıtlar değişmez; şart yalnız kayıt "kapali" durumuna GEÇERKEN aranır (önceden kapanmış kayıt düzenlenebilir).
-- Geri alma: 2026-12-22_ncr_karar_kok_neden_geri.sql. Sıra: önce bu dosya, sonra app.js.
alter table public.ncr add column if not exists mrb_type text;
alter table public.ncr drop constraint if exists ncr_mrb_type_check;
alter table public.ncr add constraint ncr_mrb_type_check check (mrb_type in ('yeniden_isleme','tamir','sartli_kabul','iade','hurda'));

create or replace function public.ncr_rca_check_trg() returns trigger
language plpgsql set search_path to 'public' as $function$
begin
  if new.status = 'kapali' and (tg_op = 'INSERT' or old.status is distinct from 'kapali')
     and (coalesce(new.rca_method, '') not in ('5 Neden', 'Balık kılçığı') or nullif(trim(new.rca_text), '') is null) then
    raise exception 'Kapatmak için kök neden analizi gerekli: 5 Neden ya da Balık kılçığı doldurulmalı.'; end if;
  return new;
end $function$;
drop trigger if exists ncr_rca_check on public.ncr;
create trigger ncr_rca_check before insert or update on public.ncr for each row execute function public.ncr_rca_check_trg();
