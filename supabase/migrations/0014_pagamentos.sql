-- Pagamentos semanais (relação por obra + recibos)
-- Execute no Supabase: Dashboard > SQL Editor > New query > colar > Run
--
-- Estrutura:
--   folhas_pagamento        uma por semana (aberta / fechada)
--   pagamentos_folha        uma linha por pessoa (funcionário ou "outro": marmitaria, fornecedor)
--   itens_pagamento         proventos e descontos de cada pessoa (quantidade × valor unitário)
--   emprestimos_funcionario empréstimos/adiantamentos com saldo abatido pelos descontos

-- Valores-padrão de cada funcionário (a RH só digita a quantidade)
alter table funcionarios
  add column if not exists valor_diaria numeric(10,2),
  add column if not exists valor_hora_extra numeric(10,2),
  add column if not exists valor_bonus_dia numeric(10,2),
  add column if not exists valor_vt_dia numeric(10,2),
  -- Quando o pagamento vai para outra pessoa (mãe, amigo, conta de terceiro)
  add column if not exists pagamento_favorecido text;

create table folhas_pagamento (
  id uuid primary key default gen_random_uuid(),
  semana_inicio date not null,
  semana_fim date not null,
  data_pagamento date,
  status text not null default 'aberta' check (status in ('aberta', 'fechada')),
  observacao text,
  fechada_em timestamptz,
  criado_por uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (semana_fim >= semana_inicio)
);

