-- Qualquer perfil do CRM pode cadastrar, editar e remover respostas rápidas.

begin;

drop policy if exists message_templates_write on crm.message_templates;

create policy message_templates_write on crm.message_templates
  for all to authenticated
  using (crm.is_member())
  with check (crm.is_member());

commit;
