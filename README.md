# Arquivo Cinza — Código Sombrio

Site de RPG de investigação, com fichas, campanhas, dados e área do mestre.

## Arquivos

- `index.html`: interface.
- `style.css`: estilos.
- `script.js`: lógica, autenticação e sincronização com Supabase.
- `ambiente.js`: áudio.
- `supabase/migrations/`: esquema do banco, políticas RLS e funções da campanha.

## Executar

Sirva a pasta com um servidor HTTP, como Live Server no VS Code. O JavaScript principal usa módulos.

## Imagens

Os recursos de imagem estão em `imagem/`, preservados no formato original.

- `logo.png`: logo da entrada e ícone da aba.
- `investigacao.jpg`: fundo da interface e do login.
- `fundo.jpg`: fundo da entrada.
- `inicio.png`, `investigacao.png`, `mestre.png` e `dados.png`: imagens de referência disponíveis no projeto. As telas desenhadas nessas imagens não substituem os controles interativos do site.

## Serviços externos

Supabase Auth e Postgres, biblioteca Three.js via CDN e áudio do YouTube. As tabelas compartilhadas usam RLS; fichas e registros são sincronizados pelo Supabase Realtime.

## Publicação com GitHub Pages

Este site é estático e pode ser publicado pelo GitHub Pages diretamente da branch `main`, pasta `/ (root)`.

1. Abra **Settings → Pages** neste repositório.
2. Em **Build and deployment**, escolha **Deploy from a branch**.
3. Selecione **main** e **/ (root)** e clique em **Save**.
4. O endereço será: https://gabrieljeremiasbr-web.github.io/arquivo-cinza/

A URL do Lovable não será necessária para acessar o site. Em **Supabase Dashboard → Authentication → URL Configuration**, defina o endereço publicado como Site URL e adicione-o à lista de Redirect URLs. O endereço atual é `https://arquivo-cinza-central.buffbongo4.chatgpt.site`.



## Painel reutilizável da mesa
Abra Área do mestre → Arquivo de investigação. Use Novo registro, selecione a categoria e salve. Tudo começa reservado. Liberar aos jogadores compartilha o registro inteiro, incluindo atributos e dificuldade; mantenha as informações secretas em outro registro reservado. Duplicar cria uma cópia reservada. Importar registros existentes copia casos, anotações e personagens presentes neste navegador, sem alterar os originais.

Sem campanha conectada, os registros e o histórico são rascunhos por conta neste navegador. Dados locais do endereço antigo não são transferidos automaticamente para o novo endereço. Conecte a campanha existente na configuração para usar registros compartilhados. Os dados animados ficam no painel; o histórico guarda as últimas 100 rolagens e mostra as 30 mais recentes.

### Contas e dados antigos
O login e as campanhas do Firebase não são importados automaticamente para o Supabase. Cada participante precisa criar uma conta nova no site. O Firebase antigo não é apagado. Dados locais deste navegador podem ser copiados para a nova conta quando a sessão antiga do Firebase ainda estiver salva; campanhas compartilhadas antigas precisam ser recriadas no Supabase.

### Manutenção
A extensão está em painel-mestre.js e painel-mestre.css. A integração ao Supabase está em script.js. As telas originais e o gerenciador de combate foram mantidos.
