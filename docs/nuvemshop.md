# Loja do Kodon na Nuvemshop

A página Loja do site vende de verdade pela Nuvemshop: os produtos, o estoque e
os pedidos vivem no admin da Nuvemshop, e o pagamento acontece no checkout
hospedado dela. É a mesma integração da loja DAM.

Enquanto as credenciais não estiverem configuradas, o site roda em **modo MOCK**:
mostra o catálogo provisório de `src/data/store-mock.json` (sinalizado na tela
como provisório) e o checkout termina numa prévia, sem pagamento. Ligar a loja
real **não muda código**: são variáveis de ambiente e cadastro no admin.

## Como funciona

```
[Site Kodon]  ->  [rotas /api do próprio site]  ->  [API Nuvemshop 2025-03/{store_id}]
 vitrine,          guardam o token, OAuth,           produtos, estoque, draft orders
 carrinho          webhooks
     |
     +- "Finalizar compra" -> POST /api/checkout -> Draft Order
            -> [checkout HOSPEDADO da Nuvemshop] -> endereço, frete, pagamento
                                  |
        [webhook de pedido/produto] -> o site descarta o cache do catálogo
```

Quatro regras definem o desenho:

1. **O token da loja é segredo e fica só no servidor.** O navegador fala apenas
   com as rotas `/api` do site. Nenhuma variável desta página pode ganhar
   prefixo público (`NEXT_PUBLIC_`).
2. **Pagamento não passa pelo site.** A Nuvemshop não tem checkout headless: o
   site monta o carrinho, cria um Draft Order e manda o cliente para o checkout
   hospedado, que cuida de endereço, frete, pagamento e antifraude.
3. **O estoque é conferido ao vivo antes de cada pedido.** O carrinho fica no
   navegador (`localStorage`), então um item pode esgotar enquanto está lá. O
   `/api/checkout` lê o estoque atual na API e, se faltar, devolve o que sobrou
   para o carrinho se ajustar, sem criar pedido.
4. **Webhooks mantêm a vitrine em dia.** Pedido criado, pago ou cancelado e
   produto criado, alterado ou removido descartam o cache do catálogo na hora.
   Sem webhook a vitrine ainda se atualiza sozinha, com até 60 s de atraso.

## Passo a passo para ligar a loja real

Os passos 1 e 5 só dependem da Nuvemshop e podem ser feitos a qualquer momento.
Os passos 3, 4 e 6 precisam do site rodando com as rotas `/api` da loja.

### 1. Criar o app no Portal de Parceiros

1. Entre no Portal de Parceiros (`https://partners.tiendanube.com`) com uma
   conta de parceiro e crie um app.
2. Em **Dados básicos**, preencha:

   | Campo do portal                                                       | Valor                         |
   | --------------------------------------------------------------------- | ----------------------------- |
   | URL para a qual redirecionaremos o Merchant após instalar a aplicação | `{APP_URL}/api/auth/callback` |
   | URL Webhook Store Redact                                              | `{APP_URL}/api/webhooks`      |
   | URL Webhook Customer Redact                                           | `{APP_URL}/api/webhooks`      |
   | URL Customers Data Request Webhook                                    | `{APP_URL}/api/webhooks`      |

   `{APP_URL}` é o endereço público do site (por exemplo
   `https://kodon.exemplo.com.br`). Para instalar a partir da sua máquina, a URL
   de redirecionamento é a do servidor local: `http://localhost:3000/api/auth/callback`.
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

| Variável                  | Para quê                               | De onde vem                               |
| ------------------------- | -------------------------------------- | ----------------------------------------- |
| `NUVEMSHOP_CLIENT_ID`     | instalar o app (OAuth)                 | Portal de Parceiros                       |
| `NUVEMSHOP_CLIENT_SECRET` | OAuth e assinatura dos webhooks        | Portal de Parceiros                       |
| `NUVEMSHOP_STORE_ID`      | loja alvo. Liga o modo real            | passo 3                                   |
| `NUVEMSHOP_ACCESS_TOKEN`  | token da loja. Liga o modo real        | passo 3                                   |
| `NUVEMSHOP_APP_NAME`      | identificação obrigatória nas chamadas | livre, ex.: `Kodon Taiko`                 |
| `NUVEMSHOP_CONTACT_EMAIL` | contato obrigatório nas chamadas       | e-mail do grupo                           |
| `NUVEMSHOP_REGION`        | `br` (padrão) ou `intl`                | `br`                                      |
| `APP_URL`                 | callback do OAuth e webhooks           | endereço público do site, sem barra final |

O modo real só liga com `NUVEMSHOP_STORE_ID` **e** `NUVEMSHOP_ACCESS_TOKEN`
preenchidos. Faltando um dos dois, o site continua em modo MOCK.

### 3. Instalar o app na loja

A instalação é o que gera o token. Faça na sua máquina, onde o resultado
aparece na tela:

1. Com `NUVEMSHOP_CLIENT_ID` e `NUVEMSHOP_CLIENT_SECRET` no `.env.local`, rode
   `npm run dev`.
2. Abra `http://localhost:3000/api/auth/install`. Comece sempre por esse
   endereço: ele cria a proteção contra falsificação (`state`) que o retorno
   confere. Uma instalação iniciada por outro caminho é recusada.
3. Entre com a conta da loja do Kodon e autorize o app.
4. A página de retorno mostra `NUVEMSHOP_STORE_ID` e `NUVEMSHOP_ACCESS_TOKEN`.
   Copie os dois para o `.env.local` e para os secrets do host de produção.
5. Reinicie o servidor. A loja deixa de mostrar o aviso de catálogo provisório.

Bom saber:

