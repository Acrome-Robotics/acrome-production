-- Geri alma: 2026-12-22_okuma_kurali_hiz.sql öncesindeki 33 okuma kuralını birebir geri getirir.
set local search_path = public;
set local lock_timeout = '3s';   -- meşgul tabloda beklemesin; takılırsa hiçbir şey değişmez, yeniden denenir

alter policy bom_lines_read on public.bom_lines using (public.can_read_app());
alter policy boms_read on public.boms using (public.can_read_app());
alter policy motor_tests_read on public.motor_tests using (public.can_read_app());
alter policy pcb_boards_read on public.pcb_boards using (public.can_read_app());
alter policy pcb_log_read on public.pcb_log using (public.can_read_app());
alter policy pcb_versions_read on public.pcb_versions using (public.can_read_app());
alter policy purchases_read on public.purchases using (public.can_read_app());
alter policy sii_read on public.stock_item_images using (public.can_read_app());
alter policy stock_items_read on public.stock_items using (public.can_read_app());
alter policy stock_moves_read on public.stock_moves using (public.can_read_app());
alter policy suppliers_read on public.suppliers using (public.can_read_app());
alter policy ss_read on public.support_settings using (public.can_read_app());
alter policy sss_read on public.support_sync_state using (public.can_read_app());
alter policy att_days_read on public.att_days using (public.can_attend());
alter policy att_people_read on public.att_people using (public.can_attend());
alter policy att_wn_read on public.att_week_notes using (public.can_attend());
alter policy dg_read on public.daily_goals using (public.can_attend());
alter policy dn_read on public.daily_notes using (public.can_attend());
alter policy read_all on public.countries using (public.has_role(array['viewer','sales','production','orders','support','purchasing','stock','admin']));
alter policy read_all on public.customers using (public.has_role(array['viewer','sales','production','orders','support','purchasing','stock','admin']));
alter policy read_all on public.deal_items using (public.has_role(array['viewer','sales','production','orders','support','purchasing','stock','admin']));
alter policy read_issues on public.import_issues using (public.has_role(array['viewer','sales','production','orders','support','purchasing','stock','admin']));
alter policy read_all on public.products using (public.has_role(array['viewer','sales','production','orders','support','purchasing','stock','admin']));
alter policy rma_read on public.rma using (public.has_role(array['viewer','sales','production','orders','support','purchasing','stock','admin']));
alter policy rmac_read on public.rma_costs using (public.has_role(array['viewer','sales','production','orders','support','purchasing','stock','admin']));
alter policy rmae_read on public.rma_events using (public.has_role(array['viewer','sales','production','orders','support','purchasing','stock','admin']));
alter policy sds_read on public.support_deal_suggestions using (public.has_role(array['viewer','sales','production','orders','support','purchasing','stock','admin']));
alter policy sup_e_read on public.support_events using (public.has_role(array['viewer','sales','production','orders','support','purchasing','stock','admin']));
alter policy sup_m_read on public.support_messages using (public.has_role(array['viewer','sales','production','orders','support','purchasing','stock','admin']));
alter policy sup_t_read on public.support_tickets using (public.has_role(array['viewer','sales','production','orders','support','purchasing','stock','admin']));
alter policy read_all on public.deals using (public.has_role(array['viewer','sales','production','orders','support','purchasing','stock','admin']) and (deleted_at is null or public.has_role(array['sales','admin'])));
alter policy own_profile on public.profiles using (id = (select auth.uid()) or public.has_role(array['admin']));
alter policy audit_read on public.audit_log using (case table_name
    when 'purchases' then public.can_read_app()
    when 'stock_items' then public.can_read_app()
    when 'daily_notes' then public.can_attend()
    when 'expense_reports' then (public.has_role(array['muhasebe','admin']) or exists (select 1 from public.expense_reports x where x.id = audit_log.row_id::bigint and x.user_id = (select auth.uid())))
    when 'ncr' then public.q_read()
    when 'q_devices' then public.q_read()
    when 'q_kpis' then public.q_read()
    when 'q_kpi_values' then public.q_read()
    when 'q_trainings' then public.q_read()
    when 'q_training_costs' then public.has_role(array['muhasebe','admin','sales'])
    when 'kys_records' then public.q_admin()
    when 'deal_payments' then public.has_role(array['sales','muhasebe','admin'])
    else public.has_role(array['viewer','sales','production','orders','support','purchasing','stock','admin'])
  end);

do $$ begin
  if (select md5(string_agg(tablename||'|'||policyname||'|'||qual, E'\n' order by tablename collate "C", policyname collate "C"))
    from pg_policies where schemaname = 'public' and cmd = 'SELECT'
     and (tablename, policyname) in (('bom_lines','bom_lines_read'), ('boms','boms_read'), ('motor_tests','motor_tests_read'), ('pcb_boards','pcb_boards_read'), ('pcb_log','pcb_log_read'), ('pcb_versions','pcb_versions_read'), ('purchases','purchases_read'), ('stock_item_images','sii_read'), ('stock_items','stock_items_read'), ('stock_moves','stock_moves_read'), ('suppliers','suppliers_read'), ('support_settings','ss_read'), ('support_sync_state','sss_read'), ('att_days','att_days_read'), ('att_people','att_people_read'), ('att_week_notes','att_wn_read'), ('daily_goals','dg_read'), ('daily_notes','dn_read'), ('countries','read_all'), ('customers','read_all'), ('deal_items','read_all'), ('import_issues','read_issues'), ('products','read_all'), ('rma','rma_read'), ('rma_costs','rmac_read'), ('rma_events','rmae_read'), ('support_deal_suggestions','sds_read'), ('support_events','sup_e_read'), ('support_messages','sup_m_read'), ('support_tickets','sup_t_read'), ('deals','read_all'), ('profiles','own_profile'), ('audit_log','audit_read'))) is distinct from 'e19ed243d79a6e52e2dc6576222153d7' then
    raise exception 'Geri alınan kurallar eskisiyle birebir aynı değil';
  end if;
end $$;
