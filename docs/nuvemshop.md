# Loja do Kodon na Nuvemshop

A página Loja do site vende de verdade pela Nuvemshop: os produtos, o estoque e
os pedidos vivem no admin da Nuvemshop, e o pagamento acontece no checkout
hospedado dela. É a mesma integração da loja DAM.

Enquanto as credenciais não estiverem configuradas, o site roda em **modo MOCK**:
mostra o catálogo provisório de `src/data/store-mock.json` (sinalizado na tela
como loja demonstrativa) e o checkout termina numa prévia, sem pagamento. Ligar
a loja real **não muda código**: são variáveis de ambiente e cadastro no admin.

## Como funciona

```
[Site Kodon]  ->  [rotas /api do próprio site]  ->  [API Nuvemshop 2025-03/{store_id}]
 vitrine,          guardam o token, OAuth,           produtos, estoque, draft orders
 carrinho          webhooks
     |
     +- "Ir para o pagamento" -> POST /api/loja/checkout -> Draft Order
            -> [checkout HOSPEDADO da Nuvemshop] -> endereço, frete, pagamento
                                  |
        [webhook de pedido/produto] -> o site descarta o cache do catálogo
```

Quatro regras definem o desenho:

1. **O token da loja é segredo e fica só no servidor.** O navegador fala apenas
   com as rotas `/api` do site. Nenhuma variável `NUVEMSHOP_*` pode ganhar o
   prefixo público `NEXT_PUBLIC_`: a única variável pública desta página é o
   endereço do site, `NEXT_PUBLIC_SITE_URL`.
2. **Pagamento não passa pelo site.** A Nuvemshop não tem checkout headless: o
   site monta o carrinho, cria um Draft Order e manda o cliente para o checkout
   hospedado, que cuida de endereço, frete, pagamento e antifraude.
3. **O estoque é conferido ao vivo antes de cada pedido.** O carrinho fica no
   navegador (`localStorage`), então um item pode esgotar enquanto está lá. O
   `/api/loja/checkout` lê o estoque atual na API e, se faltar, devolve o que
   sobrou para o carrinho se ajustar, sem criar pedido.
4. **Webhooks mantêm a vitrine em dia.** Pedido criado, pago ou cancelado e
   produto criado, alterado ou removido descartam o cache do catálogo na hora.
   Sem webhook a vitrine ainda se atualiza sozinha, com até 60 s de atraso.

## Endereços da loja

| Endereço                       | O que é                                                   |
| ------------------------------ | --------------------------------------------------------- |
| `/loja`                        | vitrine, com filtro por categoria                         |
| `/loja/produto/{handle}`       | página do produto, com as variações                       |
| `/loja/checkout`               | contato e resumo, antes de ir ao pagamento                |
| `/loja/pedido-confirmado`      | destino do link de volta depois da compra                 |
| `GET /api/nuvemshop/install`   | inicia a instalação do app (só em ambiente local)         |
| `GET /api/nuvemshop/callback`  | retorno da instalação: mostra o id da loja e o token      |
| `POST /api/nuvemshop/webhooks` | recebe os webhooks da Nuvemshop, com assinatura conferida |
| `POST /api/loja/checkout`      | confere o estoque e cria o Draft Order                    |

As páginas existem também em japonês, sob `/ja` (por exemplo `/ja/loja`). As
rotas `/api` não têm idioma.

## Passo a passo para ligar a loja real

Os passos 1 a 3 são feitos na sua máquina. O passo 4 precisa do site publicado
em HTTPS. O passo 5 só depende do admin da Nuvemshop e pode ser feito a
qualquer momento.

### 1. Criar o app no Portal de Parceiros

1. Entre no Portal de Parceiros (`https://partners.tiendanube.com`) com uma
   conta de parceiro e crie um app.
2. Em **Dados básicos**, preencha:

   | Campo do portal                                                       | Valor                                          |
   | --------------------------------------------------------------------- | ---------------------------------------------- |
   | URL para a qual redirecionaremos o Merchant após instalar a aplicação | `http://localhost:3000/api/nuvemshop/callback` |
   | URL Webhook Store Redact                                              | `{SITE}/api/nuvemshop/webhooks`                |
   | URL Webhook Customer Redact                                           | `{SITE}/api/nuvemshop/webhooks`                |
   | URL Customers Data Request Webhook                                    | `{SITE}/api/nuvemshop/webhooks`                |

   `{SITE}` é o endereço público do site, o mesmo valor de
   `NEXT_PUBLIC_SITE_URL` em produção (por exemplo
   `https://kodon.exemplo.com.br`).

   A URL de redirecionamento aponta para a sua máquina de propósito: a
   instalação só funciona em ambiente local (passo 3). Se o `npm run dev` subir
   em outra porta, use essa porta na URL.
