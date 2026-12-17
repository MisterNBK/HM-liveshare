const entradaChat = document.getElementById('entradaChat');
const botaoEnviarChat = document.getElementById('botaoEnviarChat');
const mensagensChat = document.getElementById('mensagensChat');

function sendChatMessage() {
    const text = entradaChat.value.trim();
    if (!text) {
        entradaChat.focus();
        return;
    }

    const emptyMsg = mensagensChat.querySelector('.chat-empty');
    if (emptyMsg) emptyMsg.remove();

    const message = document.createElement('p');
    message.className = 'chat-message';
    
    const time = document.createElement('time');
    const now = new Date();
    time.dateTime = now.toISOString();
    time.textContent = new Intl.DateTimeFormat('pt-BR', {
        hour: '2-digit',
        minute: '2-digit'
    }).format(now);
    
    const textNode = document.createTextNode(text);
    
    message.append(time, textNode);
    mensagensChat.append(message);
    
   
    mensagensChat.scrollTop = mensagensChat.scrollHeight;
    

    entradaChat.value = '';
    entradaChat.focus();
}


if (botaoEnviarChat) {
    botaoEnviarChat.addEventListener('click', sendChatMessage);
}

if (entradaChat) {
    entradaChat.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.isComposing) {
            event.preventDefault();
            sendChatMessage();
        }
    });
}
