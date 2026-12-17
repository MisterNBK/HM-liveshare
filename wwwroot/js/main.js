const botaoIniciar = document.getElementById('botaoIniciar');
const botaoParar = document.getElementById('botaoParar');
const video = document.getElementById('video');
const listaSalas = document.getElementById('listaSalas');
const painelSalasDireita = document.getElementById('painelSalasDireita');
const navegacaoChat = document.getElementById('navegacaoChat');
const painelChat = document.getElementById('painelChat');
const palcoVazio = document.getElementById('palcoVazio');
const tituloSala = document.getElementById('tituloSala');
const statusSala = document.getElementById('salaStatus');
const distintivoSala = document.getElementById('salaDinst');
const botaoSairSala = document.getElementById('botaoSairSala');
const listaParticipantes = document.getElementById('listaParticipantes');
const quantidadeUsuarios = document.getElementById('quantidadeUsuarios');
const botaoMicrofone = document.getElementById('botaoMicrofone');
const botaoOuvir = document.getElementById('botaoOuvir');
const controleVolume = document.getElementById('controleVolume');
const botaoCompartilharSala = document.getElementById('botaoCompartilharSala');
const entradaNomeSala = document.getElementById('nomeSala');

const TAXA_MAXIMA_VIDEOBITRATE = 2_500_000;
const TAXA_MAXIMA_QUADROS = 45;

let transmissaoTela = null;
let transmissaoMicrofone = null;
let microfoneAtivo = false;
let volumeMutado = true;
let transmitindo = false;
let anfitriao = false;
let conexoesPar = {};
let remetentesMicrofone = {};
let transmissoesRemotas = {};
let idAnfitriao = null;
let candidatosIcePendentes = {};
let tempoLimiteEntrada = null;
let idSalaEntrada = null;
let idSalaAtual = null;
let botaoEntradaSala = null;
let transmissaoRecebida = false;
let participantesAtuais = [];
const salasNaTela = new Map();
let perfilAtual = carregarPerfilAtual();

function obterNomeExibicao() {
    return perfilAtual?.nome || perfilAtual?.name || 'Convidado';
}

function definirStatus(mensagem) {
    if (statusSala) statusSala.textContent = mensagem;
}

function atualizarPainelDireito() {
    const estaEmSala = Boolean(idSalaAtual);
    if (painelSalasDireita) painelSalasDireita.hidden = estaEmSala;
    if (navegacaoChat) navegacaoChat.hidden = !estaEmSala;
    if (painelChat) painelChat.hidden = !estaEmSala;
}

function normalizarParticipantes(participantes) {
    if (Array.isArray(participantes)) {
        return participantes.map(participante => ({
            idConexao: participante.idConexao ?? participante.connectionId,
            nome: participante.nome ?? participante.name
        }));
    }
    if (participantes && typeof participantes === 'object') {
        return Object.entries(participantes).map(([idConexao, nome]) => ({ idConexao, nome }));
    }
    return [];
}

function renderizarParticipantes(participantes = participantesAtuais) {
    if (!listaParticipantes || !quantidadeUsuarios) return;

    let listaVisivel = participantes;
    if (!idSalaAtual || listaVisivel.length === 0) {
        listaVisivel = [{
            idConexao: connection.connectionId || 'local',
            nome: obterNomeExibicao()
        }];
    }

    listaParticipantes.replaceChildren();
    quantidadeUsuarios.textContent = String(listaVisivel.length);

    for (const participante of listaVisivel) {
        const ehLocal = participante.idConexao === connection.connectionId;
        const bloco = document.createElement('div');
        bloco.className = 'participant-card';

        const avatar = document.createElement('div');
        avatar.className = 'avatar-miku';
        avatar.textContent = (participante.nome || 'C').trim().slice(0, 2).toUpperCase();

        const info = document.createElement('div');
        info.className = 'user-info';
        const nome = document.createElement('div');
        nome.className = 'user-name';
        nome.textContent = participante.nome || 'Convidado';
        if (ehLocal && anfitriao) nome.append(' 👑');

        const sub = document.createElement('div');
        sub.className = 'user-sub';
        sub.textContent = ehLocal ? '(você)' : 'na sala';

        info.append(nome, sub);
        bloco.append(avatar, info);
        if (idSalaAtual && !ehLocal) {
            const mencionar = document.createElement('button');
            mencionar.type = 'button';
            mencionar.className = 'participant-mention-button';
            mencionar.textContent = '@';
            mencionar.title = `Mencionar ${participante.nome}`;
            mencionar.setAttribute('aria-label', `Mencionar ${participante.nome}`);
            mencionar.addEventListener('click', () => inserirMencaoParticipante(participante));
            bloco.append(mencionar);
        }
        listaParticipantes.append(bloco);
    }
    if (typeof atualizarSugestoesMencao === 'function') atualizarSugestoesMencao();
}

