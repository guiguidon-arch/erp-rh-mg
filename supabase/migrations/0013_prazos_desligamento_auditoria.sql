-- Prazos de RH (experiência, férias), desligamento, envio à contabilidade e auditoria
-- Execute no Supabase: Dashboard > SQL Editor > New query > colar > Run

-- ============================================================
-- 1. Contrato de experiência (45 dias, prorrogável por mais 45)
-- ============================================================
alter table funcionarios
  add column experiencia_prorrogada boolean not null default false,
  add column experiencia_efetivado_em date;

-- ============================================================
-- 2. Desligamento
-- ============================================================
alter table funcionarios
  add column desligamento_data date,
  add column desligamento_tipo text
    check (desligamento_tipo in ('pedido', 'sem_justa_causa', 'justa_causa', 'termino_experiencia', 'acordo')),
  add column desligamento_aviso text
    check (desligamento_aviso in ('trabalhado', 'indenizado', 'dispensado')),
  add column desligamento_verbas_pagas_em date,
  add column desligamento_aso_ok boolean not null default false,
  add column desligamento_observacao text;

-- ============================================================
-- 3. Envio à contabilidade (admissão e desligamento)
-- ============================================================
alter table funcionarios
  add column enviado_contabilidade_em timestamptz,
  add column desligamento_enviado_contabilidade_em timestamptz;

-- ============================================================
-- 4. Férias gozadas/registradas
-- periodo_aquisitivo_inicio = início do período aquisitivo a que as férias se referem
-- data_inicio pode ficar vazia para marcar um período antigo como já quitado
-- ============================================================
create table ferias_funcionario (
  id uuid primary key default gen_random_uuid(),
  funcionario_id uuid not null references funcionarios(id) on delete cascade,
  periodo_aquisitivo_inicio date not null,
  data_inicio date,
  dias integer not null check (dias between 1 and 30),
  observacao text,
  created_at timestamptz not null default now()
);

create index ferias_funcionario_funcionario_idx on ferias_funcionario (funcionario_id);

alter table ferias_funcionario enable row level security;

create policy "Usuários autenticados podem ver férias"
  on ferias_funcionario for select
  to authenticated
  using (true);

create policy "Usuários autenticados podem gerenciar férias"
  on ferias_funcionario for all
  to authenticated
  using (true)
  with check (true);

-- ============================================================
-- 5. Auditoria: quem viu / alterou dados sensíveis (LGPD)
-- Ninguém pode alterar ou apagar registros desta tabela pelo app.
-- ============================================================
create table auditoria (
  id bigint generated always as identity primary key,
  quando timestamptz not null default now(),
  usuario_id uuid default auth.uid(),
  usuario_email text default (auth.jwt() ->> 'email'),
  acao text not null,
  tabela text,
  registro_id uuid,
  funcionario_id uuid,
  descricao text,
  detalhes jsonb
);

create index auditoria_quando_idx on auditoria (quando desc);
create index auditoria_funcionario_idx on auditoria (funcionario_id);

alter table auditoria enable row level security;

create policy "Usuários autenticados podem ver auditoria"
  on auditoria for select
  to authenticated
  using (true);

-- O app só registra visualizações/downloads/envios, sempre em nome de quem está logado
create policy "Usuários registram as próprias ações"
  on auditoria for insert
  to authenticated
  with check (
    usuario_id = auth.uid()
    and acao in ('visualizar', 'baixar', 'gerar_pdf', 'enviar_contabilidade', 'backup')
  );

revoke update, delete, truncate on auditoria from anon, authenticated;

-- Registra automaticamente inclusões, alterações e exclusões.
-- Em alterações guarda só os campos que mudaram: { campo: [antes, depois] }.
-- Quando a mudança vem do servidor (sincronização automática), usuario fica vazio = "Sistema".
create or replace function registrar_auditoria()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  antes jsonb;
  depois jsonb;
  mudancas jsonb := '{}'::jsonb;
  campo text;
  v_registro uuid;
  v_funcionario uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') then antes := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then depois := to_jsonb(new); end if;

  if tg_op = 'UPDATE' then
    for campo in select jsonb_object_keys(depois) loop
      if campo not in ('updated_at', 'created_at')
         and (antes -> campo) is distinct from (depois -> campo) then
        mudancas := mudancas || jsonb_build_object(campo, jsonb_build_array(antes -> campo, depois -> campo));
      end if;
    end loop;
    if mudancas = '{}'::jsonb then
      return new;
    end if;
  end if;

  v_registro := (coalesce(depois, antes) ->> 'id')::uuid;
  v_funcionario := case
    when tg_table_name = 'funcionarios' then v_registro
    else nullif(coalesce(depois, antes) ->> 'funcionario_id', '')::uuid
  end;

  insert into auditoria (usuario_id, usuario_email, acao, tabela, registro_id, funcionario_id, detalhes)
  values (
    auth.uid(),
    auth.jwt() ->> 'email',
    case tg_op when 'INSERT' then 'inserir' when 'UPDATE' then 'alterar' else 'excluir' end,
    tg_table_name,
    v_registro,
    v_funcionario,
    case tg_op when 'UPDATE' then mudancas when 'INSERT' then depois else antes end
  );

  return coalesce(new, old);
end;
$$;

create trigger auditoria_funcionarios
  after insert or update or delete on funcionarios
  for each row execute function registrar_auditoria();

create trigger auditoria_dependentes
  after insert or update or delete on dependentes
  for each row execute function registrar_auditoria();

create trigger auditoria_documentos_funcionario
  after insert or update or delete on documentos_funcionario
  for each row execute function registrar_auditoria();

create trigger auditoria_epis_funcionario
  after insert or update or delete on epis_funcionario
  for each row execute function registrar_auditoria();

create trigger auditoria_ferias_funcionario
  after insert or update or delete on ferias_funcionario
  for each row execute function registrar_auditoria();

create trigger auditoria_envios_assinatura
  after insert or update or delete on envios_assinatura
  for each row execute function registrar_auditoria();

create trigger auditoria_prestadores
  after insert or update or delete on prestadores
  for each row execute function registrar_auditoria();

create trigger auditoria_contratos_prestador
  after insert or update or delete on contratos_prestador
  for each row execute function registrar_auditoria();
