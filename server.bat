@echo off
title Gerenciador de Transmissao WebRTC
color 0A

echo =========================================
echo    INICIANDO SERVIDOR E TUNEL NGROK
echo =========================================
echo.

:: 1. Inicia o servidor C# em uma nova janela de terminal
echo [1/2] Compilando e iniciando o servidor C#...
start "Servidor C# (SignalR)" cmd /k "dotnet run"

:: 2. Aguarda 4 segundos para o .NET compilar e subir
timeout /t 4 /nobreak >nul

:: 3. Inicia o Ngrok na porta do seu projeto (ajuste a porta 5000 se o seu rodar em outra, como 5200 ou 7000)
echo [2/2] Conectando o Ngrok para gerar o link publico...
start "Tunnel Ngrok" cmd /k "ngrok http 5250"

echo.
echo =========================================
echo TUDO PRONTO! O servidor e o Ngrok estao rodando.
echo =========================================