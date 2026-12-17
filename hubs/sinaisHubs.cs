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
    }

    public class SignalingHub : Hub
    {

        private static readonly ConcurrentDictionary<string, Sala> _salas = new();
        private static readonly ConcurrentDictionary<string, string> _salasPorConexao = new();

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