function adicionarSalaNaTela(sala) {
    salasNaTela.set(sala.id, sala);
    document.getElementById(`sala-${sala.id}`)?.remove();
    const item = document.createElement('li');
    item.id = `sala-${sala.id}`;
    item.style.cssText = 'background: #132230; padding: 10px; border-radius: 6px; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; border-left: 3px solid #39c5bb;';

    const quantidadeAssistindo = sala.espectadores ? Object.keys(sala.espectadores).length : 0;
    const detalhes = document.createElement('div');
    const nome = document.createElement('strong');
    nome.style.color = '#fff';
    nome.textContent = sala.nome;
    const descricao = document.createElement('small');
    descricao.style.color = '#8b9eb0';
    const contador = document.createElement('span');
    contador.id = `contagem-${sala.id}`;
    contador.textContent = String(quantidadeAssistindo);
    descricao.append(contador, ' assistindo');
    detalhes.append(nome, document.createElement('br'), descricao);

    const botaoEntrar = document.createElement('button');
    botaoEntrar.type = 'button';
    botaoEntrar.textContent = 'Assistir';
    botaoEntrar.style.cssText = 'background: #39c5bb; color: #04111a; border: none; padding: 6px 12px; border-radius: 4px; font-weight: bold; cursor: pointer;';
    botaoEntrar.addEventListener('click', evento => {
        botaoEntrar.disabled = true;
        botaoEntrar.textContent = 'Conectando...';
        entrarNaSala(sala.id, botaoEntrar, sala.nome);
    });

    item.append(detalhes, botaoEntrar);
    listaSalas.append(item);
}

async function transmitirTela() {
    const nomeDaSala = entradaNomeSala?.value.trim() || 'Show Hatsune Live';

    try {
        transmissaoTela = await navigator.mediaDevices.getDisplayMedia({
            video: {
                frameRate: { ideal: TAXA_MAXIMA_QUADROS, max: TAXA_MAXIMA_QUADROS },
                width: { ideal: 1280, max: 1280 },
                height: { ideal: 720, max: 720 }
            },
            audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        });

        video.srcObject = transmissaoTela;
        video.muted = true;
        if (palcoVazio) palcoVazio.style.display = 'none';

        transmitindo = true;
        anfitriao = true;
        botaoMicrofone.disabled = false;
        if (botaoParar) botaoParar.style.display = 'inline-block';
        if (tituloSala) tituloSala.textContent = nomeDaSala;
        if (distintivoSala) distintivoSala.textContent = 'Anfitrião';
        if (botaoSairSala) botaoSairSala.style.display = 'none';
        definirStatus('Criando a sala...');

        idSalaAtual = await connection.invoke('CriarSala', nomeDaSala, obterNomeExibicao());
        if (!idSalaAtual) throw new Error('Não foi possível criar a sala.');
        idSalaEntrada = idSalaAtual;
        atualizarPainelDireito();
        await inicializarChatSala();
        definirStatus(`Transmitindo: ${nomeDaSala}`);
        renderizarParticipantes();
        transmissaoTela.getVideoTracks()[0].addEventListener('ended', pararTransmissao, { once: true });
    } catch (erro) {
        console.error('Erro ao iniciar a transmissão:', erro);
        definirStatus(erro.message || 'Não foi possível iniciar a transmissão.');
        if (transmissaoTela) transmissaoTela.getTracks().forEach(track => track.stop());
        transmissaoTela = null;
        transmitindo = false;
        anfitriao = false;
        botaoMicrofone.disabled = true;
        if (botaoParar) botaoParar.style.display = 'none';
        if (palcoVazio) palcoVazio.style.display = 'flex';
        video.srcObject = null;
    }
}

