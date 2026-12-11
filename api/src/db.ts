import { readFileSync } from "node:fs";
import pg from "pg";

// TIMESTAMP sem fuso: horário local da UBS, devolvido como texto "YYYY-MM-DDTHH:MM" (sem conversão para UTC)
pg.types.setTypeParser(1114, (v) => v.replace(" ", "T").slice(0, 16));
pg.types.setTypeParser(1082, (v) => v);

export function criarPool(url = process.env.DATABASE_URL ?? "postgres://ubs:ubs@localhost:5432/ubs") {
  return new pg.Pool({ connectionString: url, max: 10 });
}

export async function migrar(pool: pg.Pool) {
  const sql = readFileSync(new URL("./schema.sql", import.meta.url), "utf-8");
  await pool.query(sql);
}

export async function seed(pool: pg.Pool) {
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM profissional");
  if (rows[0].n > 0) return;
  await pool.query(`
    INSERT INTO profissional (nome, especialidade, inicio_min, fim_min, duracao_min) VALUES
      ('Dra. Ana Souza',      'Clínica geral', 7 * 60, 12 * 60, 20),
      ('Dr. Paulo Lima',      'Pediatria',     13 * 60, 17 * 60, 30),
      ('Enf. Carla Mendes',   'Enfermagem',    7 * 60, 11 * 60, 15)`);
}