- **Em produção o token nunca aparece na tela**, só a confirmação. Por isso a
  instalação é feita localmente.
- **O token não expira.** Ele só perde a validade se o app for desinstalado ou
  instalado de novo. Reinstalar gera um token novo, que precisa substituir o
  antigo em todos os ambientes.
- **Scope não é retroativo.** Mudou as permissões do app? Instale de novo.
- O token é de **uma loja**. Não reaproveite o token de uma loja de teste na
  loja oficial: instale o app em cada uma.

### 4. Registrar os webhooks

A Nuvemshop só chama endereço público em HTTPS, então este passo vale para o
site já publicado. Com as credenciais no `.env.local`:

```bash
npm run nuvemshop:webhooks -- https://kodon.exemplo.com.br
```

Sem o argumento, o comando usa `APP_URL`. Ele registra em `{site}/api/webhooks`
os eventos `order/created`, `order/paid`, `order/cancelled`, `product/created`,
`product/updated`, `product/deleted` e `app/uninstalled`, e mostra o que foi
criado, movido ou já existia. Pode ser rodado de novo sem duplicar nada: se o
site mudar de domínio, rode outra vez com o endereço novo.

Os três webhooks de privacidade (LGPD) não entram aqui: são as URLs preenchidas
no passo 1. O site não guarda dado de cliente, então apenas confirma o
recebimento.

### 5. Cadastrar os produtos no admin

Tudo o que a vitrine mostra vem do cadastro do produto:

- **Nome, descrição e fotos.** A primeira foto é a capa. A descrição aparece
  como texto simples (a formatação do editor é descartada).
- **Preço e preço promocional.** Com promocional menor que o preço, a vitrine
  mostra o promocional e o preço cheio riscado. Variação **sem preço** não pode
  ser comprada pelo site.
- **Variações.** Crie as propriedades (por exemplo Tamanho e Cor, no máximo
  três) e os valores de cada uma. Cada combinação é uma variação com preço,
  estoque e, se quiser, foto própria. A vitrine mostra um seletor por
  propriedade e desabilita o que estiver esgotado.
- **Estoque por variação.** Pode ser qualquer quantidade. Com zero, a variação
  aparece esgotada; quando todas zeram, o produto inteiro aparece esgotado.
  Estoque infinito (sem controle) também é aceito. O carrinho nunca passa do
  estoque, nem de 99 unidades por item.
- **Categorias.** Viram os filtros da página Loja.
- **Visibilidade.** Só produto publicado aparece.
- **Idiomas.** O site é português e japonês; a Nuvemshop cadastra texto nos
  idiomas habilitados na loja. O que não existir em japonês aparece em
  português.

### 6. Conferir

- A página Loja lista os produtos reais, sem o aviso de catálogo provisório.
- Um produto com variações mostra os seletores e o estoque certo.
- Carrinho, contato e "Finalizar compra" levam ao checkout hospedado da
  Nuvemshop, com os itens e o contato preenchidos.
- Zerar o estoque de uma variação no admin: ela aparece esgotada na vitrine
  (na hora com webhook, em até 60 s sem) e o checkout recusa, com aviso, quem
  já tinha o item no carrinho.
- O pedido pago aparece no admin da Nuvemshop.

Depois do pagamento o cliente fica na página de confirmação da própria
Nuvemshop. A API não oferece um endereço de retorno por pedido. O site tem a
página `/pedido/confirmado` para ser usada como destino de um link de volta,
por exemplo na mensagem de pós-compra configurada no admin.

## Problemas comuns

| Sintoma                               | Causa provável                                                                           |
| ------------------------------------- | ---------------------------------------------------------------------------------------- |
| Site continua com catálogo provisório | falta `NUVEMSHOP_STORE_ID` ou `NUVEMSHOP_ACCESS_TOKEN`, ou o servidor não foi reiniciado |
| Checkout responde 403                 | o token não tem `write_draft_orders`: ajuste os scopes e reinstale o app                 |
| API responde 401                      | token trocado por uma reinstalação, ou app desinstalado                                  |
| API responde 400                      | `NUVEMSHOP_CONTACT_EMAIL` vazio (a API exige contato no User-Agent)                      |
| Webhook responde 401                  | `NUVEMSHOP_CLIENT_SECRET` do site diferente do secret do app                             |
| Comando de webhooks recusa a URL      | o endereço não é HTTPS público (`localhost` não serve)                                   |
| Vitrine demora a refletir o admin     | webhooks não registrados: rode o passo 4                                                 |

## Onde está cada coisa

- `src/lib/nuvemshop/`: cliente da API. `config.ts` (ambiente, versão, hosts),
  `client.ts` (cabeçalhos, limite de requisições, repetição, tempo máximo),
  `oauth.ts`, `products.ts`, `draftOrders.ts`, `webhooks.ts`, `types.ts`.
- `src/lib/storefront/`: `catalogAdapter.ts` (formato que a tela consome, a
  partir da Nuvemshop ou do mock), `catalog.ts` (catálogo real ou mock),
  `variants.ts` (seleção de variação), `checkout.ts` (validação, estoque ao
  vivo, Draft Order).
- `src/lib/cart/`: `cart.ts` (regras do carrinho) e `cartStore.ts`
  (persistência em `localStorage`, chave `kodon.cart.v1`, sincronizada entre
  abas).
- `src/data/store-mock.json`: catálogo provisório do modo MOCK.
- `scripts/nuvemshop-webhooks.ts`: comando do passo 4.

Testes: `npm test` (Vitest) cobre a biblioteca inteira sem rede.

A referência da API é a documentação oficial
(`https://tiendanube.github.io/api-documentation/`), versão `2025-03`. Antes de
usar um endpoint novo, confira caminho, campos e scopes lá.