3. Marque as permissões (scopes):

   | Scope                | Para quê                                                         |
   | -------------------- | ---------------------------------------------------------------- |
   | `read_products`      | ler o catálogo e o estoque; webhooks de produto                  |
   | `read_orders`        | webhooks de pedido                                               |
   | `write_orders`       | mesmo conjunto validado na DAM                                   |
   | `write_draft_orders` | criar o Draft Order do checkout. Sem ele o checkout responde 403 |

4. Guarde o **App ID** (`client_id`) e o **client secret**. O secret também
   assina os webhooks.

### 2. Variáveis de ambiente

Copie `.env.example` para `.env.local` (nunca versionado) e preencha. Em
produção, os mesmos nomes vão nos secrets do host.

| Variável                  | Para quê                                            | De onde vem                               |
| ------------------------- | --------------------------------------------------- | ----------------------------------------- |
| `NEXT_PUBLIC_SITE_URL`    | endereço do site: webhooks, canonical, sitemap      | endereço público do site, sem barra final |
| `NUVEMSHOP_CLIENT_ID`     | instalar o app (OAuth)                              | Portal de Parceiros                       |
| `NUVEMSHOP_CLIENT_SECRET` | OAuth e assinatura dos webhooks                     | Portal de Parceiros                       |
| `NUVEMSHOP_STORE_ID`      | loja alvo, só números. Liga o modo real             | passo 3                                   |
| `NUVEMSHOP_ACCESS_TOKEN`  | token da loja. Liga o modo real                     | passo 3                                   |
| `NUVEMSHOP_APP_NAME`      | identificação obrigatória nas chamadas              | livre, padrão `Kodon Taiko`               |
| `NUVEMSHOP_CONTACT_EMAIL` | contato nas chamadas. Vazio, vai o endereço do site | e-mail do grupo                           |
| `NUVEMSHOP_REGION`        | `br` (padrão) ou `intl`                             | `br`                                      |

Como as variáveis se comportam:

- **O modo real liga com `NUVEMSHOP_STORE_ID` e `NUVEMSHOP_ACCESS_TOKEN`
  juntos.** Sem os dois, o site roda em modo MOCK. Com só um deles, o site
  **não sobe**: o build e a inicialização param com a mensagem "precisam ser
  definidos juntos", para uma loja pela metade nunca mostrar produto fictício
  em produção.
- **As variáveis `NUVEMSHOP_*` são lidas quando o servidor inicia.** Mudou o
  valor? Reinicie o servidor (em produção, faça um novo deploy ou reinicie o
  serviço). Não precisa de build novo.
- **`NEXT_PUBLIC_SITE_URL` entra no build.** Mudar o domínio exige build novo.
  Localmente o valor é `http://localhost:3000`; em produção, o domínio real com
  `https://`.
- Todas são validadas em `src/env.ts`. Valor inválido derruba a inicialização
  dizendo qual variável falhou.

### 3. Instalar o app na loja

A instalação é o que gera o token. Ela só existe em ambiente local
(`npm run dev`), onde o resultado aparece na tela:

1. Com `NUVEMSHOP_CLIENT_ID` e `NUVEMSHOP_CLIENT_SECRET` no `.env.local`, rode
   `npm run dev`.
2. Abra `http://localhost:3000/api/nuvemshop/install`. Comece sempre por esse
   endereço, e por `localhost` (não `127.0.0.1`): ele grava a proteção contra
   falsificação (`state`) que o retorno confere. Uma instalação iniciada por
   outro caminho, como o botão de instalar do portal, é recusada.
3. Entre com a conta da loja do Kodon e autorize o app. Você tem 10 minutos
   até o `state` vencer.
4. A página de retorno mostra `NUVEMSHOP_STORE_ID`, `NUVEMSHOP_ACCESS_TOKEN` e
   as permissões concedidas. Copie os dois valores para o `.env.local` e para
   os secrets do host de produção. Confira se `write_draft_orders` está entre
   as permissões.
5. Reinicie o servidor. A loja deixa de mostrar o aviso de loja demonstrativa.

Bom saber:

- **Em produção a instalação fica desligada**: `/api/nuvemshop/install` e
  `/api/nuvemshop/callback` respondem 404. Concluir uma instalação gera um
  token novo, que invalida o anterior, e produção nunca exibe token.
