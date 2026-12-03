-- INSERT ... RETURNING em crm.leads avaliava crm.can_view_flavia_sales_lead(id),
-- função STABLE que relê a tabela e não enxerga a linha nova. Vendedor autenticado
-- com owner_id = auth.uid() levava "new row violates row-level security policy".
-- A cláusula extra usa as colunas da linha (válida no RETURNING) sem ampliar a
-- carteira: Flávia continua limitada aos DDDs de RJ/MG.

begin;

drop policy if exists leads_select_by_seller on crm.leads;

create policy leads_select_by_seller on crm.leads
  for select to authenticated
  using (
    crm.can_view_flavia_sales_lead(id)
    or (
      (select crm.is_member())
      and owner_id = (select auth.uid())
      and (
        (select crm.current_role()) in ('admin'::crm.user_role, 'gestao'::crm.user_role)
        or not crm.is_flavia_profile((select auth.uid()))
        or crm.is_rj_or_mg_phone(phone_e164)
      )
    )
  );

commit;