create table emprestimos_funcionario (
  id uuid primary key default gen_random_uuid(),
  funcionario_id uuid not null references funcionarios(id) on delete cascade,
  data date not null default current_date,
  descricao text not null,
  valor_total numeric(10,2) not null check (valor_total > 0),
  parcela_sugerida numeric(10,2),
  quitado boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table pagamentos_folha (
  id uuid primary key default gen_random_uuid(),
  folha_id uuid not null references folhas_pagamento(id) on delete cascade,
  funcionario_id uuid references funcionarios(id) on delete restrict,
  obra_id uuid references obras(id) on delete set null,
  -- Cópia dos dados no momento do pagamento (a semana fechada não muda se o cadastro mudar)
  nome text not null,
  documento text,               -- CPF/CNPJ de quem recebe
  funcao text,
  forma_pagamento text not null default 'pix' check (forma_pagamento in ('pix', 'conta', 'dinheiro')),
  pix_tipo text,
  pix_chave text,
  banco text,
  agencia text,
  conta text,
  favorecido text,
  observacao text,
  ordem integer not null default 0,
  recibo_assinado_path text,    -- via em papel escaneada ou PDF assinado na Autentique
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index pagamentos_folha_funcionario_unico
  on pagamentos_folha(folha_id, funcionario_id) where funcionario_id is not null;
create index pagamentos_folha_folha_idx on pagamentos_folha(folha_id);
create index pagamentos_folha_funcionario_idx on pagamentos_folha(funcionario_id);

create table itens_pagamento (
  id uuid primary key default gen_random_uuid(),
  pagamento_id uuid not null references pagamentos_folha(id) on delete cascade,
  tipo text not null check (tipo in ('provento', 'desconto')),
  categoria text not null,
  descricao text,
  quantidade numeric(10,2) not null default 1,
  valor_unitario numeric(10,2) not null default 0,
  valor numeric(12,2) generated always as (round(quantidade * valor_unitario, 2)) stored,
  emprestimo_id uuid references emprestimos_funcionario(id) on delete set null,
  ordem integer not null default 0,
  created_at timestamptz not null default now()
);

create index itens_pagamento_pagamento_idx on itens_pagamento(pagamento_id);
create index itens_pagamento_emprestimo_idx on itens_pagamento(emprestimo_id);

-- Saldo dos empréstimos = valor total − descontos lançados nas semanas
create view emprestimos_saldo with (security_invoker = on) as
select e.*,
       coalesce(sum(i.valor), 0)::numeric(12,2) as total_descontado,
       (e.valor_total - coalesce(sum(i.valor), 0))::numeric(12,2) as saldo
  from emprestimos_funcionario e
  left join itens_pagamento i on i.emprestimo_id = e.id and i.tipo = 'desconto'
 group by e.id;

create trigger folhas_pagamento_updated_at before update on folhas_pagamento
  for each row execute function set_updated_at();
create trigger pagamentos_folha_updated_at before update on pagamentos_folha
  for each row execute function set_updated_at();
create trigger emprestimos_funcionario_updated_at before update on emprestimos_funcionario
  for each row execute function set_updated_at();

-- Semana fechada não aceita mudanças (é preciso reabrir). Exceção: anexar o recibo assinado.
create or replace function bloquear_folha_fechada()
returns trigger
language plpgsql
as $$
declare
  v_folha uuid;
  v_status text;
begin
  if tg_table_name = 'pagamentos_folha' then
    v_folha := coalesce(new.folha_id, old.folha_id);
    if tg_op = 'UPDATE'
       and (to_jsonb(new) - 'recibo_assinado_path' - 'updated_at') = (to_jsonb(old) - 'recibo_assinado_path' - 'updated_at') then
      return new;
    end if;
  else
    select p.folha_id into v_folha from pagamentos_folha p where p.id = coalesce(new.pagamento_id, old.pagamento_id);
  end if;

  select status into v_status from folhas_pagamento where id = v_folha;
  if v_status = 'fechada' then
    raise exception 'Esta semana de pagamentos está fechada. Reabra a semana para alterar.';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger pagamentos_folha_bloqueio before insert or update or delete on pagamentos_folha
  for each row execute function bloquear_folha_fechada();
create trigger itens_pagamento_bloqueio before insert or update or delete on itens_pagamento
  for each row execute function bloquear_folha_fechada();

-- Acesso: só usuários logados (RH/escritório)
alter table folhas_pagamento enable row level security;
alter table pagamentos_folha enable row level security;
alter table itens_pagamento enable row level security;
alter table emprestimos_funcionario enable row level security;

create policy "Autenticados gerenciam folhas" on folhas_pagamento for all to authenticated using (true) with check (true);
create policy "Autenticados gerenciam pagamentos" on pagamentos_folha for all to authenticated using (true) with check (true);
create policy "Autenticados gerenciam itens" on itens_pagamento for all to authenticated using (true) with check (true);
create policy "Autenticados gerenciam emprestimos" on emprestimos_funcionario for all to authenticated using (true) with check (true);

-- Auditoria (mesma função das outras tabelas sensíveis)
create trigger auditoria_folhas_pagamento after insert or update or delete on folhas_pagamento
  for each row execute function registrar_auditoria();
create trigger auditoria_pagamentos_folha after insert or update or delete on pagamentos_folha
  for each row execute function registrar_auditoria();
create trigger auditoria_itens_pagamento after insert or update or delete on itens_pagamento
  for each row execute function registrar_auditoria();
create trigger auditoria_emprestimos_funcionario after insert or update or delete on emprestimos_funcionario
  for each row execute function registrar_auditoria();

-- Recibo de pagamento: novo tipo na assinatura eletrônica e nova categoria de documento
alter table envios_assinatura drop constraint if exists envios_assinatura_tipo_documento_check;
alter table envios_assinatura add constraint envios_assinatura_tipo_documento_check
  check (tipo_documento in ('ficha_registro', 'contrato_experiencia', 'contrato_prestacao', 'ficha_epi', 'recibo_pagamento'));
alter table envios_assinatura
  add column if not exists pagamento_id uuid references pagamentos_folha(id) on delete set null,
  add column if not exists titulo text;

alter table documentos_funcionario drop constraint if exists documentos_funcionario_categoria_check;
alter table documentos_funcionario add constraint documentos_funcionario_categoria_check
  check (categoria in (
    'contrato', 'rg_cpf', 'atestado', 'comprovante', 'aso', 'cnh',
    'ficha_registro', 'contrato_experiencia', 'contrato_prestacao_servicos', 'ficha_epi',
    'recibo_pagamento', 'outro'
  ));
