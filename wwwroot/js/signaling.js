const connection = new signalR.HubConnectionBuilder().withUrl('/signaling').build();

connection.on('AtualizarSalas', salas => {
    salasNaTela.clear();
    listaSalas.replaceChildren();
    if (salas.length === 0) {
        const mensagemVazia = document.createElement('li');
        mensagemVazia.id = 'semSalas';
        mensagemVazia.style.cssText = 'color:#8b9eb0; font-style:italic;';
        mensagemVazia.textContent = 'Nenhuma transmissão ativa no momento.';
        listaSalas.append(mensagemVazia);
        return;
    }
    salas.forEach(adicionarSalaNaTela);
});

connection.on('SalaCriada', sala => {
    document.getElementById('semSalas')?.remove();
    if (sala.idConexaoAnfitriao === connection.connectionId) {
        idSalaAtual = sala.id;
        idSalaEntrada = sala.id;
        atualizarPainelDireito();
        participantesAtuais = normalizarParticipantes(sala.participantes);
        renderizarParticipantes();
    }
    adicionarSalaNaTela(sala);
});

connection.on('SalaDestruida', idSala => {
    salasNaTela.delete(idSala);
    document.getElementById(`sala-${idSala}`)?.remove();
    if (listaSalas.children.length === 0) {
        const mensagemVazia = document.createElement('li');
        mensagemVazia.id = 'semSalas';
        mensagemVazia.style.cssText = 'color:#8b9eb0; font-style:italic;';
        mensagemVazia.textContent = 'Nenhuma transmissão ativa no momento.';
        listaSalas.append(mensagemVazia);
    }

    if (idSalaAtual === idSala && !anfitriao) {
        sairDaSala(false);
        definirStatus('A transmissão foi encerrada pelo anfitrião.');
    }
});

connection.on('ParticipantesAlterados', (idSala, participantes) => {
    if (idSala !== idSalaAtual) return;
    participantesAtuais = normalizarParticipantes(participantes);
    renderizarParticipantes();
});

connection.on('ContagemEspectadoresAlterada', (idSala, quantidade) => {
    const contador = document.getElementById(`contagem-${idSala}`);
    if (contador) contador.textContent = String(quantidade);
});

connection.onreconnecting(() => definirStatus('Reconectando ao servidor...'));
connection.onreconnected(() => {
    definirStatus('Reconectado. Atualizando salas...');
    connection.invoke('ObterSalas').catch(erro => console.error('Falha ao atualizar as salas:', erro));
});
connection.onclose(() => definirStatus('Conexão com o servidor encerrada. Atualize a página para reconectar.'));
