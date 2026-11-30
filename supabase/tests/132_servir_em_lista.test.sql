-- Interruptor para voltar à lista antiga do «Servir o prato» (desligado por defeito)
begin;
\ir _helpers.psql
select plan(2);
select is((select activa from funcionalidades where chave = 'servir_em_lista'), false, 'existe e começa desligado');
select is((funcionalidades_publicas() ->> 'servir_em_lista')::boolean, false, 'a app (também o visitante) lê o interruptor');
select * from finish();
rollback;
