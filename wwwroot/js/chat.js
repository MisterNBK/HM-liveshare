const entradaChat = document.getElementById('entradaChat');
const botaoEnviarChat = document.getElementById('botaoEnviarChat');
const mensagensChat = document.getElementById('mensagensChat');
const botaoEmojiMiku = document.getElementById('botaoEmojiMiku');
const botaoEmojiPadrao = document.getElementById('botaoEmojiPadrao');
const seletorEmojiMiku = document.getElementById('seletorEmojiMiku');
const previaRespostaChat = document.getElementById('previaRespostaChat');
const indicadorDigitacao = document.getElementById('indicadorDigitacao');
const statusChat = document.getElementById('statusChat');

const emojisMiku = ['🎵', '🎤', '🎶', '💙', '🩵', '🌸', '✨', '🪄', '🐟', '😍', '🎧', '🌟'];
const pessoasDigitando = new Map();
let respostaSelecionada = null;
let temporizadorDigitacao = null;
let digitacaoAtiva = false;

function definirStatusChat(mensagem) {
    if (statusChat) statusChat.textContent = mensagem;
}

function formatarHorario(data) {
    const horario = new Date(data);
    if (Number.isNaN(horario.getTime())) return '';
    return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(horario);
}

function adicionarTextoComMencoes(container, texto) {
    const partes = texto.split(/(@[\p{L}\p{N}_-]+)/gu);
    for (const parte of partes) {
        if (parte.startsWith('@')) {
            const mencao = document.createElement('span');
            mencao.className = 'chat-mention';
            mencao.textContent = parte;
            container.append(mencao);
        } else {
            container.append(document.createTextNode(parte));
        }
    }
}

function selecionarResposta(mensagem) {
    respostaSelecionada = {
        id: mensagem.id,
        nome: mensagem.nomeRemetente,
        texto: mensagem.texto
    };
    previaRespostaChat.replaceChildren();
    const textoResposta = document.createElement('span');
    textoResposta.textContent = `Respondendo a ${mensagem.nomeRemetente}: ${mensagem.texto}`;
    const cancelar = document.createElement('button');
    cancelar.type = 'button';
    cancelar.className = 'chat-cancel-reply';
    cancelar.textContent = '×';
    cancelar.setAttribute('aria-label', 'Cancelar resposta');
    cancelar.addEventListener('click', limparRespostaSelecionada);
    previaRespostaChat.append(textoResposta, cancelar);
    previaRespostaChat.hidden = false;
    entradaChat.focus();
}

function limparRespostaSelecionada() {
    respostaSelecionada = null;
    previaRespostaChat.replaceChildren();
    previaRespostaChat.hidden = true;
}

