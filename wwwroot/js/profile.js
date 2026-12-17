const CHAVE_PERFIS_LOCAIS = 'perfisLocaisMiku';
const CHAVE_PERFIL_ATIVO = 'perfilAtivoMiku';
const botaoConta = document.getElementById('botaoConta');
const dialogoConta = document.getElementById('dialogoConta');
const formularioConta = document.getElementById('formularioConta');
const entradaNomeConta = document.getElementById('nomePerfil');
const entradaEmailConta = document.getElementById('emailPerfil');
const mensagemConta = document.getElementById('mensagemConta');
const botaoEntrarPerfil = document.getElementById('botaoEntrarPerfil');

function obterNomeConta() {
    return perfilAtual?.nome || 'Convidado';
}

function carregarPerfilAtual() {
    try {
        const perfil = JSON.parse(localStorage.getItem(CHAVE_PERFIL_ATIVO) || 'null');
        if (perfil && typeof perfil.nome === 'string' && typeof perfil.email === 'string') return perfil;

        const perfilLegado = JSON.parse(localStorage.getItem('mikuDemoCurrentProfile') || 'null');
        if (perfilLegado && typeof perfilLegado.name === 'string' && typeof perfilLegado.email === 'string') {
            return { nome: perfilLegado.name, email: perfilLegado.email };
        }
        return null;
    } catch (erro) {
        console.error('Não foi possível carregar o perfil local:', erro);
        return null;
    }
}

function carregarPerfis() {
    try {
        const perfis = JSON.parse(localStorage.getItem(CHAVE_PERFIS_LOCAIS) || '[]');
        if (Array.isArray(perfis) && perfis.every(perfil => perfil.nome && perfil.email)) return perfis;

        const perfisLegados = JSON.parse(localStorage.getItem('mikuDemoProfiles') || '[]');
        if (Array.isArray(perfisLegados)) {
            return perfisLegados
                .filter(perfil => typeof perfil.name === 'string' && typeof perfil.email === 'string')
                .map(perfil => ({ nome: perfil.name, email: perfil.email }));
        }
        return [];
    } catch (erro) {
        console.error('Não foi possível carregar os perfis locais:', erro);
        return [];
    }
}

function atualizarPerfilNaTela() {
    if (botaoConta) {
        botaoConta.textContent = perfilAtual ? `👤 ${perfilAtual.nome} · gerenciar perfil` : '➔ Criar conta ou entrar';
    }
    if (typeof renderizarParticipantes === 'function') renderizarParticipantes();
}

function abrirDialogoConta() {
    if (!dialogoConta) return;
    mensagemConta.textContent = '';
    entradaNomeConta.value = perfilAtual?.nome || '';
    entradaEmailConta.value = perfilAtual?.email || '';
    dialogoConta.showModal();
}

function persistirPerfil(perfil) {
    const perfis = carregarPerfis();
    const indiceConta = perfis.findIndex(item =>
        typeof item.email === 'string' && item.email.toLowerCase() === perfil.email.toLowerCase()
    );
    if (indiceConta === -1) perfis.push(perfil);
    else perfis[indiceConta] = perfil;

    localStorage.setItem(CHAVE_PERFIS_LOCAIS, JSON.stringify(perfis));
    localStorage.setItem(CHAVE_PERFIL_ATIVO, JSON.stringify(perfil));
    perfilAtual = perfil;
    atualizarPerfilNaTela();

    if (idSalaAtual) {
        connection.invoke('AtualizarNomeExibicao', idSalaAtual, perfil.nome)
            .catch(erro => console.error('Não foi possível atualizar o nome na sala:', erro));
    }
}

if (botaoConta) botaoConta.addEventListener('click', abrirDialogoConta);

if (formularioConta) {
    formularioConta.addEventListener('submit', evento => {
        evento.preventDefault();
        const nome = entradaNomeConta.value.trim();
        const email = entradaEmailConta.value.trim().toLowerCase();
        if (!nome || !email) {
            mensagemConta.textContent = 'Informe seu nome e e-mail.';
            return;
        }

        try {
            persistirPerfil({ nome: nome.slice(0, 32), email });
            dialogoConta.close();
            definirStatus(`Perfil local ativo: ${perfilAtual.nome}`);
        } catch (erro) {
            console.error('Não foi possível salvar o perfil local:', erro);
            mensagemConta.textContent = 'O navegador não permitiu salvar o perfil local.';
        }
    });
}

if (botaoEntrarPerfil) {
    botaoEntrarPerfil.addEventListener('click', () => {
        const email = entradaEmailConta.value.trim().toLowerCase();
        const perfil = carregarPerfis().find(item =>
            typeof item.email === 'string' && item.email.toLowerCase() === email
        );
        if (!perfil) {
            mensagemConta.textContent = 'Nenhum perfil local foi encontrado para este e-mail neste navegador.';
            return;
        }

        try {
            localStorage.setItem(CHAVE_PERFIL_ATIVO, JSON.stringify(perfil));
            perfilAtual = perfil;
            atualizarPerfilNaTela();
            dialogoConta.close();
            definirStatus(`Perfil local ativo: ${perfil.nome}`);
            if (idSalaAtual) {
                connection.invoke('AtualizarNomeExibicao', idSalaAtual, perfil.nome)
                    .catch(erro => console.error('Não foi possível atualizar o nome na sala:', erro));
            }
        } catch (erro) {
            console.error('Não foi possível ativar o perfil local:', erro);
            mensagemConta.textContent = 'O navegador não permitiu ativar o perfil local.';
        }
    });
}
