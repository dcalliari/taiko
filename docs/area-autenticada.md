# Área de alunos e instrutores

Parte fechada do site do Grupo Kodon Amazon Taiko. O instrutor monta turmas, escreve as fichas das músicas e acompanha quem já aprendeu o quê. O aluno entra por convite, lê a ficha, toca no player, baixa o PDF e marca o próprio progresso. O admin cuida de quem é instrutor e de quem está bloqueado.

A ficha em si (formato de texto, desenho, PDF e reprodução) é do motor de notação e está em [notacao.md](notacao.md). Este documento cobre o que fica em volta: contas, turmas, fichários, versões, permissões e o que configurar para colocar no ar.

## 1. Papéis e caminho de cada um

| Papel       | O que faz                                                                                                          |
| ----------- | ------------------------------------------------------------------------------------------------------------------ |
| `aluno`     | entra em turmas por convite, lê os fichários publicados nelas, toca, baixa o PDF e marca o progresso               |
| `instrutor` | cria turmas e convites, monta fichários e fichas, publica versões, publica fichários nas turmas e vê o progresso   |
| `admin`     | tudo o que o instrutor faz, em qualquer turma e fichário, e mais a tela de usuários: muda papéis e bloqueia contas |

Toda conta nasce `aluno`. Cada usuário tem exatamente um papel, e o banco recusa qualquer valor fora desses três.

Um instrutor também pode ser aluno: se entrar pelo convite na turma de um colega, lê e marca progresso lá como qualquer aluno.

## 2. Rotas

Todas existem em português (sem prefixo) e em japonês (`/ja`).

| Rota                       | Quem             | O quê                                                                |
| -------------------------- | ---------------- | -------------------------------------------------------------------- |
| `/entrar`, `/cadastro`     | qualquer um      | entrada e criação de conta, só com e-mail e senha                    |
| `/verificar-email`         | qualquer um      | aviso de que o link de confirmação foi enviado                       |
| `/recuperar-senha`         | qualquer um      | pede o link de redefinição                                           |
| `/redefinir-senha`         | quem tem o link  | define a senha nova                                                  |
| `/convite/[token]`         | quem tem o link  | mostra a turma e deixa entrar nela                                   |
| `/area`                    | logado           | início: as turmas que a pessoa conduz e as que frequenta             |
| `/area/turmas`             | instrutor, admin | lista e criação de turmas                                            |
| `/area/turmas/[id]`        | quem é da turma  | o aluno vê os fichários; quem conduz vê alunos, convites e progresso |
| `/area/ficharios`          | instrutor, admin | a biblioteca: os fichários próprios e os dos colegas                 |
| `/area/ficharios/[id]`     | quem pode ler    | as fichas do fichário; o dono organiza, duplica, move e publica      |
| `/area/fichas/[id]`        | quem pode ler    | a ficha publicada: folha, player, grade de tempos, PDF e progresso   |
| `/area/fichas/[id]/editar` | dono, admin      | editor de texto com prévia, publicação de versões e histórico        |
| `/area/usuarios`           | admin            | busca de usuários, papel e bloqueio                                  |
| `/area/conta`              | logado           | nome e senha                                                         |
| `/api/auth/*`              | biblioteca       | links enviados por e-mail e os demais endpoints do Better Auth       |

## 3. Quem pode o quê

As regras são funções puras em `src/lib/area/authorization.ts`, e esse é o único lugar para ler ou mudar uma permissão. Cada função de domínio (`src/lib/area/*.ts`) carrega os fatos de que a regra precisa e pergunta a ela antes de ler ou gravar. Páginas e ações do servidor só chamam essas funções: não há consulta ao banco fora delas.

Pontos que valem saber:

