-- «Servir o prato»: o balcão de panelas passou a ser para todos (clientes e visitantes) e o teste com
-- grupo de controlo terminou. A lista antiga não se apaga: este interruptor volta a mostrá-la a todos,
-- se for preciso (desligado por defeito). O interruptor do teste deixa de ter efeito e fica desligado.
insert into funcionalidades (chave, activa, dispositivo_id)
values ('servir_em_lista', false, 'servidor')
on conflict (chave) do nothing;

update funcionalidades set activa = false where chave = 'teste_balcao_recipientes' and activa;
