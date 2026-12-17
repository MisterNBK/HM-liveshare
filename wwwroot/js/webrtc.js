const configuracaoRtc = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

connection.on('UsuarioEntrou', async idEspectador => {
    if (!anfitriao || !transmitindo) return;

    try {
        const pc = new RTCPeerConnection(configuracaoRtc);
        conexoesPar[idEspectador] = pc;
        transmissaoTela.getTracks().forEach(track => pc.addTrack(track, transmissaoTela));
        for (const remetente of pc.getSenders().filter(item => item.track?.kind === 'video')) {
            const parametros = remetente.getParameters();
            const codificacao = parametros.encodings[0];
            if (!codificacao) throw new Error('Não foi possível configurar o codificador de vídeo.');
            codificacao.maxBitrate = TAXA_MAXIMA_VIDEOBITRATE;
            codificacao.maxFramerate = TAXA_MAXIMA_QUADROS;
            parametros.degradationPreference = 'maintain-framerate';
            await remetente.setParameters(parametros);
        }

        const transceptorAudio = pc.addTransceiver('audio', { direction: 'sendonly' });
        remetentesMicrofone[idEspectador] = transceptorAudio.sender;
        if (microfoneAtivo && transmissaoMicrofone) {
            await transceptorAudio.sender.replaceTrack(transmissaoMicrofone.getAudioTracks()[0]);
        }

        pc.onicecandidate = evento => {
            if (evento.candidate) {
                connection.invoke('EnviarSinal', JSON.stringify({ type: 'ice', candidate: evento.candidate }), idEspectador)
                    .catch(erro => console.error('Falha ao enviar candidato ICE:', erro));
            }
        };

        const oferta = await pc.createOffer();
        await pc.setLocalDescription(oferta);
        await connection.invoke('EnviarSinal', JSON.stringify({ type: 'offer', offer: oferta }), idEspectador);
    } catch (erro) {
        console.error('Falha ao iniciar a transmissão para o participante:', erro);
        definirStatus('Não foi possível conectar um participante à transmissão.');
    }
});

connection.on('ReceberSinal', async (idRemetente, sinal) => {
    try {
        const dados = JSON.parse(sinal);

        if (dados.type === 'offer' && !anfitriao) {
            idAnfitriao = idRemetente;
            const pc = new RTCPeerConnection(configuracaoRtc);
            conexoesPar[idAnfitriao] = pc;
            transmissoesRemotas[idAnfitriao] = new MediaStream();

            pc.ontrack = evento => {
                const transmissaoRemota = transmissoesRemotas[idAnfitriao];
                const transmissaoOrigem = evento.streams[0];
                if (transmissaoOrigem) {
                    for (const faixa of transmissaoOrigem.getTracks()) {
                        if (!transmissaoRemota.getTracks().some(faixaExistente => faixaExistente.id === faixa.id)) {
                            transmissaoRemota.addTrack(faixa);
                        }
                    }
                } else if (!transmissaoRemota.getTracks().some(faixa => faixa.id === evento.track.id)) {
                    transmissaoRemota.addTrack(evento.track);
                }
                video.srcObject = transmissaoRemota;
                video.volume = Number(controleVolume.value) / 100;
                video.muted = volumeMutado;
                if (palcoVazio) palcoVazio.style.display = 'none';
                transmissaoRecebida = true;
                clearTimeout(tempoLimiteEntrada);
                definirStatus('Assistindo transmissão');
                video.play().catch(erro => console.warn('A reprodução automática foi bloqueada pelo navegador:', erro));
            };

            pc.onicecandidate = evento => {
                if (evento.candidate) {
                    connection.invoke('EnviarSinal', JSON.stringify({ type: 'ice', candidate: evento.candidate }), idAnfitriao)
                        .catch(erro => console.error('Falha ao enviar candidato ICE:', erro));
                }
            };

            await pc.setRemoteDescription(new RTCSessionDescription(dados.offer));
            await aplicarCandidatosPendentes(idAnfitriao, pc);
            const resposta = await pc.createAnswer();
            await pc.setLocalDescription(resposta);
            await connection.invoke('EnviarSinal', JSON.stringify({ type: 'answer', answer: resposta }), idAnfitriao);
        } else if (dados.type === 'answer' && anfitriao) {
            const pc = conexoesPar[idRemetente];
            if (pc) {
                await pc.setRemoteDescription(new RTCSessionDescription(dados.answer));
                await aplicarCandidatosPendentes(idRemetente, pc);
            }
        } else if (dados.type === 'ice') {
            const idConexao = anfitriao ? idRemetente : (idAnfitriao || idRemetente);
            const pc = conexoesPar[idConexao];
            if (pc && pc.remoteDescription) {
                await pc.addIceCandidate(new RTCIceCandidate(dados.candidate));
            } else {
                (candidatosIcePendentes[idConexao] ||= []).push(dados.candidate);
            }
        }
    } catch (erro) {
        console.error('Erro na negociação P2P:', erro);
        clearTimeout(tempoLimiteEntrada);
        if (!anfitriao) {
            definirStatus('Falha ao carregar a transmissão. Tente entrar novamente.');
            await sairDaSala();
        }
    }
});

async function aplicarCandidatosPendentes(idConexao, pc) {
    const candidatos = candidatosIcePendentes[idConexao] || [];
    delete candidatosIcePendentes[idConexao];
    for (const candidato of candidatos) {
        await pc.addIceCandidate(new RTCIceCandidate(candidato));
    }
}