- **A checagem é sempre no servidor.** O `src/proxy.ts` só antecipa o redirecionamento ao login de quem não tem cookie, para o destino não se perder. Ter o cookie não prova nada: cada página e cada ação chama `requireActor`, que lê a sessão do banco.
- **Papel e bloqueio valem na requisição seguinte.** A sessão é relida a cada requisição, então rebaixar ou bloquear alguém não espera a pessoa sair e entrar de novo. Bloquear também encerra as sessões abertas.
- **Negado e inexistente respondem igual.** Uma página de recurso que a pessoa não pode ver devolve 404, a mesma resposta de um id que não existe. Assim a URL não confirma que um id é válido.
- **Rascunho é privado.** Só o dono do fichário e o admin leem o rascunho e o histórico. Todos os outros, inclusive os demais instrutores, leem apenas a versão publicada.
- **Ninguém mexe no próprio acesso.** O admin não muda o próprio papel nem se bloqueia. Isso garante que sempre exista um admin.
- **A administração não existe por HTTP.** Os endpoints de administração do Better Auth estão desligados (`disabledPaths`) e só são chamados pelas ações do servidor, que aplicam também as regras da área. Personificar, definir senha de terceiros e excluir contas não são permitidos a nenhum papel.

### Decisão de produto: a biblioteca é compartilhada

Qualquer instrutor lê a versão publicada de qualquer ficha do grupo, duplica para um fichário seu e publica um fichário de um colega nas próprias turmas. Edição, rascunhos e histórico ficam só com o dono e com o admin.

A alternativa mais fechada (cada instrutor só vê o que é seu) é trocar `canBrowseLibrary` em `authorization.ts`; os testes de `authorization.test.ts` dizem o que mais precisa acompanhar.

## 4. Turmas e convites

A turma é do instrutor que a criou. Há dois tipos de convite, na mesma tabela:

| Tipo    | Vale para                       | Validade | Como chega                                         |
| ------- | ------------------------------- | -------- | -------------------------------------------------- |
| `link`  | quantas pessoas abrirem         | 30 dias  | o instrutor copia o link na hora em que o gera     |
| `email` | a conta daquele e-mail, uma vez | 14 dias  | o site envia a mensagem para cada endereço listado |

O banco guarda só o hash do token. O link aparece uma única vez, quando é criado, e não dá para recuperá-lo depois: se for perdido, gera-se outro. Convidar de novo o mesmo e-mail cancela o convite anterior que ainda não foi usado, mas só depois que a mensagem nova foi enviada. Se o envio falhar no meio de uma lista, os convites já entregues continuam valendo, o que falhou é cancelado, os endereços restantes ficam sem convite novo (e com o anterior, se tinham) e o instrutor vê quais foram. Qualquer convite pode ser revogado.

O convite por e-mail só é aceito pela conta cujo e-mail é o endereço convidado (maiúsculas e minúsculas não contam). Se o link for repassado, quem o abrir com outra conta vê o aviso de que o convite é de outro e-mail e não entra na turma. O aviso traz um botão que encerra a sessão e volta ao mesmo convite, de onde a pessoa entra ou cria a conta do endereço convidado. O convite por link não tem destinatário: vale para quem o tiver.

Quem abre o convite sem conta é levado a criar uma (ou a entrar) e volta ao convite depois de confirmar o e-mail.

## 5. Fichários, fichas e versões

- Um **fichário** é uma coleção ordenada de fichas, com um dono.
- Uma **ficha** tem um **rascunho** (a cópia de trabalho) e zero ou mais **versões** publicadas. Publicar congela o rascunho como a versão seguinte. Alunos e colegas leem sempre a versão atual.
- **Restaurar** uma versão antiga a traz de volta para o rascunho. O histórico continua linear: a versão restaurada só chega aos leitores quando for publicada como uma versão nova.
- **Publicar o fichário em uma turma** é o que o torna visível aos alunos dela. Dentro dele, só aparecem as fichas que já têm versão publicada.
- **Duplicar** copia a ficha para um fichário de quem age: a partir do rascunho, se o fichário de origem for dele, ou da versão publicada, se for de um colega. **Mover** leva a ficha com o histórico para outro fichário do mesmo dono.
- **Progresso** é do aluno em cada ficha: não iniciada, praticando ou aprendida. O instrutor vê a tabela de alunos contra fichas na página da turma.

### O conteúdo da ficha

O conteúdo é a música do motor de notação (`Song`, de `src/lib/notacao/model.ts`), guardada como JSON nas colunas `ficha.draft` e `ficha_version.content`. Toda entrada passa por `fichaContentSchema`, que é o `songSchema` do motor mais dois limites da área: título com até 200 caracteres e texto com até 50 000.

