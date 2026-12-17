const entradaChat = document.getElementById('entradaChat');
const botaoEnviarChat = document.getElementById('botaoEnviarChat');
const mensagensChat = document.getElementById('mensagensChat');
const botaoEmojiMiku = document.getElementById('botaoEmojiMiku');
const botaoEmojiPadrao = document.getElementById('botaoEmojiPadrao');
const seletorEmojiMiku = document.getElementById('seletorEmojiMiku');
const previaRespostaChat = document.getElementById('previaRespostaChat');
const indicadorDigitacao = document.getElementById('indicadorDigitacao');
const statusChat = document.getElementById('statusChat');


const menuMencoesChat = document.getElementById('menuMencoesChat');
const contadorMencoesChat = document.getElementById('contadorMencoesChat');
const botaoSomMencoes = document.getElementById('botaoSomMencoes');
const tituloChatOriginal = document.title;
let textoAnteriorMencoes = entradaChat.value;
let mencoesSelecionadas = [];
let opcoesMencaoAtuais = [];
let opcaoMencaoAtiva = 0;
let mencoesNaoLidas = 0;
let somMencoesAtivado = true;
try { somMencoesAtivado = localStorage.getItem('mikuSomMencoes') !== 'false'; } catch (_) {}

function atualizarBotaoSomMencoes() {
    botaoSomMencoes.textContent = somMencoesAtivado ? '🔔' : '🔕';
    botaoSomMencoes.title = somMencoesAtivado ? 'Silenciar menções' : 'Ativar som das menções';
    botaoSomMencoes.setAttribute('aria-pressed', String(somMencoesAtivado));
}
atualizarBotaoSomMencoes();
botaoSomMencoes.addEventListener('click', () => {
    somMencoesAtivado = !somMencoesAtivado;
    try { localStorage.setItem('mikuSomMencoes', String(somMencoesAtivado)); } catch (_) {}
    atualizarBotaoSomMencoes();
});

function atualizarContadorMencoes() {
    contadorMencoesChat.hidden = mencoesNaoLidas === 0;
    contadorMencoesChat.textContent = mencoesNaoLidas ? String(mencoesNaoLidas) : '';
    document.title = mencoesNaoLidas ? '(' + mencoesNaoLidas + ') ' + tituloChatOriginal : tituloChatOriginal;
}
function zerarMencoesNaoLidas() {
    mencoesNaoLidas = 0;
    atualizarContadorMencoes();
}
contadorMencoesChat.addEventListener('click', zerarMencoesNaoLidas);
entradaChat.addEventListener('focus', zerarMencoesNaoLidas);
mensagensChat.addEventListener('click', zerarMencoesNaoLidas);

function tocarSomMencao() {
    if (!somMencoesAtivado) return;
    try {
        const ContextoAudio = window.AudioContext || window.webkitAudioContext;
        if (!ContextoAudio) return;
        const contexto = new ContextoAudio();
        if (contexto.state !== 'running') { contexto.close(); return; }
        const oscilador = contexto.createOscillator();
        const volume = contexto.createGain();
        oscilador.type = 'sine';
        oscilador.frequency.setValueAtTime(740, contexto.currentTime);
        oscilador.frequency.setValueAtTime(980, contexto.currentTime + .09);
        volume.gain.setValueAtTime(.035, contexto.currentTime);
        volume.gain.exponentialRampToValueAtTime(.001, contexto.currentTime + .19);
        oscilador.connect(volume).connect(contexto.destination);
        oscilador.start();
        oscilador.stop(contexto.currentTime + .2);
        oscilador.onended = () => contexto.close();
    } catch (erro) { console.debug('Som de menção indisponível:', erro); }
}

function recebimentoMencaoChat(mensagem) {
    if (!mensagem || mensagem.idSala !== idSalaAtual || mensagem.idRemetente === connection.connectionId) return;
    const mencaoDireta = (mensagem.mencoes || []).some(item => item.idConexao === connection.connectionId);
    if (!mencaoDireta && !mensagem.mencionaTodos) return;
    mencoesNaoLidas += 1;
    atualizarContadorMencoes();
    tocarSomMencao();
}

function sincronizarIntervalosMencoes() {
    const novoTexto = entradaChat.value;
    const anterior = textoAnteriorMencoes;
    if (novoTexto === anterior) return;
    let prefixo = 0;
    while (prefixo < novoTexto.length && prefixo < anterior.length &&
        novoTexto[prefixo] === anterior[prefixo]) prefixo++;
    let sufixo = 0;
    while (sufixo < novoTexto.length - prefixo &&
        sufixo < anterior.length - prefixo &&
        novoTexto[novoTexto.length - 1 - sufixo] === anterior[anterior.length - 1 - sufixo]) sufixo++;
    const limiteAnterior = anterior.length - sufixo;
    const deslocamento = novoTexto.length - anterior.length;
    mencoesSelecionadas = mencoesSelecionadas.flatMap(item => {
        if (item.fim <= prefixo) return [item];
        if (item.inicio >= limiteAnterior) return [{ ...item, inicio: item.inicio + deslocamento, fim: item.fim + deslocamento }];
        return [];
    });
    textoAnteriorMencoes = novoTexto;
}