function renderizarMensagemChat(mensagem) {
    if (!mensagensChat || !mensagem || mensagem.idSala !== idSalaAtual ||
        mensagensChat.querySelector(`[data-mensagem-id="${CSS.escape(mensagem.id)}"]`)) return;

    mensagensChat.querySelector('.chat-empty')?.remove();
    const item = document.createElement('article');
    item.className = 'chat-message';
    item.dataset.mensagemId = mensagem.id;

    const cabecalho = document.createElement('div');
    cabecalho.className = 'chat-message-header';
    const avatar = document.createElement('span');
    avatar.className = 'chat-avatar';
    avatar.textContent = (mensagem.nomeRemetente || 'C').trim().slice(0, 2).toUpperCase();
    const nome = document.createElement('strong');
    nome.textContent = mensagem.nomeRemetente || 'Convidado';
    cabecalho.append(avatar, nome);

    if (mensagem.ehAnfitriao) {
        const seloAnfitriao = document.createElement('span');
        seloAnfitriao.className = 'chat-host-badge';
        seloAnfitriao.textContent = 'Anfitrião';
        cabecalho.append(seloAnfitriao);
    }

    const horario = document.createElement('time');
    horario.dateTime = mensagem.enviadaEm;
    horario.textContent = formatarHorario(mensagem.enviadaEm);
    cabecalho.append(horario);
    item.append(cabecalho);

    if (mensagem.resposta) {
        const citacao = document.createElement('div');
        citacao.className = 'chat-reply-quote';
        const nomeCitacao = document.createElement('strong');
        nomeCitacao.textContent = mensagem.resposta.nomeRemetente;
        const textoCitacao = document.createElement('span');
        textoCitacao.textContent = mensagem.resposta.texto;
        citacao.append(nomeCitacao, textoCitacao);
        item.append(citacao);
    }

    const corpo = document.createElement('div');
    corpo.className = 'chat-message-text';
    adicionarTextoComMencoes(corpo, mensagem.texto);
    item.append(corpo);

    const acoes = document.createElement('div');
    acoes.className = 'chat-message-actions';
    const responder = document.createElement('button');
    responder.type = 'button';
    responder.textContent = 'Responder';
    responder.addEventListener('click', () => selecionarResposta(mensagem));
    acoes.append(responder);

    if (anfitriao) {
        const excluir = document.createElement('button');
        excluir.type = 'button';
        excluir.textContent = 'Excluir';
        excluir.addEventListener('click', async () => {
            excluir.disabled = true;
            try {
                const excluida = await connection.invoke('ExcluirMensagemChat', mensagem.id);
                if (!excluida) {
                    definirStatusChat('A mensagem não pôde ser excluída.');
                    excluir.disabled = false;
                }
            } catch (erro) {
                console.error('Não foi possível excluir a mensagem:', erro);
                definirStatusChat('Não foi possível excluir a mensagem.');
                excluir.disabled = false;
            }
        });
        acoes.append(excluir);
    }
    item.append(acoes);
    mensagensChat.append(item);
    mensagensChat.scrollTop = mensagensChat.scrollHeight;
}

function adicionarEmoji(emoji) {
    const inicio = entradaChat.selectionStart ?? entradaChat.value.length;
    const fim = entradaChat.selectionEnd ?? inicio;
    entradaChat.setRangeText(emoji, inicio, fim, 'end');
    entradaChat.focus();
    seletorEmojiMiku.hidden = true;
    notificarDigitacao();
}

function atualizarIndicadorDigitacao() {
    if (!indicadorDigitacao) return;
    const nomes = [...pessoasDigitando.values()].map(item => item.nome);
    indicadorDigitacao.textContent = nomes.length === 0
        ? ''
        : nomes.length === 1
            ? `${nomes[0]} está digitando...`
            : `${nomes.slice(0, 2).join(' e ')} estão digitando...`;
}

function notificarDigitacao() {
    if (!idSalaAtual || connection.state !== signalR.HubConnectionState.Connected) return;

    if (!digitacaoAtiva && entradaChat.value.trim()) {
        digitacaoAtiva = true;
        connection.invoke('AtualizarDigitacao', true)
            .catch(erro => console.error('Não foi possível avisar que está digitando:', erro));
    }
    clearTimeout(temporizadorDigitacao);
    temporizadorDigitacao = setTimeout(pararNotificacaoDigitacao, 1200);
}

function pararNotificacaoDigitacao() {
    clearTimeout(temporizadorDigitacao);
    temporizadorDigitacao = null;
    if (digitacaoAtiva && connection.state === signalR.HubConnectionState.Connected) {
        connection.invoke('AtualizarDigitacao', false)
            .catch(erro => console.error('Não foi possível atualizar o indicador de digitação:', erro));
    }
    digitacaoAtiva = false;
}

function limparChatSala() {
    pararNotificacaoDigitacao();
    for (const pessoa of pessoasDigitando.values()) clearTimeout(pessoa.temporizador);
    pessoasDigitando.clear();
    atualizarIndicadorDigitacao();
    mensagensChat.replaceChildren();
    const vazio = document.createElement('p');
    vazio.className = 'chat-empty';
    vazio.textContent = 'Nenhuma mensagem ainda.';
    mensagensChat.append(vazio);
    limparRespostaSelecionada();
    definirStatusChat('');
}