async function entrarNaSala(idSala, botao, nome) {
    if (idSalaAtual || anfitriao) {
        botao.disabled = false;
        botao.textContent = 'Assistir';
        definirStatus('Saia da sala atual antes de entrar em outra.');
        return;
    }

    anfitriao = false;
    transmissaoRecebida = false;
    botaoEntradaSala = botao;
    idSalaAtual = idSala;
    participantesAtuais = [];
    if (tituloSala) tituloSala.textContent = nome;
    if (distintivoSala) distintivoSala.textContent = 'Espectador';
    if (palcoVazio) palcoVazio.style.display = 'none';
    definirStatus('Conectando à transmissão...');

    try {
        const entrou = await connection.invoke('EntrarSala', idSala, obterNomeExibicao());
        if (!entrou) throw new Error('Esta sala já não se encontra disponível.');

        idSalaEntrada = idSala;
        atualizarPainelDireito();
        await inicializarChatSala();
        if (botaoSairSala) botaoSairSala.style.display = 'inline-block';
        renderizarParticipantes();
        clearTimeout(tempoLimiteEntrada);
        if (!transmissaoRecebida) {
            tempoLimiteEntrada = setTimeout(async () => {
                definirStatus('A transmissão não respondeu. Tente entrar novamente.');
                await sairDaSala();
            }, 15000);
        }
    } catch (erro) {
        console.error('Erro ao entrar na sala:', erro);
        clearTimeout(tempoLimiteEntrada);
        idSalaAtual = null;
        idSalaEntrada = null;
        atualizarPainelDireito();
        if (botaoSairSala) botaoSairSala.style.display = 'none';
        if (palcoVazio) palcoVazio.style.display = 'flex';
        if (tituloSala) tituloSala.textContent = 'Lobby de transmissão';
        if (distintivoSala) distintivoSala.textContent = 'Ao vivo';
        botao.disabled = false;
        botao.textContent = 'Assistir';
        botaoEntradaSala = null;
        renderizarParticipantes();
        definirStatus(erro.message || 'Não foi possível entrar na sala.');
    }
}

async function sairDaSala(notificarServidor = true) {
    clearTimeout(tempoLimiteEntrada);
    if (idAnfitriao && conexoesPar[idAnfitriao]) {
        conexoesPar[idAnfitriao].close();
        delete conexoesPar[idAnfitriao];
    }
    if (idAnfitriao) {
        delete candidatosIcePendentes[idAnfitriao];
        delete transmissoesRemotas[idAnfitriao];
    }
    const idSalaParaSair = idSalaEntrada;
    idAnfitriao = null;
    idSalaEntrada = null;
    idSalaAtual = null;
    participantesAtuais = [];
    transmissaoRecebida = false;
    atualizarPainelDireito();
    limparChatSala();
    video.srcObject = null;
    if (palcoVazio) palcoVazio.style.display = 'flex';
    if (tituloSala) tituloSala.textContent = 'Lobby de transmissão';
    if (distintivoSala) distintivoSala.textContent = 'Ao vivo';
    if (botaoSairSala) botaoSairSala.style.display = 'none';

    if (notificarServidor && idSalaParaSair) {
        try {
            await connection.invoke('SairSala', idSalaParaSair);
        } catch (erro) {
            console.error('Erro ao sair da sala:', erro);
        }
    }

    if (botaoEntradaSala) {
        botaoEntradaSala.disabled = false;
        botaoEntradaSala.textContent = 'Assistir';
        botaoEntradaSala = null;
    }
    renderizarParticipantes();
}

async function pararTransmissao() {
    const idSalaParaExcluir = idSalaAtual;
    if (transmissaoTela) transmissaoTela.getTracks().forEach(track => track.stop());
    if (transmissaoMicrofone) transmissaoMicrofone.getTracks().forEach(track => track.stop());
    Object.values(conexoesPar).forEach(pc => pc.close());
    conexoesPar = {};
    remetentesMicrofone = {};
    transmissoesRemotas = {};
    candidatosIcePendentes = {};
    clearTimeout(tempoLimiteEntrada);

    transmissaoTela = null;
    transmissaoMicrofone = null;
    microfoneAtivo = false;
    transmitindo = false;
    anfitriao = false;
    idSalaEntrada = null;
    idSalaAtual = null;
    participantesAtuais = [];
    atualizarPainelDireito();
    limparChatSala();
    video.srcObject = null;
    botaoMicrofone.disabled = true;
    botaoMicrofone.setAttribute('aria-pressed', 'false');
    botaoMicrofone.textContent = '🎙️';
    botaoMicrofone.title = 'Microfone disponível durante a transmissão';
    if (botaoParar) botaoParar.style.display = 'none';
    if (palcoVazio) palcoVazio.style.display = 'flex';
    if (tituloSala) tituloSala.textContent = 'Lobby de transmissão';
    if (distintivoSala) distintivoSala.textContent = 'Ao vivo';
    if (botaoSairSala) botaoSairSala.style.display = 'none';
    definirStatus('Transmissão encerrada.');
    renderizarParticipantes();

    if (idSalaParaExcluir) {
        try {
            await connection.invoke('ExcluirSala', idSalaParaExcluir);
        } catch (erro) {
            console.error('Erro ao encerrar a sala no servidor:', erro);
            definirStatus('A transmissão foi encerrada localmente, mas não foi possível remover a sala do servidor.');
        }
    }
}