- **O token é um segredo.** Ele aparece uma vez, na tela do retorno. Não cole
  em conversa, issue ou commit.
- **O token não expira.** Ele só perde a validade se o app for desinstalado ou
  instalado de novo. Reinstalar gera um token novo, que precisa substituir o
  antigo em todos os ambientes.
- **Scope não é retroativo.** Mudou as permissões do app? Instale de novo.
- O token é de **uma loja**. Não reaproveite o token de uma loja de teste na
  loja oficial: instale o app em cada uma.

### 4. Publicar e registrar os webhooks

1. No host de produção, defina `NEXT_PUBLIC_SITE_URL` (domínio final),
   `NUVEMSHOP_CLIENT_SECRET`, `NUVEMSHOP_STORE_ID`, `NUVEMSHOP_ACCESS_TOKEN` e
   `NUVEMSHOP_CONTACT_EMAIL`, além das variáveis do restante do site (ver o
   README). `NUVEMSHOP_CLIENT_ID` só é usado na instalação e não precisa ir
   para produção.
2. Publique o site.
3. Registre os webhooks. A Nuvemshop só chama endereço público em HTTPS, então
   o comando roda da sua máquina, com as credenciais da loja no `.env.local`,
   apontando para o site publicado:

   ```bash
   npm run nuvemshop:webhooks -- https://kodon.exemplo.com.br
   ```

   Sem o argumento, o comando usa `NEXT_PUBLIC_SITE_URL`. Ele registra em
   `{site}/api/nuvemshop/webhooks` os eventos `order/created`, `order/paid`,
   `order/cancelled`, `product/created`, `product/updated`, `product/deleted` e
   `app/uninstalled`, e mostra o que foi criado, movido ou já existia. Pode ser
   rodado de novo sem duplicar nada: se o site mudar de domínio, rode outra vez
   com o endereço novo.

Os três webhooks de privacidade (LGPD) não entram no comando: são as URLs
preenchidas no passo 1. O site não guarda dado de cliente, então apenas
confirma o recebimento.

O receptor só aceita notificação assinada com o client secret do app e só
descarta o cache em eventos da loja configurada em `NUVEMSHOP_STORE_ID`.

### 5. Cadastrar os produtos no admin

Tudo o que a vitrine mostra vem do cadastro do produto:

- **Nome, descrição e fotos.** A primeira foto é a capa. A descrição aparece
  como texto simples (a formatação do editor é descartada).
- **Endereço do produto.** A página fica em `/loja/produto/{handle}`, com o
  handle (URL amigável) definido no cadastro. Trocar o handle muda o endereço.
- **Preço e preço promocional.** Com promocional menor que o preço, a vitrine
  mostra o promocional e o preço cheio riscado. Variação **sem preço** não pode
  ser comprada pelo site.
- **Variações.** Crie as propriedades (por exemplo Tamanho e Cor, no máximo
  três) e os valores de cada uma. Cada combinação é uma variação com preço,
  estoque e, se quiser, foto própria. A vitrine mostra um seletor por
  propriedade e desabilita o que estiver esgotado. Com preços diferentes entre
  as variações, o card mostra "A partir de".
- **Estoque por variação.** Pode ser qualquer quantidade. Com zero, a variação
  aparece esgotada; quando todas zeram, o produto inteiro aparece esgotado.
  Estoque infinito (sem controle) também é aceito. O carrinho nunca passa do
  estoque, nem de 99 unidades por item ou de 30 itens diferentes.
- **Categorias.** Viram os filtros da página Loja.
- **Visibilidade.** Só produto publicado aparece.
- **Idiomas.** O site é português e japonês; a Nuvemshop cadastra texto nos
  idiomas habilitados na loja. O que não existir em japonês aparece em
  português.

### 6. Conferir

- A página Loja lista os produtos reais, sem o aviso de loja demonstrativa.
- Um produto com variações mostra os seletores e o estoque certo.
- Carrinho, "Finalizar Compra", contato e "Ir para o pagamento" levam ao
  checkout hospedado da Nuvemshop, com os itens e o contato preenchidos.
- Zerar o estoque de uma variação no admin: ela aparece esgotada na vitrine
  (na hora com webhook, em até 60 s sem) e o checkout recusa, com aviso, quem
  já tinha o item no carrinho.
- O pedido pago aparece no admin da Nuvemshop.
- `{SITE}/sitemap.xml` passa a listar as páginas dos produtos (o catálogo
  provisório nunca entra no sitemap).