async function inicializarChatSala() {
    limparChatSala();
    if (!idSalaAtual || connection.state !== signalR.HubConnectionState.Connected) return;
    try {
        await connection.invoke('ObterHistoricoChat');
    } catch (erro) {
        console.error('Não foi possível carregar o histórico do chat:', erro);
        definirStatusChat('Não foi possível carregar o histórico do chat.');
    }
}

async function enviarMensagemChat() {
    const texto = entradaChat.value.trim();
    if (!texto) {
        entradaChat.focus();
        return;
    }
    if (!idSalaAtual) {
        definirStatusChat('Entre em uma sala para enviar mensagens.');
        return;
    }

    botaoEnviarChat.disabled = true;
    try {
        const enviada = await connection.invoke('EnviarMensagemChat', texto, respostaSelecionada?.id || null);
        if (!enviada) {
            definirStatusChat('Mensagem não enviada. Aguarde um momento e tente novamente.');
            return;
        }
        entradaChat.value = '';
        limparRespostaSelecionada();
        definirStatusChat('');
        pararNotificacaoDigitacao();
        entradaChat.focus();
    } catch (erro) {
        console.error('Não foi possível enviar a mensagem:', erro);
        definirStatusChat('Falha ao enviar. Verifique sua conexão e tente novamente.');
    } finally {
        botaoEnviarChat.disabled = false;
    }
}

for (const emoji of emojisMiku) {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'emoji-option';
    botao.textContent = emoji;
    botao.setAttribute('aria-label', `Inserir ${emoji}`);
    botao.addEventListener('click', () => adicionarEmoji(emoji));
    seletorEmojiMiku.append(botao);
}

connection.on('NovaMensagemChat', renderizarMensagemChat);
connection.on('HistoricoChatRecebido', (idSala, historico) => {
    if (idSala !== idSalaAtual) return;
    mensagensChat.querySelector('.chat-empty')?.remove();
    if (historico.length === 0 && mensagensChat.children.length === 0) {
        const vazio = document.createElement('p');
        vazio.className = 'chat-empty';
        vazio.textContent = 'Nenhuma mensagem ainda.';
        mensagensChat.append(vazio);
        return;
    }
    historico.forEach(renderizarMensagemChat);
});
connection.on('MensagemChatExcluida', (idSala, idMensagem) => {
    if (idSala !== idSalaAtual) return;
    mensagensChat.querySelector(`[data-mensagem-id="${CSS.escape(idMensagem)}"]`)?.remove();
    if (respostaSelecionada?.id === idMensagem) limparRespostaSelecionada();
    if (mensagensChat.children.length === 0) {
        const vazio = document.createElement('p');
        vazio.className = 'chat-empty';
        vazio.textContent = 'Nenhuma mensagem ainda.';
        mensagensChat.append(vazio);
    }
});
connection.on('UsuarioDigitando', (idSala, idConexao, nome, estaDigitando) => {
    if (idSala !== idSalaAtual || idConexao === connection.connectionId) return;
    const pessoaAtual = pessoasDigitando.get(idConexao);
    if (pessoaAtual) clearTimeout(pessoaAtual.temporizador);
    if (!estaDigitando) {
        pessoasDigitando.delete(idConexao);
    } else {
        const temporizador = setTimeout(() => {
            pessoasDigitando.delete(idConexao);
            atualizarIndicadorDigitacao();
        }, 2500);
        pessoasDigitando.set(idConexao, { nome, temporizador });
    }
    atualizarIndicadorDigitacao();
});

botaoEnviarChat.addEventListener('click', enviarMensagemChat);
entradaChat.addEventListener('input', notificarDigitacao);
entradaChat.addEventListener('keydown', evento => {
    if (evento.key === 'Enter' && !evento.isComposing) {
        evento.preventDefault();
        enviarMensagemChat();
    }
});
botaoEmojiMiku.addEventListener('click', () => {
    seletorEmojiMiku.hidden = !seletorEmojiMiku.hidden;
});
botaoEmojiPadrao.addEventListener('click', () => {
    seletorEmojiMiku.hidden = !seletorEmojiMiku.hidden;
});
entradaChat.addEventListener('keydown', evento => {
    if (evento.key === 'Escape') seletorEmojiMiku.hidden = true;
});
