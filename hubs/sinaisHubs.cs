using Microsoft.AspNetCore.SignalR;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace ServidorSinalizacao.Hubs
{

    public class Sala
    {
        public string Id { get; set; } = string.Empty;
        public string Nome { get; set; } = string.Empty;
        public string IdConexaoAnfitriao { get; set; } = string.Empty;
        public ConcurrentDictionary<string, byte> Espectadores { get; set; } = new();
        public ConcurrentDictionary<string, string> Participantes { get; set; } = new();
        public List<MensagemChat> MensagensChat { get; } = new();
        public object BloqueioMensagensChat { get; } = new();
    }

    public sealed class MensagemChat
    {
        public string Id { get; init; } = string.Empty;
        public string IdSala { get; init; } = string.Empty;
        public string IdRemetente { get; init; } = string.Empty;
        public string NomeRemetente { get; init; } = string.Empty;
        public bool EhAnfitriao { get; init; }
        public string Texto { get; init; } = string.Empty;
        public DateTimeOffset EnviadaEm { get; init; }
        public RespostaChat? Resposta { get; init; }
        public IReadOnlyList<MencaoChat> Mencoes { get; init; } = Array.Empty<MencaoChat>();
        public bool MencionaTodos { get; init; }
    }

    public sealed class MencaoChat
    {
        public string IdConexao { get; init; } = string.Empty;
        public string Nome { get; init; } = string.Empty;
    }

    public sealed class RespostaChat
    {
        public string Id { get; init; } = string.Empty;
        public string NomeRemetente { get; init; } = string.Empty;
        public string Texto { get; init; } = string.Empty;
    }

    internal sealed class LimiteMensagensChat
    {
        private readonly object _bloqueio = new();
        private readonly Queue<DateTimeOffset> _enviosRecentes = new();

        public bool PermitirEnvio(DateTimeOffset agora)
        {
            lock (_bloqueio)
            {
                while (_enviosRecentes.Count > 0 && _enviosRecentes.Peek() <= agora.AddSeconds(-5))
                    _enviosRecentes.Dequeue();

                if (_enviosRecentes.Count >= 6 ||
                    (_enviosRecentes.Count > 0 && agora - _enviosRecentes.Last() < TimeSpan.FromMilliseconds(500)))
                    return false;

                _enviosRecentes.Enqueue(agora);
                return true;
            }
        }
    }

    public class SignalingHub : Hub
    {

        private static readonly ConcurrentDictionary<string, Sala> _salas = new();
        private static readonly ConcurrentDictionary<string, string> _salasPorConexao = new();
        private static readonly ConcurrentDictionary<string, LimiteMensagensChat> _limitesMensagensChat = new();

        public async Task<string> CriarSala(string nomeSala, string nomeExibicao)
        {
            var nomeNormalizado = NormalizarTexto(nomeSala, "Sala sem nome", 60);
            var salaId = Guid.NewGuid().ToString("N");

            var newSala = new Sala
            {
                Id = salaId,
                Nome = nomeNormalizado,
                IdConexaoAnfitriao = Context.ConnectionId
            };

            newSala.Participantes[Context.ConnectionId] = NormalizarNome(nomeExibicao);
            if (!_salas.TryAdd(salaId, newSala))
                return string.Empty;

            _salasPorConexao[Context.ConnectionId] = salaId;
            await Groups.AddToGroupAsync(Context.ConnectionId, salaId);
            await Clients.All.SendAsync("SalaCriada", newSala);
            await NotificarParticipantes(newSala);
            return salaId;
        }

        public async Task ObterSalas()
        {
            await Clients.Caller.SendAsync("AtualizarSalas", _salas.Values.ToList());
        }

        public async Task<bool> EntrarSala(string idSala, string nomeExibicao)
        {
            if (string.IsNullOrWhiteSpace(idSala) ||
                !_salas.TryGetValue(idSala, out var sala) ||
                sala.IdConexaoAnfitriao == Context.ConnectionId ||
                !sala.Espectadores.TryAdd(Context.ConnectionId, 0))
                return false;

            sala.Participantes[Context.ConnectionId] = NormalizarNome(nomeExibicao);
            _salasPorConexao[Context.ConnectionId] = idSala;
            await Groups.AddToGroupAsync(Context.ConnectionId, idSala);
            await Clients.Client(sala.IdConexaoAnfitriao).SendAsync("UsuarioEntrou", Context.ConnectionId);
            await NotificarParticipantes(sala);
            await Clients.All.SendAsync("ContagemEspectadoresAlterada", idSala, sala.Espectadores.Count);
            return true;
        }

        public async Task SairSala(string idSala)
        {
            if (string.IsNullOrWhiteSpace(idSala) ||
                !_salas.TryGetValue(idSala, out var sala) ||
                !sala.Espectadores.TryRemove(Context.ConnectionId, out _))
                return;

            _salasPorConexao.TryRemove(Context.ConnectionId, out _);
            sala.Participantes.TryRemove(Context.ConnectionId, out _);
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, idSala);
            await NotificarParticipantes(sala);
            await Clients.All.SendAsync("ContagemEspectadoresAlterada", idSala, sala.Espectadores.Count);
        }

        public async Task AtualizarNomeExibicao(string idSala, string nomeExibicao)
        {
            if (_salas.TryGetValue(idSala, out var sala) &&
                sala.Participantes.ContainsKey(Context.ConnectionId))
            {
                sala.Participantes[Context.ConnectionId] = NormalizarNome(nomeExibicao);
                await NotificarParticipantes(sala);
            }
        }

        public async Task<bool> EnviarMensagemChat(string? texto, string? idResposta, List<string>? idsMencionados = null, bool mencionarTodos = false)
        {
            if (string.IsNullOrWhiteSpace(texto))
                return false;

            var textoNormalizado = texto.Trim();
            if (textoNormalizado.Length > 500 ||
                !_salasPorConexao.TryGetValue(Context.ConnectionId, out var idSala) ||
                !_salas.TryGetValue(idSala, out var sala) ||
                !sala.Participantes.TryGetValue(Context.ConnectionId, out var nomeRemetente))
                return false;

            var agora = DateTimeOffset.UtcNow;
            var limite = _limitesMensagensChat.GetOrAdd(Context.ConnectionId, _ => new LimiteMensagensChat());
            if (!limite.PermitirEnvio(agora))
                return false;

            // O cliente envia apenas os IDs escolhidos. O servidor confere nome,
            // participação na sala e presença literal do marcador no texto.
            var mencoesValidadas = new List<MencaoChat>();
            foreach (var id in (idsMencionados ?? new List<string>()).Where(x => !string.IsNullOrEmpty(x)).Distinct().Take(20))
            {
                if (sala.Participantes.TryGetValue(id, out var nomeMencionado) &&
                    ContemMarcacao(textoNormalizado, nomeMencionado))
                    mencoesValidadas.Add(new MencaoChat { IdConexao = id, Nome = nomeMencionado });
            }
            var mencionaTodosValidado = mencionarTodos &&
                sala.IdConexaoAnfitriao == Context.ConnectionId &&
                ContemMarcacao(textoNormalizado, "everyone");

            RespostaChat? resposta = null;
            MensagemChat mensagem;
            lock (sala.BloqueioMensagensChat)
            {
                if (!string.IsNullOrEmpty(idResposta))
                {
                    var mensagemRespondida = sala.MensagensChat.FirstOrDefault(item => item.Id == idResposta);
                    if (mensagemRespondida != null)
                    {
                        resposta = new RespostaChat
                        {
                            Id = mensagemRespondida.Id,
                            NomeRemetente = mensagemRespondida.NomeRemetente,
                            Texto = mensagemRespondida.Texto
                        };
                    }
                }

                mensagem = new MensagemChat
                {
                    Id = Guid.NewGuid().ToString("N"),
                    IdSala = sala.Id,
                    IdRemetente = Context.ConnectionId,
                    NomeRemetente = nomeRemetente,
                    EhAnfitriao = sala.IdConexaoAnfitriao == Context.ConnectionId,
                    Texto = textoNormalizado,
                    EnviadaEm = agora,
                    Resposta = resposta,
                    Mencoes = mencoesValidadas,
                    MencionaTodos = mencionaTodosValidado
                };
                sala.MensagensChat.Add(mensagem);
                if (sala.MensagensChat.Count > 100)
                    sala.MensagensChat.RemoveAt(0);
            }

            await Clients.Group(sala.Id).SendAsync("NovaMensagemChat", mensagem);
            return true;
        }

        public async Task ObterHistoricoChat()
        {
            if (!_salasPorConexao.TryGetValue(Context.ConnectionId, out var idSala) ||
                !_salas.TryGetValue(idSala, out var sala) ||
                !sala.Participantes.ContainsKey(Context.ConnectionId))
                return;

            MensagemChat[] historico;
            lock (sala.BloqueioMensagensChat)
                historico = sala.MensagensChat.ToArray();

            await Clients.Caller.SendAsync("HistoricoChatRecebido", sala.Id, historico);
        }

        public async Task AtualizarDigitacao(bool estaDigitando)
        {
            if (!_salasPorConexao.TryGetValue(Context.ConnectionId, out var idSala) ||
                !_salas.TryGetValue(idSala, out var sala) ||
                !sala.Participantes.TryGetValue(Context.ConnectionId, out var nome))
                return;

            await Clients.OthersInGroup(sala.Id)
                .SendAsync("UsuarioDigitando", sala.Id, Context.ConnectionId, nome, estaDigitando);
        }

        public async Task<bool> ExcluirMensagemChat(string idMensagem)
        {
            if (string.IsNullOrWhiteSpace(idMensagem) ||
                !_salasPorConexao.TryGetValue(Context.ConnectionId, out var idSala) ||
                !_salas.TryGetValue(idSala, out var sala) ||
                sala.IdConexaoAnfitriao != Context.ConnectionId)
                return false;

            var removida = false;
            lock (sala.BloqueioMensagensChat)
            {
                var indice = sala.MensagensChat.FindIndex(item => item.Id == idMensagem);
                if (indice >= 0)
                {
                    sala.MensagensChat.RemoveAt(indice);
                    removida = true;
                }
            }

            if (!removida)
                return false;

            await Clients.Group(sala.Id).SendAsync("MensagemChatExcluida", sala.Id, idMensagem);
            return true;
        }

        public async Task EnviarSinal(string sinal, string idConexaoDestino)
        {
            if (string.IsNullOrEmpty(sinal) || string.IsNullOrEmpty(idConexaoDestino) ||
                sinal.Length > 128_000)
                return;

            if (!_salasPorConexao.TryGetValue(Context.ConnectionId, out var idSalaRemetente) ||
                !_salas.TryGetValue(idSalaRemetente, out var sala) ||
                !_salasPorConexao.TryGetValue(idConexaoDestino, out var idSalaDestino) ||
                idSalaRemetente != idSalaDestino)
                return;

            await Clients.Client(idConexaoDestino).SendAsync("ReceberSinal", Context.ConnectionId, sinal);
        }

        public override async Task OnDisconnectedAsync(Exception? exception)
        {
            _limitesMensagensChat.TryRemove(Context.ConnectionId, out _);
            _salasPorConexao.TryRemove(Context.ConnectionId, out var idSala);
            _salas.TryGetValue(idSala ?? string.Empty, out var sala);
            var salaParaRemover = sala != null && sala.IdConexaoAnfitriao == Context.ConnectionId ? sala : null;

            if (salaParaRemover != null)
            {
                _salas.TryRemove(salaParaRemover.Id, out _);
                foreach (var idConexaoParticipante in salaParaRemover.Participantes.Keys)
                {
                    _salasPorConexao.TryRemove(idConexaoParticipante, out _);
                    if (idConexaoParticipante != Context.ConnectionId)
                        await Groups.RemoveFromGroupAsync(idConexaoParticipante, salaParaRemover.Id);
                }

                await Clients.All.SendAsync("SalaDestruida", salaParaRemover.Id);
                await Clients.All.SendAsync("AtualizarSalas", _salas.Values.ToList());
            }
            else
            {
                if (sala != null)
                {
                    sala.Espectadores.TryRemove(Context.ConnectionId, out _);
                    sala.Participantes.TryRemove(Context.ConnectionId, out _);
                    await NotificarParticipantes(sala);
                    await Clients.All.SendAsync("ContagemEspectadoresAlterada", sala.Id, sala.Espectadores.Count);
                }
            }
            await base.OnDisconnectedAsync(exception);
        }
        public async Task ExcluirSala(string idSala)
        {
            if (string.IsNullOrWhiteSpace(idSala) ||
                !_salas.TryGetValue(idSala, out var sala) ||
                sala.IdConexaoAnfitriao != Context.ConnectionId ||
                !_salas.TryRemove(idSala, out var salaRemovida))
                return;

            foreach (var idConexaoParticipante in salaRemovida.Participantes.Keys)
            {
                _salasPorConexao.TryRemove(idConexaoParticipante, out _);
                await Groups.RemoveFromGroupAsync(idConexaoParticipante, salaRemovida.Id);
            }

            await Clients.All.SendAsync("SalaDestruida", salaRemovida.Id);
            await Clients.All.SendAsync("AtualizarSalas", _salas.Values.ToList());
        }

        private static bool ContemMarcacao(string texto, string nome)
        {
            var marcador = "@" + nome;
            var inicio = 0;
            while ((inicio = texto.IndexOf(marcador, inicio, StringComparison.OrdinalIgnoreCase)) >= 0)
            {
                var fim = inicio + marcador.Length;
                var antes = inicio == 0 || (!char.IsLetterOrDigit(texto[inicio - 1]) && texto[inicio - 1] != '_');
                var depois = fim == texto.Length || (!char.IsLetterOrDigit(texto[fim]) && texto[fim] != '_');
                if (antes && depois) return true;
                inicio = fim;
            }
            return false;
        }

        private static string NormalizarNome(string? nomeExibicao)
        {
            var nome = string.IsNullOrWhiteSpace(nomeExibicao) ? "Convidado" : nomeExibicao.Trim();
            return nome.Length > 32 ? nome[..32] : nome;
        }

        private static string NormalizarTexto(string? texto, string valorPadrao, int tamanhoMaximo)
        {
            var normalizado = string.IsNullOrWhiteSpace(texto) ? valorPadrao : texto.Trim();
            return normalizado.Length > tamanhoMaximo ? normalizado[..tamanhoMaximo] : normalizado;
        }

        private async Task NotificarParticipantes(Sala sala)
        {
            var participantes = sala.Participantes
                .Select(participante => new { idConexao = participante.Key, nome = participante.Value })
                .ToList();
            await Clients.Group(sala.Id).SendAsync("ParticipantesAlterados", sala.Id, participantes);
        }
    }
}