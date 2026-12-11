CREATE TABLE IF NOT EXISTS profissional (
    id            SERIAL PRIMARY KEY,
    nome          TEXT    NOT NULL,
    especialidade TEXT    NOT NULL,
    -- expediente em minutos desde 00:00 e duração de cada consulta
    inicio_min    INTEGER NOT NULL,
    fim_min       INTEGER NOT NULL,
    duracao_min   INTEGER NOT NULL CHECK (duracao_min > 0),
    CHECK (fim_min > inicio_min)
);

CREATE TABLE IF NOT EXISTS paciente (
    id               SERIAL PRIMARY KEY,
    nome             TEXT        NOT NULL,
    cns              CHAR(15)    NOT NULL UNIQUE,
    data_nascimento  DATE        NOT NULL,
    telefone         TEXT,
    criado_em        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agendamento (
    id              SERIAL PRIMARY KEY,
    paciente_id     INTEGER     NOT NULL REFERENCES paciente (id),
    profissional_id INTEGER     NOT NULL REFERENCES profissional (id),
    inicio          TIMESTAMP   NOT NULL,
    status          TEXT        NOT NULL DEFAULT 'agendado'
                    CHECK (status IN ('agendado', 'presente', 'cancelado', 'faltou')),
    motivo_cancelamento TEXT,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Um horário só pode ter um agendamento ativo. A regra fica no banco para valer mesmo com duas
-- recepcionistas agendando ao mesmo tempo; a API só traduz a violação em 409.
CREATE UNIQUE INDEX IF NOT EXISTS uq_horario_ativo
    ON agendamento (profissional_id, inicio) WHERE status <> 'cancelado';

-- O mesmo paciente não pode estar em dois lugares no mesmo horário.
CREATE UNIQUE INDEX IF NOT EXISTS uq_paciente_horario_ativo
    ON agendamento (paciente_id, inicio) WHERE status <> 'cancelado';

CREATE INDEX IF NOT EXISTS idx_agendamento_dia ON agendamento (profissional_id, inicio);