`src/lib/area/ficha-content.ts` é a única ponte entre a área e o motor. O resto guarda, versiona e serve o conteúdo sem olhar dentro, e `src/components/area/FichaContentView.tsx` é o único componente que o desenha, com o `TaikoSheetPlayer`.

O instrutor escreve no formato de texto do grupo, descrito em [notacao.md](notacao.md), com a folha e o player ao lado. Consequências de guardar o modelo e não o texto:

- **Comentários não são guardados.** Linhas que começam com `#` somem ao salvar. O editor avisa disso.
- **O texto volta na forma canônica.** Ao reabrir a ficha, o editor mostra o que `serializeSong` escreve, que pode diferir em espaços e ordem do que foi digitado.
- **Só se salva o que fecha.** Um texto com erro não vira rascunho. O editor aponta a linha de cada problema e mantém na tela a folha do último texto válido.

Uma ficha nova pode nascer em branco ou de um modelo: a Miyake e a Ichigo que o motor traz em `src/lib/notacao/musicas/`. Os modelos ficam em `src/lib/area/ficha-templates.ts`.

Limite herdado do motor: o PDF usa as fontes padrão, então um título em japonês sai com `?` no arquivo baixado. Na tela ele aparece certo.

## 6. Onde está cada coisa

```
src/
  lib/area/
    roles.ts               os três papéis
    authorization.ts       todas as regras de acesso, puras
    turmas.ts, invites.ts  turmas, matrículas e convites
    ficharios.ts           fichários e publicação em turmas
    fichas.ts              rascunho, versões, duplicar, mover, ordenar
    progress.ts            progresso do aluno e da turma
    users.ts               listagem para a tela de administração
    ficha-content.ts       ponte com o motor de notação
    ficha-templates.ts     modelos de ficha nova
    errors.ts, loaders.ts  erros de domínio e carregadores compartilhados
  lib/auth/
    create-auth.ts         configuração do Better Auth, sem dependência do Next
    index.ts               a instância da aplicação
    session.ts             quem está logado nesta requisição
    area-guard.ts          redirecionamento ao login e destino pós-login
  lib/email/
    transport.ts           para onde o e-mail vai
    messages.ts            os textos das mensagens, em pt e ja
  actions/                 ações do servidor: validam o formulário e chamam o domínio
  app/[locale]/area/       telas da área
  app/[locale]/(site)/     entrar, cadastro, senha e convite
  components/area/         componentes das telas
  db/schema/auth.ts        tabelas do Better Auth
  db/schema/area.ts        turmas, convites, fichários, fichas, versões, progresso
scripts/set-role.mjs       define o papel de uma conta direto no banco
```

## 7. Colocando no ar

### Variáveis de ambiente

