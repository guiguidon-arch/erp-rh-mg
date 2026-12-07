-- Chave PIX do funcionário
-- Execute no Supabase: Dashboard > SQL Editor > New query > colar > Run

alter table funcionarios
  add column pix_tipo text
    check (pix_tipo in ('telefone', 'cpf', 'email', 'aleatoria', 'agencia_conta')),
  add column pix_chave text;

-- PIX por "agência e conta" exige agência e conta preenchidas
alter table funcionarios
  add constraint funcionarios_pix_agencia_conta_check
    check (pix_tipo is distinct from 'agencia_conta' or (agencia is not null and conta is not null));
