# Rolês 🌿📍 — API de catálogo de locais (Fase 1)

API REST para cadastrar, consultar, editar e excluir **locais com pegada de natureza** — da trilha e da cachoeira ao parque do bairro — e consultar a **previsão do tempo** antes de sair. É a primeira etapa de uma futura rede social temática no modelo do Letterboxd.

> **Escopo:** [Rolês — Escopo do Produto (MVP v2.1)](#escopo-e-status-das-regras-de-negócio) · **Stack:** Node.js 22 + TypeScript + Fastify + MongoDB · **Integração:** [Open-Meteo](https://open-meteo.com/)

## Sumário

- [Escopo e status das regras de negócio](#escopo-e-status-das-regras-de-negócio)
- [Stack](#stack)
- [Arquitetura](#arquitetura)
- [Pré-requisitos](#pré-requisitos)
- [Instalando o MongoDB](#instalando-o-mongodb)
- [Configuração](#configuração)
- [Executando a API](#executando-a-api)
- [Executando com Docker (opcional)](#executando-com-docker-opcional)
- [Documentação da API](#documentação-da-api)
- [Passo a passo: o cenário completo](#passo-a-passo-o-cenário-completo)
- [Formato de erros](#formato-de-erros)
- [Decisões e suposições](#decisões-e-suposições)
- [Modelo de dados](#modelo-de-dados)
- [Testes e qualidade](#testes-e-qualidade)
- [Atribuição Open-Meteo](#atribuição-open-meteo)
- [Não implementado / limitações conhecidas](#não-implementado--limitações-conhecidas)
- [Solução de problemas](#solução-de-problemas)

---

## Escopo e status das regras de negócio

Todas as regras do escopo foram implementadas, na ordem de prioridade definida. O detalhamento das tarefas, dependências e critérios de aceite está em [`docs/TAREFAS.md`](docs/TAREFAS.md).

| Prioridade | Regra                                                             | Endpoint                         | Status |
| :--------: | ----------------------------------------------------------------- | -------------------------------- | :----: |
|     1      | **RN-01** Cadastro _(obrigatória)_                                | `POST /places`                   |   ✅   |
|     2      | **RN-02** Leitura pública                                         | `GET /places`, `GET /places/:id` |   ✅   |
|     3      | **RN-03** Duplicidade (mesma categoria, ≤ 100 m, nome semelhante) | `POST /places` → `409`           |   ✅   |
|     4      | **RN-04** Edição                                                  | `PATCH /places/:id`              |   ✅   |
|     5      | **RN-05** Limite de 1 edição por dia                              | `PATCH /places/:id` → `429`      |   ✅   |
|     6      | **RN-06** Exclusão (hard delete)                                  | `DELETE /places/:id`             |   ✅   |
|     7      | **RN-07** Previsão (Open-Meteo) + cache TTL opcional              | `GET /places/:id/weather`        |   ✅   |

**Complementares entregues:** seed de dados, testes automatizados, Docker/Docker Compose, análise estática (ESLint, Prettier, Semgrep, Gitleaks, `npm audit`) e GitHub Actions.
**Complementar não entregue:** autenticação (ver [limitações](#não-implementado--limitações-conhecidas)).

### Categorias e ambientes (RN-01)

| Categoria                     | Código             | Ambiente aceito     |
| ----------------------------- | ------------------ | ------------------- |
| 🥾 Trilha                     | `trail`            | `nature`            |
| 💧 Cachoeira                  | `waterfall`        | `nature`            |
| ⛰️ Pico                       | `peak`             | `nature`            |
| 🏕️ Camping                    | `camp_site`        | `nature`            |
| 👀 Mirante                    | `viewpoint`        | `nature` ou `urban` |
| 🏖️ Praia                      | `beach`            | `nature` ou `urban` |
| 🦜 Reserva / área de proteção | `nature_reserve`   | `nature` ou `urban` |
| 🛶 Lago / lagoa               | `lake`             | `nature` ou `urban` |
| 🌳 Parque                     | `park`             | `urban`             |
| 🌺 Jardim botânico            | `botanical_garden` | `urban`             |

---

## Stack

| Camada       | Escolha                                                                |
| ------------ | ---------------------------------------------------------------------- |
| Linguagem    | TypeScript (strict)                                                    |
| Runtime      | Node.js **22 LTS** (fixado em `.nvmrc` e `engines`)                    |
| Pacotes      | npm (projeto único, sem workspaces)                                    |
| HTTP         | [Fastify](https://fastify.dev/) 5                                      |
| Validação    | [Zod](https://zod.dev/)                                                |
| Banco        | MongoDB, driver oficial (`mongodb`), índice `2dsphere`                 |
| Documentação | OpenAPI 3.0.3 + Swagger UI (`@fastify/swagger`, `@fastify/swagger-ui`) |
| Clima        | [Open-Meteo Forecast](https://open-meteo.com/en/docs) (sem chave)      |
| Testes       | `node:test` (nativo) + `tsx`                                           |
| Qualidade    | ESLint 9 + Prettier, `tsc --noEmit`, Semgrep, Gitleaks, `npm audit`    |

---

## Arquitetura

```text
src/
├── server.ts                  # bootstrap: config → Mongo → app → listen + shutdown gracioso
├── composition.ts             # monta o grafo de dependências de produção
├── config.ts                  # variáveis de ambiente validadas com Zod
├── errors.ts                  # AppError (status HTTP + código estável)
├── domain/                    # regras puras, sem I/O (100% testáveis)
│   ├── categories.ts          #   tabela categoria × ambiente
│   ├── similarity.ts          #   critério de "nome semelhante" (RN-03)
│   ├── geo.ts                 #   GeoJSON Point e distância (Haversine)
│   ├── dates.ts               #   "dia" por fuso horário (RN-05)
│   ├── limits.ts              #   limites de tamanho dos textos
│   └── place.ts               #   tipos do domínio
├── services/place-service.ts  # casos de uso: RN-01 a RN-07
├── repositories/              # contrato + implementação MongoDB
├── weather/                   # cliente Open-Meteo, normalização, cache TTL, serviço
├── http/                      # Fastify: rotas, schemas Zod, serializer, OpenAPI
└── scripts/                   # seed e exportação do OpenAPI
test/
├── unit/                      # domínio e serviço (sem rede, sem banco)
├── api/                       # rotas HTTP via fastify.inject
└── helpers/                   # repositório em memória e fakes
```

Fluxo de uma requisição: **rota** (valida com Zod) → **`PlaceService`** (regras de negócio) → **`PlaceRepository`** (MongoDB). O repositório é uma interface, o que permite testar toda a API com uma implementação em memória, sem MongoDB.

---

## Pré-requisitos

| Ferramenta | Versão                  | Observação                                                 |
| ---------- | ----------------------- | ---------------------------------------------------------- |
| Node.js    | **22 LTS**              | `nvm use` lê o `.nvmrc`                                    |
| npm        | 10+                     | acompanha o Node 22                                        |
| MongoDB    | 6.0+ (7.0+ recomendado) | local **ou** serviço gerenciado (Atlas). Docker é opcional |
| Git        | qualquer                | —                                                          |

Acesso à internet é necessário apenas para a consulta de previsão (`api.open-meteo.com`).

---

## Instalando o MongoDB

Escolha **uma** das opções. Nenhuma exige containers.

### Opção A — MongoDB Community local

- **macOS (Homebrew):**
  ```bash
  brew tap mongodb/brew
  brew install mongodb-community
  brew services start mongodb-community
  ```
- **Ubuntu/Debian e outras distros Linux:** siga o guia oficial — <https://www.mongodb.com/docs/manual/administration/install-on-linux/> — e depois `sudo systemctl start mongod`.
- **Windows:** baixe o instalador MSI em <https://www.mongodb.com/try/download/community>, marque _Install MongoDB as a Service_ e conclua a instalação.

Verifique se está no ar (a porta padrão é `27017`):

```bash
mongosh --eval "db.runCommand({ ping: 1 })"
```

A `MONGODB_URI` padrão (`mongodb://localhost:27017`) já funciona com essa instalação.

### Opção B — MongoDB Atlas (serviço gerenciado)

1. Crie um cluster gratuito em <https://www.mongodb.com/atlas>.
2. Em **Database Access**, crie um usuário e senha.
3. Em **Network Access**, libere o seu IP.
4. Em **Connect → Drivers**, copie a connection string e use-a em `MONGODB_URI`
   (ex.: `mongodb+srv://usuario:senha@cluster0.xxxxx.mongodb.net`).

> Os índices (`2dsphere` e TTL do cache) são criados automaticamente na inicialização da API.

---

## Configuração

```bash
cp .env.example .env          # Windows (PowerShell): Copy-Item .env.example .env
```

| Variável                    | Padrão                          | Descrição                                           |
| --------------------------- | ------------------------------- | --------------------------------------------------- |
| `MONGODB_URI`               | `mongodb://localhost:27017`     | String de conexão do MongoDB                        |
| `MONGODB_DB`                | `roles`                         | Nome do banco                                       |
| `OPEN_METEO_BASE_URL`       | `https://api.open-meteo.com/v1` | Base da API do Open-Meteo                           |
| `WEATHER_CACHE_TTL_SECONDS` | `3600`                          | TTL do cache de previsão (1 h). `0` desliga o cache |
| `DUPLICATE_RADIUS_METERS`   | `100`                           | Raio da checagem de duplicidade (RN-03)             |
| `APP_TIMEZONE`              | `America/Sao_Paulo`             | Fuso que define o "dia" da RN-05                    |
| `OPEN_METEO_TIMEOUT_MS`     | `5000`                          | Timeout das chamadas ao Open-Meteo                  |
| `PORT`                      | `3000`                          | Porta HTTP                                          |
| `HOST`                      | `0.0.0.0`                       | Interface de escuta                                 |
| `LOG_LEVEL`                 | `info`                          | `fatal`…`trace` ou `silent`                         |
| `NODE_ENV`                  | `development`                   | `development`, `test` ou `production`               |

As cinco primeiras são as do escopo (seção 4.2); as demais são adições opcionais, todas com valor padrão. Valores inválidos impedem a inicialização com uma mensagem objetiva. **Nenhum segredo é versionado** — `.env` está no `.gitignore`.

---

## Executando a API

Antes de iniciar, certifique-se de que o MongoDB está em execução e que o arquivo `.env` foi configurado conforme a seção [Configuração](#configuração).

```bash
nvm use                 # opcional: seleciona o Node 22 definido em .nvmrc
npm ci                  # instala exatamente as dependências registradas no package-lock.json
cp .env.example .env    # se ainda não criou o arquivo .env
```

> **Por que `npm ci`?** Esse comando instala as versões registradas no `package-lock.json`, proporcionando instalações consistentes. Também verifica se o lockfile está sincronizado com o `package.json`. Para instalações comuns durante o desenvolvimento, `npm install` também pode ser utilizado.

### Desenvolvimento

```bash
npm run dev
```

Inicia o servidor em modo de desenvolvimento, utilizando `tsx watch`, que reinicia a aplicação automaticamente quando os arquivos monitorados são alterados.

### Produção

Para compilar e executar a versão de produção:

```bash
npm run build
npm start
```

O comando `npm run build` compila o TypeScript e gera os arquivos JavaScript no diretório `dist/`. Em seguida, `npm start` inicia a aplicação compilada.

Quando a API estiver em execução, estará disponível em:

- **API:** <http://localhost:3000>
- **Swagger UI:** <http://localhost:3000/docs>
- **OpenAPI JSON:** <http://localhost:3000/openapi.json>

### Verificação rápida

Para confirmar que a aplicação está respondendo:

```bash
curl http://localhost:3000/health
```

Resposta esperada:

```json
{
  "status": "ok"
}
```

### Dados de demonstração (opcional)

Com a API e o MongoDB disponíveis, execute:

```bash
npm run seed
```

O comando cadastra 8 locais reais, com coordenadas aproximadas para fins de demonstração. A rotina utiliza as regras de cadastro e de verificação de duplicidade (RN-03). Ao executá-la novamente, locais reconhecidos como duplicados são ignorados.

### Scripts disponíveis

| Comando                  | O que faz                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `npm run dev`            | Inicia o servidor em desenvolvimento com recarga automática (`tsx watch`).                                   |
| `npm run build`          | Compila o projeto TypeScript para o diretório `dist/`.                                                       |
| `npm start`              | Executa a aplicação compilada para produção.                                                                 |
| `npm run seed`           | Cadastra os dados de demonstração no MongoDB.                                                                |
| `npm test`               | Executa os testes automatizados utilizando o `node:test`.                                                    |
| `npm run typecheck`      | Verifica os tipos TypeScript sem gerar arquivos (`tsc --noEmit`).                                            |
| `npm run lint`           | Executa a análise estática do código com ESLint.                                                             |
| `npm run format`         | Formata os arquivos com Prettier.                                                                            |
| `npm run format:check`   | Verifica a formatação sem modificar os arquivos.                                                             |
| `npm run check`          | Executa, em sequência, a verificação de formatação, o ESLint, a checagem de tipos e os testes automatizados. |
| `npm run openapi:export` | Regenera o arquivo `docs/openapi.json` com a especificação OpenAPI.                                          |

## Executando com Docker (opcional)

Containers **não são necessários**. Se preferir, MongoDB e API sobem juntos:

```bash
docker compose up --build
docker compose run --rm api node dist/scripts/seed.js   # seed (opcional)
```

A API fica em <http://localhost:3000>.

---

## Documentação da API

- **Swagger UI:** <http://localhost:3000/docs>
- **Especificação OpenAPI 3.0.3 (JSON):** <http://localhost:3000/openapi.json> — cópia versionada em [`docs/openapi.json`](docs/openapi.json)

| Método   | Rota                  | Regra        | Sucesso            | Erros possíveis            |
| -------- | --------------------- | ------------ | ------------------ | -------------------------- |
| `POST`   | `/places`             | RN-01, RN-03 | `201` + `Location` | `400`, `409`               |
| `GET`    | `/places`             | RN-02        | `200`              | `400`                      |
| `GET`    | `/places/:id`         | RN-02        | `200`              | `400`, `404`               |
| `PATCH`  | `/places/:id`         | RN-04, RN-05 | `200`              | `400`, `404`, `409`, `429` |
| `DELETE` | `/places/:id`         | RN-06        | `204`              | `400`, `404`               |
| `GET`    | `/places/:id/weather` | RN-07        | `200`              | `400`, `404`, `502`, `503` |
| `GET`    | `/health`             | —            | `200`              | —                          |

### Contrato do cadastro (`POST /places`)

| Campo         | Tipo   | Regras                                                                    |
| ------------- | ------ | ------------------------------------------------------------------------- |
| `name`        | string | obrigatório, 2–100 caracteres (após `trim`), sem caracteres de controle   |
| `description` | string | obrigatório, 1–280 caracteres (após `trim`), sem caracteres de controle   |
| `category`    | string | obrigatório, um dos 10 códigos da [tabela](#categorias-e-ambientes-rn-01) |
| `environment` | string | obrigatório, `nature` ou `urban`, **compatível com a categoria**          |
| `lat`         | number | obrigatório, −90 a 90                                                     |
| `lon`         | number | obrigatório, −180 a 180                                                   |

Campos desconhecidos são rejeitados (`400`).

### Listagem (`GET /places`)

| Parâmetro     | Padrão | Descrição                                               |
| ------------- | ------ | ------------------------------------------------------- |
| `page`        | `1`    | Página (≥ 1)                                            |
| `limit`       | `20`   | Itens por página (1–100)                                |
| `category`    | —      | Filtra por categoria                                    |
| `environment` | —      | Filtra por ambiente                                     |
| `q`           | —      | Trecho do nome (ignora maiúsculas, acentos e pontuação) |

Resposta: `{ items, page, limit, total, totalPages }`, do mais recente para o mais antigo.

---

## Passo a passo: o cenário completo

Reproduz o cenário narrativo do escopo (Ana, Bruno e Carla) com `curl`. Com a API no ar:

```bash
API=http://localhost:3000
```

**1. Ana cadastra o parque (RN-01):**

```bash
curl -i -X POST $API/places -H 'Content-Type: application/json' -d '{
  "name": "Parque do Ibirapuera",
  "description": "Maior parque urbano de São Paulo, com lagos, ciclovias e áreas verdes.",
  "category": "park",
  "environment": "urban",
  "lat": -23.5874,
  "lon": -46.6576
}'
# HTTP/1.1 201 Created
# Location: /places/<id>
```

Guarde o `id` retornado: `ID=<id>`.

**2. Bruno tenta cadastrar o mesmo parque, a ~40 m, com nome parecido (RN-03):**

```bash
curl -i -X POST $API/places -H 'Content-Type: application/json' -d '{
  "name": "Parque Ibirapuera",
  "description": "Parque grande no bairro Vila Mariana.",
  "category": "park",
  "environment": "urban",
  "lat": -23.58776,
  "lon": -46.6576
}'
# HTTP/1.1 409 Conflict  → { "error": { "code": "DUPLICATE_PLACE", ... } }
```

**3. Carla lista e consulta a ficha (RN-02):**

```bash
curl "$API/places?category=park&q=ibirapuera"
curl $API/places/$ID
```

**4. Ana corrige a descrição (RN-04); a segunda edição no mesmo dia é recusada (RN-05):**

```bash
curl -X PATCH $API/places/$ID -H 'Content-Type: application/json' \
  -d '{"description": "Parque urbano com lagos, museus, ciclovias e áreas verdes."}'
# 200 OK

curl -i -X PATCH $API/places/$ID -H 'Content-Type: application/json' \
  -d '{"description": "Outra correção no mesmo dia."}'
# HTTP/1.1 429 Too Many Requests → EDIT_LIMIT_EXCEEDED
```

**5. Ana consulta a previsão antes de sair (RN-07):**

```bash
curl $API/places/$ID/weather
```

```jsonc
{
  "placeId": "…",
  "queriedCoordinates": { "lat": -23.59, "lon": -46.66 },
  "cached": false, // true quando servido do cache MongoDB
  "fetchedAt": "2026-11-19T15:00:00.000Z",
  "forecast": {
    "timezone": "America/Sao_Paulo",
    "current": { "time": "…", "temperatureC": 24.1, "precipitationMm": 0 },
    "daily": [
      {
        "date": "2026-11-19",
        "temperatureMaxC": 28.3,
        "temperatureMinC": 18.0,
        "precipitationSumMm": 1.2,
        "precipitationProbabilityMaxPercent": 40,
        "sunrise": "2026-11-19T05:30",
        "sunset": "2026-11-19T18:35",
      },
      // … 7 dias
    ],
  },
  "attribution": {
    "provider": "Open-Meteo",
    "url": "https://open-meteo.com/",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
    "text": "Weather data by Open-Meteo.com",
  },
}
```

_(Valores ilustrativos; os reais vêm do provedor.)_

**6. O parque fecha e Ana o exclui (RN-06):**

```bash
curl -i -X DELETE $API/places/$ID     # 204 No Content
curl -i $API/places/$ID               # 404 Not Found
```

---

## Formato de erros

Todos os erros seguem o mesmo envelope:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed.",
    "details": [
      {
        "path": "environment",
        "message": "environment \"urban\" is not allowed for category \"trail\" (allowed: nature)"
      }
    ]
  }
}
```

| HTTP | `code`                                                         | Quando                                                                           |
| :--: | -------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 400  | `VALIDATION_ERROR`                                             | Payload, query ou `id` inválidos (inclui ambiente incompatível com a categoria)  |
| 400  | `BAD_REQUEST`                                                  | JSON malformado, corpo grande demais (> 16 KB), content-type inválido            |
| 404  | `PLACE_NOT_FOUND`                                              | Local inexistente                                                                |
| 404  | `ROUTE_NOT_FOUND`                                              | Rota inexistente                                                                 |
| 409  | `DUPLICATE_PLACE`                                              | RN-03 — `details` traz `existingPlaceId`, `existingPlaceName` e `distanceMeters` |
| 429  | `EDIT_LIMIT_EXCEEDED`                                          | RN-05 — `details` traz `day` e `timeZone`                                        |
| 502  | `WEATHER_PROVIDER_UNAVAILABLE`                                 | Open-Meteo com `5xx`, timeout ou rede                                            |
| 502  | `WEATHER_PROVIDER_ERROR` / `WEATHER_PROVIDER_INVALID_RESPONSE` | Provedor rejeitou a requisição ou respondeu com payload inesperado               |
| 503  | `WEATHER_PROVIDER_RATE_LIMITED`                                | Open-Meteo respondeu `429`; o header `Retry-After` é repassado                   |
| 500  | `INTERNAL_ERROR`                                               | Erro inesperado (detalhes só nos logs)                                           |

---

## Decisões e suposições

O escopo deixa alguns pontos a critério do estudante e pede que sejam documentados. As regras normativas (campos, limites, validações da seção 2) **não foram alteradas**.

### Critério de "nome semelhante" (RN-03)

Determinístico e simétrico (princípio 4). Os nomes são **normalizados** (minúsculas, sem acentos, sem pontuação) e **tokenizados**, descartando conectivos (`de`, `do`, `da`, `e`…). Dois nomes são semelhantes se **qualquer** condição valer:

1. mesmos tokens na mesma ordem — `Parque do Ibirapuera` ≈ `parque ibirapuera`;
2. similaridade de Levenshtein **≥ 0,80** entre as strings de tokens (tolera erro de digitação) — `Ibirapuera` ≈ `Ibirapuerra`;
3. mesma comparação com os tokens ordenados (tolera troca de ordem) — `Ibirapuera Parque` ≈ `Parque Ibirapuera`;
4. todos os tokens do nome mais curto estão no mais longo, e o mais curto tem **≥ 2 tokens** — `Cachoeira Véu da Noiva` ≈ `Cachoeira Véu da Noiva - Trilha Norte`.

Um único token genérico não basta (`Parque` não colide com `Parque Ibirapuera`). Nomes em idiomas diferentes (`Ibirapuera Park`) não são considerados semelhantes. A proximidade usa `$nearSphere` com índice `2dsphere` (raio em metros, `DUPLICATE_RADIUS_METERS`); a categoria é filtrada na mesma consulta.

### Edição (RN-04) e limite diário (RN-05)

- **Campos editáveis:** `name`, `description`, `category`, `environment` e `lat`+`lon` (sempre juntos). O `id` é imutável — enviá-lo (ou qualquer campo desconhecido) resulta em `400`.
- A edição é **parcial** (`PATCH`) e as validações da RN-01 valem sobre o **resultado mesclado** (ex.: mudar só o `environment` de um parque para `nature` é recusado).
- A checagem de duplicidade (RN-03) também vale na edição, ignorando o próprio local.
- **Fuso horário do "dia": `America/Sao_Paulo`** (configurável em `APP_TIMEZONE`). O dia vai de 00:00 a 23:59:59 nesse fuso e **não** em UTC.
- Só **edições bem-sucedidas** consomem a cota do dia; requisições recusadas por validação, duplicidade ou inexistência não a consomem.
- A garantia é **atômica**: a escrita usa `findOneAndUpdate` com condição `lastEditedDay ≠ hoje`, então duas edições simultâneas não passam pelo limite.
- Status `429 Too Many Requests` para o limite diário.

### Exclusão (RN-06)

Exclusão **física** (_hard delete_), como recomendado. Resposta `204`; depois, `404`.

### Previsão (RN-07)

- Consulta o endpoint `forecast` do Open-Meteo: `current` (temperatura, precipitação) e `daily` (máx./mín., soma e probabilidade de precipitação, nascer e pôr do sol) para **7 dias**, com `timezone=auto` (horários no fuso do local).
- A consulta usa a coordenada **arredondada a 2 casas decimais** (~1 km), que também é a **chave de cache**. Locais muito próximos compartilham a mesma previsão.
- **Cache no MongoDB** (coleção `weather_cache`) com índice TTL e `expiresAt`. Como o monitor de TTL do MongoDB roda a cada ~60 s, a expiração também é conferida na leitura. `cached: true|false` indica a origem. Falha de cache nunca derruba a consulta.
- **Falhas do provedor:** `429` → `503` + `Retry-After`; `5xx`, timeout ou rede → `502`; payload inesperado → `502`. Não há retentativa automática, para respeitar o provedor.
- **Atribuição** CC BY 4.0 em todas as respostas (`attribution`) e neste README.

### Demais decisões

- **Limites de texto:** `name` 2–100 e `description` 1–280 caracteres; sem caracteres de controle (conteúdo do cliente é dado não confiável). Corpo de requisição limitado a 16 KB.
- **Entrada/saída de coordenadas:** `lat`/`lon` planos na API; internamente `GeoJSON Point` `[lon, lat]`.
- **Identificador:** `ObjectId` do MongoDB exposto como string hexadecimal de 24 caracteres. `id` malformado → `400`; inexistente → `404`.
- **Paginação/filtros (RN-02):** `page`/`limit` (máx. 100), `category`, `environment` e `q`. Ordenação fixa: mais recentes primeiro.
- **Autenticação:** não implementada (opcional). Toda a API é pública, conforme o princípio 1.
- **Framework:** Fastify (rápido, tipado, bom ecossistema OpenAPI). A validação é feita com Zod nas rotas; a especificação OpenAPI é mantida em `src/http/openapi.ts`, alimentada pelas mesmas constantes de domínio (categorias, limites) para não divergir.

---

## Modelo de dados

**Coleção `places`**

```jsonc
{
  "_id": "ObjectId",
  "name": "Parque do Ibirapuera",
  "nameNormalized": "parque do ibirapuera", // usado na busca `q`
  "description": "…",
  "category": "park",
  "environment": "urban",
  "location": { "type": "Point", "coordinates": [-46.6576, -23.5874] }, // [lon, lat]
  "createdAt": "ISODate",
  "updatedAt": "ISODate",
  "lastEditedDay": null, // "YYYY-MM-DD" (APP_TIMEZONE) da última edição
}
```

Índices: `location` **2dsphere** · `{ createdAt: -1, _id: -1 }` · `{ category: 1, environment: 1 }`.

**Coleção `weather_cache`** — `{ _id: "-23.59,-46.66", forecast, fetchedAt, expiresAt }` com índice **TTL** em `expiresAt` (`expireAfterSeconds: 0`).

---

## Testes e qualidade

O projeto possui testes automatizados para verificar as regras de negócio, os serviços e o comportamento das rotas HTTP.

Para executar somente os testes:

```bash
npm test
```

Para executar todas as verificações de qualidade:

```bash
npm run check
```

O comando `npm run check` reúne as seguintes etapas:

1. **Formatação:** verifica se os arquivos seguem o padrão definido pelo Prettier (`format:check`).
2. **Análise estática:** identifica possíveis problemas de código utilizando ESLint (`lint`).
3. **Tipagem:** verifica inconsistências de tipos com TypeScript (`typecheck`).
4. **Testes automatizados:** executa a suíte de testes (`test`).

Para verificar separadamente se o projeto pode ser compilado para produção:

```bash
npm run build
```

O processo de compilação utiliza o TypeScript e gera os arquivos de saída em `dist/`.

### Organização dos testes

- **`test/unit`** — testa regras de domínio (categorias, similaridade, geolocalização, fuso horário, normalização do clima) e os casos de uso do `PlaceService`, incluindo cadastro, duplicidade, limite diário de edição, exclusão, paginação e cache.
- **`test/api`** — testa as rotas HTTP por meio de `fastify.inject`, verificando códigos de status, validações, formato dos erros e documentação OpenAPI/Swagger. Também testa o cliente Open-Meteo com respostas simuladas, incluindo `429`, `5xx`, falhas de rede e payload inválido.
- **`test/helpers`** — contém implementações auxiliares para os testes, como repositório em memória e dependências simuladas.

Os testes automatizados **não precisam de uma instância do MongoDB nem de acesso à internet**. Eles utilizam um repositório em memória que implementa o mesmo contrato `PlaceRepository`, além de simulações para as dependências externas.

### Resultado da execução

Na validação realizada durante o desenvolvimento, o comando `npm run check` foi concluído sem erros, com:

- Prettier: verificação aprovada;
- ESLint: nenhuma ocorrência de erro;
- TypeScript: verificação de tipos aprovada;
- Testes automatizados: **82 testes aprovados, sem falhas**.

### Análise estática e segurança

Além dos testes automatizados, o projeto utiliza ferramentas de análise estática e verificação de segurança:

| Ferramenta  | Uso                                                                        |
| ----------- | -------------------------------------------------------------------------- |
| ESLint      | Identificação de problemas e inconsistências no código.                    |
| Prettier    | Padronização da formatação dos arquivos.                                   |
| TypeScript  | Verificação estática de tipos.                                             |
| Semgrep     | Análise estática de segurança, executada pelo workflow `security.yml`.     |
| Gitleaks    | Verificação de possíveis segredos versionados no repositório.              |
| `npm audit` | Verificação de vulnerabilidades conhecidas nas dependências.               |
| OSV-Scanner | Verificação adicional de vulnerabilidades a partir do `package-lock.json`. |

As verificações automatizadas de segurança estão configuradas no GitHub Actions, por meio do workflow [`security.yml`](.github/workflows/security.yml).

## Atribuição Open-Meteo

Os dados de previsão do tempo são fornecidos por **[Open-Meteo.com](https://open-meteo.com/)** e licenciados sob **[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)**. O uso do serviço gratuito é **não comercial** ([termos](https://open-meteo.com/en/terms)). Esta API retorna a atribuição no campo `attribution` de cada resposta de previsão.

---

## Não implementado / limitações conhecidas

- **Autenticação** (opcional no escopo): não implementada; a API é inteiramente pública.
- **Duplicidade sob concorrência:** a checagem de duplicidade (RN-03) é "consultar e depois inserir". Dois cadastros simultâneos e idênticos podem, em teoria, passar juntos. Resolver exigiria uma estratégia de bloqueio/chave de deduplicação, fora do escopo do MVP. (O limite de edição da RN-05, por outro lado, é atômico.)
- **Similaridade de nomes** é lexical: não reconhece sinônimos nem traduções.
- **Busca textual `q`** é por trecho do nome (regex), sem ranking.
- Itens expressamente **fora do escopo** da Fase 1: frontend, deploy, rolês/reviews, interações sociais, geocodificação, importação do OpenStreetMap, fotos, etc.

---

## Solução de problemas

| Sintoma                                                                                         | Causa provável / solução                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Failed to start the API: connect ECONNREFUSED 127.0.0.1:27017` ou `Server selection timed out` | MongoDB não está rodando, ou `MONGODB_URI` está errada. Inicie o serviço (`brew services start mongodb-community` / `sudo systemctl start mongod`) ou revise a URI do Atlas (e a liberação de IP). |
| `Invalid environment configuration: …`                                                          | Alguma variável do `.env` está inválida; a mensagem indica qual.                                                                                                                                   |
| `502 WEATHER_PROVIDER_UNAVAILABLE`                                                              | Sem internet, ou Open-Meteo indisponível. Tente novamente.                                                                                                                                         |
| `503 WEATHER_PROVIDER_RATE_LIMITED`                                                             | Limite do Open-Meteo atingido. Aguarde o tempo de `Retry-After`; o cache reduz as chamadas.                                                                                                        |
| `429 EDIT_LIMIT_EXCEEDED`                                                                       | O local já foi editado hoje (fuso `APP_TIMEZONE`). Volte após 00:00 nesse fuso.                                                                                                                    |
| `EADDRINUSE :::3000`                                                                            | Porta ocupada. Mude `PORT` no `.env`.                                                                                                                                                              |
| `engines`/versão do Node incompatível                                                           | Use Node 22: `nvm install && nvm use`.                                                                                                                                                             |

---

## Autoria

Projeto desenvolvido por Maria Eduarda Mendonça Fernandes como entrega do **Desafio Rolês — Fase 1**.