Depois do pagamento o cliente fica na página de confirmação da própria
Nuvemshop. A API não oferece um endereço de retorno por pedido. O site tem a
página `/loja/pedido-confirmado`, que agradece e esvazia o carrinho, para ser
usada como destino de um link de volta, por exemplo na mensagem de pós-compra
configurada no admin. Ela não prova que houve pedido e não mostra dado de
compra.

## Problemas comuns

| Sintoma                                              | Causa provável                                                                                                                        |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Site continua com o aviso de loja demonstrativa      | faltam `NUVEMSHOP_STORE_ID` e `NUVEMSHOP_ACCESS_TOKEN`, ou o servidor não foi reiniciado                                              |
| Site não sobe: "precisam ser definidos juntos"       | só um entre `NUVEMSHOP_STORE_ID` e `NUVEMSHOP_ACCESS_TOKEN` foi preenchido                                                            |
| Loja mostra "Loja indisponível no momento"           | a Nuvemshop não respondeu ou recusou o token (reinstalação, app desinstalado). Veja `[loja] catálogo indisponível` no log do servidor |
| "Não foi possível iniciar o pagamento" no checkout   | veja o log do servidor. `[loja] checkout recusado` é o token sem `write_draft_orders`: ajuste os scopes e reinstale                   |
| Instalação responde 404                              | o site está em modo produção (`npm run start` ou publicado). Use `npm run dev`                                                        |
| Instalação responde 503                              | falta `NUVEMSHOP_CLIENT_ID` ou `NUVEMSHOP_CLIENT_SECRET` no `.env.local`, ou o servidor não foi reiniciado                            |
| Retorno da instalação responde 403                   | não começou por `/api/nuvemshop/install`, passou de 10 minutos, ou começou em `127.0.0.1` e voltou em `localhost`                     |
| Retorno da instalação responde 502                   | o código venceu (5 minutos, uso único) ou o client secret está errado. Comece de novo                                                 |
| Navegador não acha a página no retorno da instalação | a URL de redirecionamento do app não é a do servidor local, ou a porta é outra                                                        |
| Webhook responde 401                                 | `NUVEMSHOP_CLIENT_SECRET` do site diferente do secret do app                                                                          |
| Comando de webhooks recusa a URL                     | o endereço não é HTTPS público (`localhost` não serve)                                                                                |
| Vitrine demora a refletir o admin                    | webhooks não registrados, ou registrados para outro domínio: rode o passo 4                                                           |
| Foto de produto não aparece                          | a foto vem de um host fora da lista de `images.remotePatterns` em `next.config.ts`                                                    |

## Onde está cada coisa

- `src/app/api/nuvemshop/`: `install/` e `callback/` (instalação do app),
  `webhooks/` (receptor).
- `src/app/api/loja/checkout/`: entrega do carrinho ao checkout hospedado.
- `src/app/[locale]/(site)/loja/`: as páginas (vitrine, `produto/[handle]`,
  `checkout`, `pedido-confirmado`).
- `src/components/store/`: vitrine, página do produto, seletor de variação,
  carrinho e formulário de contato.
- `src/lib/nuvemshop/`: cliente da API. `config.ts` (ambiente, versão, hosts),
  `client.ts` (cabeçalhos, limite de requisições, repetição, tempo máximo),
  `oauth.ts`, `products.ts`, `draftOrders.ts`, `webhooks.ts`, `types.ts`.
- `src/lib/storefront/`: `catalogAdapter.ts` (formato que a tela consome, a
  partir da Nuvemshop ou do mock), `catalog.ts` (catálogo real ou mock),
  `cachedCatalog.ts` (cache de 60 s descartado pelos webhooks), `variants.ts`
  (seleção de variação), `checkout.ts` (validação, estoque ao vivo, Draft
  Order).
- `src/lib/cart/`: `cart.ts` (regras do carrinho) e `cartStore.ts`
  (persistência em `localStorage`, chave `kodon.cart.v1`, sincronizada entre
  abas).
- `src/data/store-mock.json`: catálogo provisório do modo MOCK.
- `scripts/nuvemshop-webhooks.ts`: comando do passo 4.

Testes: `npm test` (Vitest) cobre a biblioteca e as rotas `/api` sem rede.
`npm run test:e2e` (Playwright) percorre vitrine, produto, carrinho, checkout e
pedido confirmado sempre em modo MOCK, mesmo com a loja real configurada no
`.env.local`: os testes nunca criam pedido na loja.

A referência da API é a documentação oficial
(`https://tiendanube.github.io/api-documentation/`), versão `2025-03`. Antes de
usar um endpoint novo, confira caminho, campos e scopes lá.
