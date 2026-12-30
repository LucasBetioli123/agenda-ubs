# Agenda UBS: marcação de consultas sem dois pacientes no mesmo horário

[![ci](https://github.com/LucasBetioli123/agenda-ubs/actions/workflows/ci.yml/badge.svg)](https://github.com/LucasBetioli123/agenda-ubs/actions/workflows/ci.yml)

**[Abrir a demonstração](https://lucasbetioli123.github.io/agenda-ubs/)** e marcar uma consulta, sem instalar nada. No navegador, um script faz o papel da API e do
banco, com pacientes inventados.

[![Tela da recepção: grade do dia da Dra. Ana Souza e a ficha de agendamento aberta às 09:20](docs/tela.png)](https://lucasbetioli123.github.io/agenda-ubs/)

Sistema de recepção para uma Unidade Básica de Saúde. Quem atende escolhe o profissional e o dia, vê os horários
livres, encontra o paciente pelo Cartão Nacional de Saúde (CNS) e marca, cancela ou registra a chegada.

- **Dez pessoas marcando o mesmo horário ao mesmo tempo: uma consegue, nove recebem aviso.** Há um teste para isso,
  com PostgreSQL de verdade.
- **A API nunca devolve o número do cartão inteiro**, só os quatro últimos dígitos. Dado de saúde é dado sensível.
- **Feito para o balcão:** funciona só com o teclado, no celular, e com uma fonte pensada para baixa visão.

Os pacientes da imagem são fictícios.

**Stack:** React 19 + TypeScript (Vite) no front, Node.js + TypeScript (Fastify, zod) na API, PostgreSQL 16,
Vitest + Testing Library, Docker Compose, GitHub Actions.

```
web/   React + TS   ── /api ──▶   api/   Node + TS (Fastify)   ──▶   PostgreSQL
```

## O que a recepção faz

- Escolhe profissional e dia e vê a grade de horários, gerada a partir do expediente de cada um (ex.: clínica geral
  das 7h às 12h, de 20 em 20 minutos). Sábado e domingo não têm atendimento.
- Vê de relance a ocupação do dia: uma régua com um traço por horário (livre, agendado, chegou).
- Agenda pelo CNS do paciente. O número é validado pelo algoritmo do Ministério da Saúde (definitivo começando
  com 1/2 e provisório começando com 7/8/9).
- Cancela informando o motivo, o que libera o horário, e registra a chegada do paciente.

## Decisões

- **Sem dupla marcação, mesmo com duas recepcionistas ao mesmo tempo.** A regra está no banco, em índices únicos
  parciais (`profissional_id, inicio` e `paciente_id, inicio` onde `status <> 'cancelado'`), e não num `SELECT` antes do
  `INSERT`. A API traduz a violação em `409`. Um teste dispara 10 agendamentos simultâneos no mesmo horário e confere
  que exatamente 1 passa.
- **Dado de saúde é dado sensível (LGPD, art. 11).** A API nunca devolve o CNS completo (só `*** **** **** 1234`) e não
  lista pacientes sem filtro: a busca exige o CNS inteiro.
- **Horário local.** `inicio` é `TIMESTAMP` sem fuso e trafega como `YYYY-MM-DDTHH:MM`; a agenda é da unidade, não do
  navegador de quem abre.
- **Tela para o balcão.** Fonte Atkinson Hyperlegible, feita para baixa visão, porque 0/O e 1/l não podem se confundir
  num CNS de 15 dígitos. Funciona pelo teclado e no celular, onde a ficha abre na parte de baixo da tela.
- **Validação na borda** com zod; erros de negócio viram 400 (dados), 404, 409 (conflito) e 422 (horário fora da grade
  ou fim de semana).

## Rodar

```bash
docker compose up -d            # Postgres + API (porta 3000, cria tabelas e profissionais de exemplo)
cd web && npm install && npm run dev     # http://localhost:5173
```

Sem Docker para a API: `cd api && npm install && DATABASE_URL=postgres://ubs:ubs@localhost:5432/ubs npm run dev`.

Cadastro de paciente de teste (CNS fictício, válido pelo algoritmo):

```bash
curl -X POST localhost:3000/pacientes -H 'content-type: application/json' \
     -d '{"nome":"Maria da Silva","cns":"198765432100003","dataNascimento":"1980-05-10"}'
```

## API

| Método | Rota | |
|---|---|---|
| GET | `/profissionais` | lista com expediente |
| POST | `/pacientes` | cadastro; 400 se o CNS for inválido, 409 se já existir |
| GET | `/pacientes?cns=` | busca pelo CNS completo |
| GET | `/agenda?data=&profissionalId=` | grade do dia com livres e ocupados |
| POST | `/agendamentos` | `{pacienteId, profissionalId, inicio}`; 409 se ocupado |
| POST | `/agendamentos/:id/cancelar` | `{motivo}` |
| POST | `/agendamentos/:id/checkin` | marca presença |

## Testes

```bash
cd api && TEST_DATABASE_URL=postgres://ubs:ubs@localhost:5432/ubs npm test   # 12 testes; os de API pulam sem banco
cd web && npm test                                                          # 11 testes de interface
```

- `api/test/regras.test.ts`: validação e máscara do CNS, grade de horários, dias úteis.
- `api/test/api.test.ts`: API com Postgres real: cadastro, CNS inválido/repetido, agenda do dia, horário fora da
  grade, concorrência, cancelamento e check-in.
- `web/src/App.test.tsx`: a tela contra uma API falsa: lista horários, agenda pelo CNS, mostra erro de paciente
  inexistente e o conflito quando outra pessoa pegou o horário antes, cancela com motivo, fecha a ficha ao trocar de
  profissional e avisa quando o servidor não responde.

## Próximos passos

- Impedir marcação em horário que já passou.
- Autenticação da recepção e trilha de auditoria de quem marcou ou cancelou.
- Marcar `faltou` automaticamente no fim do dia e um relatório de absenteísmo por profissional.
- Integração com o CADSUS para buscar o paciente pelo CNS em vez de cadastrar à mão.
