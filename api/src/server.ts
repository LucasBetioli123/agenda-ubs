import { criarApp } from "./app.js";
import { criarPool, migrar, seed } from "./db.js";

const pool = criarPool();
await migrar(pool);
await seed(pool);
const app = criarApp(pool);
await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 3000) });
