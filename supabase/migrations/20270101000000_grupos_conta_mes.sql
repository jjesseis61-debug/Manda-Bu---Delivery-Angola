-- Ecrã «Grupos» do operador: o valor a receber de cada colega e o total do grupo não descontavam a
-- conta do mês / conta da empresa (valor_empresa). Numa equipa no trabalho, o estafeta veria valores a
-- cobrar que vão para a conta. Passa a descontar, como já fazem pedidos_operador e entregas_feitas_hoje.
do $$
declare
  v_def  text;
  v_novo text;
  v_n    int;
begin
  v_def := pg_get_functiondef('grupos_operador(date)'::regprocedure);
  v_n := (length(v_def) - length(regexp_replace(v_def, 'x\.pago_antes\s*\)', '', 'g')));
  v_novo := regexp_replace(v_def, 'x\.credito_indicacao_usado\s*-\s*x\.pago_pacote\s*-\s*x\.pago_antes\s*\)',
                           'x.credito_indicacao_usado - x.pago_pacote - x.pago_antes - x.valor_empresa)', 'g');
  if (length(v_novo) - length(replace(v_novo, 'x.pago_antes - x.valor_empresa)', ''))) / length('x.pago_antes - x.valor_empresa)') <> 2 then
    raise exception 'grupos_operador não tem o formato esperado';
  end if;
  execute v_novo;
end $$;