| Variável               | Obrigatória  | Descrição                                                                                                                                                            |
| ---------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`   | sim          | Assina os cookies de sessão. Pelo menos 32 caracteres. Gere com `openssl rand -base64 32`. Trocar o valor encerra todas as sessões.                                  |
| `NEXT_PUBLIC_SITE_URL` | sim          | Já existia. Na área, é a origem dos links enviados por e-mail e a única origem de onde a autenticação aceita requisições.                                            |
| `EMAIL_TRANSPORT`      | não          | `resend` envia de verdade; `console` imprime as mensagens em vez de enviar; `file` grava em `EMAIL_FILE`. Sem valor: console em desenvolvimento, recusa em produção. |
| `RESEND_API_KEY`       | com `resend` | Chave de API do Resend. É um segredo.                                                                                                                                |
| `EMAIL_FROM`           | com `resend` | Remetente, de um domínio verificado no Resend: `Kodon Taiko <nao-responda@seu-dominio>` ou só o endereço.                                                            |
| `EMAIL_FILE`           | não          | Caminho do arquivo quando `EMAIL_TRANSPORT=file`. Usado pelos testes de fluxo.                                                                                       |
| `AUTH_RATE_LIMIT`      | não          | `on` (padrão) ou `off`. Só os testes de fluxo desligam.                                                                                                              |

Em produção a aplicação recusa subir com o `BETTER_AUTH_SECRET` de exemplo do `.env.example`.

`NEXT_PUBLIC_SITE_URL` precisa ser exatamente o endereço pelo qual as pessoas acessam o site. Se o site for aberto por outro domínio (um endereço de preview, por exemplo), entrar e cadastrar respondem com erro, porque a autenticação confere a origem.

### Banco

As tabelas da área estão nas migrations de `drizzle/`. `npm run db:migrate` aplica.

### O primeiro admin

Não há tela para criar o primeiro admin, de propósito. A pessoa se cadastra pelo site, confirma o e-mail e então alguém com acesso ao banco roda:

```bash
DATABASE_URL=postgres://... node scripts/set-role.mjs maria@exemplo.com admin
```

Localmente, com o `.env.local` já preenchido: `node --env-file=.env.local scripts/set-role.mjs maria@exemplo.com admin`.

O script só aceita contas com e-mail confirmado e papéis válidos. Daí em diante os papéis são geridos em `/area/usuarios`.

### E-mail: envio pelo Resend

O site envia três mensagens: confirmação de conta, redefinição de senha e convite para turma. Os textos estão prontos em pt e ja (`src/lib/email/messages.ts`), em texto puro.

O envio real é feito pelo [Resend](https://resend.com), pela API HTTP dele (`resendTransport`, em `src/lib/email/transport.ts`). Para ligar:

1. Crie a conta no Resend e, em Domains, adicione o domínio de envio (o do site ou um subdomínio, como `mail.seu-dominio`).
2. Crie no DNS do domínio os registros que o Resend mostrar (SPF e DKIM) e espere o domínio aparecer como verificado. Sem isso o Resend recusa qualquer remetente desse domínio, e nenhuma mensagem sai.
3. Em API Keys, crie uma chave com permissão de envio.
4. No host, defina as três variáveis juntas:

   ```bash
   EMAIL_TRANSPORT=resend
   RESEND_API_KEY=re_...
   EMAIL_FROM=Kodon Taiko <nao-responda@seu-dominio>
   ```

5. Faça um novo deploy e crie uma conta de teste para conferir que a confirmação chega.

A configuração é conferida na inicialização. A aplicação recusa subir com `EMAIL_TRANSPORT=resend` sem `RESEND_API_KEY` ou sem `EMAIL_FROM`, e com um `EMAIL_FROM` que não seja `endereco@dominio` ou `Nome <endereco@dominio>`. A chave e o remetente sozinhos não ligam o envio: é `EMAIL_TRANSPORT=resend` que liga.

Sem `EMAIL_TRANSPORT`:

- Em desenvolvimento, as mensagens saem no console do servidor, com os links.
- Em produção, nada é enviado: o cadastro e o pedido de redefinição de senha respondem que o envio de e-mail não está configurado, e o convite por e-mail é cancelado com aviso (um convite anterior do mesmo endereço continua valendo). O convite por link continua funcionando, mas ninguém consegue criar conta, porque a conta depende da confirmação por e-mail.

`EMAIL_TRANSPORT=console` em produção faz as mensagens saírem no log do servidor. Serve para um teste controlado, não para uso real: os links de confirmação e de redefinição ficam visíveis a quem lê o log. Com `resend`, nenhuma mensagem nem link vai para o log.

Quando o Resend responde 429 (limite de requisições), o `send` espera o `retry-after` (ou meio segundo, sem o cabeçalho; nunca mais de 2 segundos por espera) e tenta de novo, até 3 tentativas por mensagem. Quando o Resend recusa a mensagem, não responde em 10 segundos ou a rede falha, o `send` lança erro com o status e o motivo dado pelo provedor, sem o conteúdo da mensagem. No convite por e-mail a falha cancela só o convite que não saiu, encerra o lote e mostra ao instrutor os endereços que ficaram sem convite novo. Na confirmação de conta e na redefinição de senha a biblioteca envia em segundo plano: a falha aparece só no log do servidor (`Failed to run background task`), então vale monitorar essa linha.

Para trocar de provedor (Amazon SES, Postmark, SMTP):

1. Em `src/lib/email/transport.ts`, escreva uma função que devolve um `EmailTransport` (`available: true` e um `send` que entrega `to`, `subject` e `text` e lança erro quando o provedor recusa) e acrescente o caso em `createEmailTransport`.
2. Em `src/env.ts`, acrescente o nome do provedor às opções de `EMAIL_TRANSPORT` e as variáveis dele. Documente no `.env.example`.

### Limite de tentativas

Entrar, cadastrar e trocar senha aceitam 3 tentativas a cada 10 segundos por endereço IP. Pedidos de redefinição de senha, 3 por minuto. O restante da autenticação, 100 a cada 10 segundos. São os padrões do Better Auth, guardados na tabela `rate_limit` para valerem entre instâncias. Quem passa do limite vê "Muitas tentativas".

As ações do servidor chamam a autenticação pela mesma porta das requisições HTTP (`callAuthEndpoint`), e não por `auth.api`, justamente para que esse limite se aplique: chamadas diretas à biblioteca pulam o roteador, e o limite mora nele.

O IP vem do cabeçalho `x-forwarded-for`, e só é aceito quando traz um único endereço. É o que a Vercel entrega. Atrás de outro proxy que acrescente endereços ao cabeçalho, configure `advanced.ipAddress` (`trustedProxies` ou `ipAddressHeaders`) em `src/lib/auth/create-auth.ts`. Sem um IP confiável, todas as pessoas dividem um único limite por rota, e o log avisa disso uma vez.

### Sessões e senhas

Padrões do Better Auth: a sessão dura 7 dias e é renovada a cada dia de uso; a senha tem de 8 a 128 caracteres; os links de confirmação e de redefinição valem por 1 hora. Redefinir ou trocar a senha encerra as outras sessões da conta. Login social está desligado: não há nenhum provedor configurado.

## 8. Testes

```bash
npm test             # regras de acesso, domínio, autenticação e e-mail
npm run test:e2e     # fluxos no navegador, contra o build de produção
```

Os testes de unidade usam um Postgres em memória com as migrations reais. Cobrem a matriz de permissões inteira, cada função de domínio com os casos de acesso negado, a autenticação (confirmação, redefinição, papéis, bloqueio, limite de tentativas) e os transportes de e-mail.

Os testes de fluxo criam as contas pela interface e confirmam pelo link do e-mail, que o servidor grava em um arquivo. Cobrem:

- `e2e/area-fluxo.spec.ts`: do convite ao progresso (o instrutor monta turma e ficha da Miyake, o aluno entra, toca, baixa o PDF e marca o progresso), versões e restauração, exclusões com confirmação e erros do editor.
- `e2e/area-acesso.spec.ts`: quem não tem sessão, recuperação de senha, tudo o que aluno e instrutor não podem alcançar, convites usados e revogados, administração de usuários e o fluxo em japonês.
- `e2e/area-acessibilidade.spec.ts`: axe (WCAG 2.1 AA) em todas as telas da área, com e sem sessão, e a CSP sem violações.

O servidor sob teste roda com `AUTH_RATE_LIMIT=off`, porque os testes entram muito mais rápido que uma pessoa. O limite em si é coberto nos testes de unidade.

## 9. Próximas etapas sugeridas

Nada disto foi construído. Ficam registradas porque apareceram durante o trabalho.

- **Provedor de e-mail.** É o que falta para a área funcionar em produção (seção 7).
- **Níveis e testes de habilidade.** O grupo tem níveis (oficina, intermediário) e um teste de habilidades para passar de um ao outro: músicas avaliadas (Buchi Awase, Miyake, Chichibu Yatai-Bayashi), competências avaliadas em todas (canto da melodia e kakegoe, melodia, postura e execução, segurança e adaptabilidade), 10 pontos por música e aprovação com mínimo de 7 em cada. O esquema comporta isso de forma aditiva: nível como coluna em `turma` e em `user`, e tabelas novas de avaliação ligadas a `turma` e a `ficha`.
- **Troca de dono.** Turma e fichário não mudam de dono pela interface. O admin gerencia os de qualquer pessoa, mas não os transfere.
- **Exclusão de conta.** Não há exclusão de conta, nem pelo usuário nem pelo admin. O bloqueio impede o acesso e mantém os dados.
