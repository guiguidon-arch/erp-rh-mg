-- Troca os CAs antigos pelos novos nos EPIs já cadastrados (pedido do RH, 10/12/2026).
-- Só mexe no número do CA; nomes, datas e demais campos ficam iguais.
-- Compara só os dígitos, então pega "9.117" e "9117" do mesmo jeito.
-- Rodar no Supabase: SQL Editor -> colar tudo -> Run.
-- O resultado lista cada EPI alterado (funcionário, item, CA antigo -> novo).

with troca(ca_antigo, ca_novo) as (
  values
    ('9117',  '40.831'),  -- Luva pigmentada
    ('13400', '11.268'),  -- Óculos de proteção
    ('17736', '43.377'),  -- Bota de segurança
    ('10510', '7.546'),   -- Luva de raspa
    ('12375', '47.152')   -- Respirador / Máscara PFF2
),
alterados as (
  update epis_funcionario e
     set numero_ca = t.ca_novo
    from troca t
   where regexp_replace(coalesce(e.numero_ca, ''), '\D', '', 'g') = t.ca_antigo
  returning e.funcionario_id, e.tipo_epi, t.ca_antigo, e.numero_ca as ca_novo
)
select f.nome as funcionario, a.tipo_epi, a.ca_antigo, a.ca_novo
  from alterados a
  join funcionarios f on f.id = a.funcionario_id
 order by f.nome, a.tipo_epi;