function obterTrechoMencao() {
    const cursor = entradaChat.selectionStart ?? entradaChat.value.length;
    const antes = entradaChat.value.slice(0, cursor);
    const inicio = antes.lastIndexOf('@');
    if (inicio < 0 || (inicio > 0 && !/[\s([{]/u.test(antes[inicio - 1]))) return null;
    const busca = antes.slice(inicio + 1);
    if (busca.length > 32 || busca.includes('@') || busca.includes('\n')) return null;
    return { inicio, fim: cursor, busca };
}
function ocultarSugestoesMencao() {
    menuMencoesChat.hidden = true;
    menuMencoesChat.replaceChildren();
    opcoesMencaoAtuais = [];
    entradaChat.setAttribute('aria-expanded', 'false');
}
function atualizarSelecaoVisual() {
    for (const [indice, botao] of [...menuMencoesChat.children].entries()) {
        botao.classList.toggle('active', indice === opcaoMencaoAtiva);
        botao.setAttribute('aria-selected', String(indice === opcaoMencaoAtiva));
    }
}
function atualizarSugestoesMencao() {
    const trecho = obterTrechoMencao();
    if (!idSalaAtual || !trecho) { ocultarSugestoesMencao(); return; }
    const consulta = trecho.busca.toLocaleLowerCase('pt-BR');
    const vistos = new Set();
    const pessoas = participantesAtuais
        .filter(p => p.idConexao && p.nome && !vistos.has(p.idConexao) && vistos.add(p.idConexao))
        .map(p => ({ tipo: 'usuario', idConexao: p.idConexao, nome: p.nome }));
    const possibilidades = anfitriao ? [{ tipo: 'todos', nome: 'everyone' }, ...pessoas] : pessoas;
    opcoesMencaoAtuais = possibilidades.filter(p => p.nome.toLocaleLowerCase('pt-BR').startsWith(consulta)).slice(0, 8);
    if (!opcoesMencaoAtuais.length) { ocultarSugestoesMencao(); return; }
    opcaoMencaoAtiva = 0;
    menuMencoesChat.replaceChildren();
    opcoesMencaoAtuais.forEach((participante, indice) => {
        const opcao = document.createElement('button');
        opcao.type = 'button';
        opcao.className = 'chat-mention-option';
        opcao.setAttribute('role', 'option');
        const avatar = document.createElement('span');
        avatar.className = 'chat-mention-avatar';
        avatar.textContent = participante.tipo === 'todos' ? '📣' : participante.nome.slice(0, 2).toUpperCase();
        const detalhes = document.createElement('span');
        detalhes.textContent = participante.tipo === 'todos' ? '@everyone · mencionar toda a sala' : '@' + participante.nome;
        opcao.append(avatar, detalhes);
        opcao.addEventListener('mousedown', evento => evento.preventDefault());
        opcao.addEventListener('click', () => selecionarMencaoChat(participante));
        menuMencoesChat.append(opcao);
    });
    atualizarSelecaoVisual();
    menuMencoesChat.hidden = false;
    entradaChat.setAttribute('aria-expanded', 'true');
}
function selecionarMencaoChat(participante) {
    const trecho = obterTrechoMencao();
    if (!trecho) return;
    const marcador = '@' + participante.nome;
    entradaChat.setRangeText(marcador + ' ', trecho.inicio, trecho.fim, 'end');
    sincronizarIntervalosMencoes();
    mencoesSelecionadas.push({
        tipo: participante.tipo,
        idConexao: participante.idConexao ?? null,
        nome: participante.nome,
        inicio: trecho.inicio,
        fim: trecho.inicio + marcador.length
    });
    ocultarSugestoesMencao();
    entradaChat.focus();
    notificarDigitacao();
}
function inserirMencaoParticipante(participante) {
    if (!idSalaAtual || !participante?.idConexao || !participante.nome) return;
    const posicao = entradaChat.selectionStart ?? entradaChat.value.length;
    const separador = posicao && !/\s/u.test(entradaChat.value[posicao - 1]) ? ' ' : '';
    const marcador = '@' + participante.nome;
    entradaChat.setRangeText(separador + marcador + ' ', posicao, posicao, 'end');
    sincronizarIntervalosMencoes();
    mencoesSelecionadas.push({
        tipo: 'usuario', idConexao: participante.idConexao,
        nome: participante.nome, inicio: posicao + separador.length,
        fim: posicao + separador.length + marcador.length
    });
    ocultarSugestoesMencao();
    entradaChat.focus();
    notificarDigitacao();
}

function mencoesSelecionadasValidas() {
    const texto = entradaChat.value;
    return mencoesSelecionadas.filter(item =>
        texto.slice(item.inicio, item.fim) === '@' + item.nome &&
        (item.inicio === 0 || !/[\p{L}\p{N}_]/u.test(texto[item.inicio - 1])) &&
        (item.fim === texto.length || !/[\p{L}\p{N}_]/u.test(texto[item.fim]))
    );
}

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

function adicionarTextoComMencoes(container, texto, mensagem) {
    const marcadores = (mensagem.mencoes || []).map(p => ({
        nome: '@' + p.nome, proprio: p.idConexao === connection.connectionId
    }));
    if (mensagem.mencionaTodos) marcadores.push({ nome: '@everyone', proprio: true });
    marcadores.sort((a, b) => b.nome.length - a.nome.length);
    const lower = texto.toLocaleLowerCase('pt-BR');
    let posicao = 0;
    while (posicao < texto.length) {
        let proximo = null;
        for (const marcador of marcadores) {
            const busca = marcador.nome.toLocaleLowerCase('pt-BR');
            let indice = lower.indexOf(busca, posicao);
            while (indice !== -1) {
                const fim = indice + marcador.nome.length;
                const antesValido = indice === 0 || !/[\p{L}\p{N}_]/u.test(texto[indice - 1]);
                const depoisValido = fim === texto.length || !/[\p{L}\p{N}_]/u.test(texto[fim]);
                if (antesValido && depoisValido) break;
                indice = lower.indexOf(busca, indice + 1);
            }
            if (indice !== -1 && (!proximo || indice < proximo.indice)) proximo = { indice, marcador };
        }
        if (!proximo) { container.append(document.createTextNode(texto.slice(posicao))); break; }
        if (proximo.indice > posicao) container.append(document.createTextNode(texto.slice(posicao, proximo.indice)));
        const destaque = document.createElement('span');
        destaque.className = 'chat-mention' + (proximo.marcador.proprio ? ' chat-mention-self' : '');
        destaque.textContent = texto.slice(proximo.indice, proximo.indice + proximo.marcador.nome.length);
        container.append(destaque);
        posicao = proximo.indice + proximo.marcador.nome.length;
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
    adicionarTextoComMencoes(corpo, mensagem.texto, mensagem);
    if (mensagem.mencionaTodos || (mensagem.mencoes || []).some(m => m.idConexao === connection.connectionId)) {
        item.classList.add('chat-message-mentioned');
    }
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
    entradaChat.value = '';
    textoAnteriorMencoes = '';
    mencoesSelecionadas = [];
    ocultarSugestoesMencao();
    zerarMencoesNaoLidas();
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
        sincronizarIntervalosMencoes();
        const selecionadas = mencoesSelecionadasValidas();
        const idsMencionados = [...new Set(selecionadas.filter(item => item.tipo === 'usuario').map(item => item.idConexao))];
        const mencionarTodos = anfitriao && selecionadas.some(item => item.tipo === 'todos');
        const enviada = await connection.invoke('EnviarMensagemChat', texto, respostaSelecionada?.id || null, idsMencionados, mencionarTodos);
        if (!enviada) {
            definirStatusChat('Mensagem não enviada. Aguarde um momento e tente novamente.');
            return;
        }
        entradaChat.value = '';
        textoAnteriorMencoes = '';
        mencoesSelecionadas = [];
        ocultarSugestoesMencao();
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

connection.on('NovaMensagemChat', mensagem => {
    const jaRenderizada = mensagensChat.querySelector(`[data-mensagem-id="${CSS.escape(mensagem.id)}"]`);
    renderizarMensagemChat(mensagem);
    if (!jaRenderizada) recebimentoMencaoChat(mensagem);
});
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
entradaChat.addEventListener('input', () => {
    sincronizarIntervalosMencoes();
    atualizarSugestoesMencao();
    notificarDigitacao();
});
entradaChat.addEventListener('click', atualizarSugestoesMencao);
entradaChat.addEventListener('keydown', evento => {
    if (!menuMencoesChat.hidden && opcoesMencaoAtuais.length) {
        if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
            evento.preventDefault();
            opcaoMencaoAtiva = (opcaoMencaoAtiva + (evento.key === 'ArrowDown' ? 1 : -1) + opcoesMencaoAtuais.length) % opcoesMencaoAtuais.length;
            atualizarSelecaoVisual();
            return;
        }
        if ((evento.key === 'Enter' || evento.key === 'Tab') && !evento.isComposing) {
            evento.preventDefault();
            selecionarMencaoChat(opcoesMencaoAtuais[opcaoMencaoAtiva]);
            return;
        }
        if (evento.key === 'Escape') {
            evento.preventDefault();
            ocultarSugestoesMencao();
            return;
        }
    }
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