async function alternarMicrofone() {
    if (!anfitriao || !transmitindo) {
        definirStatus('Inicie uma transmissão para usar o microfone.');
        return;
    }

    try {
        if (!transmissaoMicrofone) {
            transmissaoMicrofone = await navigator.mediaDevices.getUserMedia({ audio: true });
        }
        const faixaMicrofone = transmissaoMicrofone.getAudioTracks()[0];
        if (!faixaMicrofone) throw new Error('Nenhum microfone foi encontrado.');

        microfoneAtivo = !microfoneAtivo;
        faixaMicrofone.enabled = microfoneAtivo;
        if (microfoneAtivo) {
            for (const remetente of Object.values(remetentesMicrofone)) {
                await remetente.replaceTrack(faixaMicrofone);
            }
        }
        botaoMicrofone.setAttribute('aria-pressed', String(microfoneAtivo));
        botaoMicrofone.textContent = microfoneAtivo ? '🎙️' : '🔇';
        botaoMicrofone.title = microfoneAtivo ? 'Desligar microfone' : 'Ligar microfone';
        botaoMicrofone.classList.toggle('danger', !microfoneAtivo);
        botaoMicrofone.classList.toggle('teal', microfoneAtivo);
        definirStatus(microfoneAtivo ? 'Microfone ligado.' : 'Microfone desligado.');
    } catch (erro) {
        microfoneAtivo = false;
        console.error('Não foi possível ativar o microfone:', erro);
        definirStatus(erro.message || 'Não foi possível acessar o microfone.');
    }
}

function atualizarVolume() {
    const volume = Number(controleVolume.value) / 100;
    video.volume = volume;
    volumeMutado = volume === 0;
    video.muted = volumeMutado;
    botaoOuvir.textContent = volumeMutado ? '🔇' : '🔊';
    botaoOuvir.title = volumeMutado ? 'Ativar áudio' : 'Silenciar áudio';
    botaoOuvir.setAttribute('aria-pressed', String(!volumeMutado));
}

function alternarAudio() {
    volumeMutado = !volumeMutado;
    if (!volumeMutado && Number(controleVolume.value) === 0) controleVolume.value = '80';
    video.volume = Number(controleVolume.value) / 100;
    video.muted = volumeMutado;
    botaoOuvir.textContent = volumeMutado ? '🔇' : '🔊';
    botaoOuvir.title = volumeMutado ? 'Ativar áudio' : 'Silenciar áudio';
    botaoOuvir.setAttribute('aria-pressed', String(!volumeMutado));
}

async function compartilharSala() {
    if (!idSalaAtual) {
        definirStatus('Entre ou crie uma sala antes de compartilhar o link.');
        return;
    }

    const url = new URL(window.location.href);
    url.searchParams.set('sala', idSalaAtual);
    try {
        await navigator.clipboard.writeText(url.toString());
        definirStatus('Link da sala copiado.');
    } catch (erro) {
        console.error('Não foi possível copiar o link:', erro);
        definirStatus(`Copie o link da sala: ${url.toString()}`);
    }
}

if (botaoIniciar) botaoIniciar.addEventListener('click', transmitirTela);
if (botaoParar) botaoParar.addEventListener('click', pararTransmissao);
if (botaoSairSala) botaoSairSala.addEventListener('click', () => {
    sairDaSala().then(() => definirStatus('Você saiu da sala.'));
});
if (botaoMicrofone) botaoMicrofone.addEventListener('click', alternarMicrofone);
if (botaoOuvir) botaoOuvir.addEventListener('click', alternarAudio);
if (controleVolume) controleVolume.addEventListener('input', atualizarVolume);
video.addEventListener('volumechange', () => {
    if (video.volume > 0) controleVolume.value = String(Math.round(video.volume * 100));
    volumeMutado = video.muted || video.volume === 0;
    botaoOuvir.textContent = volumeMutado ? '🔇' : '🔊';
    botaoOuvir.title = volumeMutado ? 'Ativar áudio' : 'Silenciar áudio';
    botaoOuvir.setAttribute('aria-pressed', String(!volumeMutado));
});
if (botaoCompartilharSala) botaoCompartilharSala.addEventListener('click', compartilharSala);

video.volume = Number(controleVolume.value) / 100;
video.muted = true;
atualizarPainelDireito();
atualizarPerfilNaTela();

connection.start().then(async () => {
    definirStatus('Pronto para iniciar ou assistir');
    renderizarParticipantes();
    await connection.invoke('ObterSalas');

    const idSalaLink = new URL(window.location.href).searchParams.get('sala');
    if (idSalaLink) {
        const botaoDaSala = document.getElementById(`sala-${idSalaLink}`);
        if (botaoDaSala) {
            const botao = botaoDaSala.querySelector('button');
            const sala = salasNaTela.get(idSalaLink);
            if (botao && sala) entrarNaSala(sala.id, botao, sala.nome);
        }
    }
}).catch(erro => {
    console.error('Erro de conexão SignalR:', erro);
    definirStatus('Não foi possível conectar ao servidor.');
});
