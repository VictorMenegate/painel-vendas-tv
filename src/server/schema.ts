import type { Db } from './db.ts'

export { semear } from './semente.ts'

export function criarTabelas(db: Db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  loja TEXT NOT NULL,
  semente INTEGER NOT NULL,
  simulador INTEGER NOT NULL DEFAULT 1 CHECK (simulador IN (0, 1)),
  velocidade INTEGER NOT NULL DEFAULT 1 CHECK (velocidade BETWEEN 1 AND 20)
);
CREATE TABLE IF NOT EXISTS canal (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL UNIQUE,
  cor TEXT NOT NULL,
  vendas_dia INTEGER NOT NULL CHECK (vendas_dia >= 0),
  limite_min INTEGER NOT NULL DEFAULT 10 CHECK (limite_min BETWEEN 1 AND 240),
  pausado INTEGER NOT NULL DEFAULT 0 CHECK (pausado IN (0, 1)),
  sincronizado_em INTEGER
);
CREATE TABLE IF NOT EXISTS venda (
  id INTEGER PRIMARY KEY,
  canal_id INTEGER NOT NULL REFERENCES canal(id),
  produto TEXT NOT NULL,
  cidade TEXT NOT NULL,
  valor INTEGER NOT NULL CHECK (valor > 0),
  em INTEGER NOT NULL,
  dia TEXT NOT NULL,
  minuto INTEGER NOT NULL CHECK (minuto BETWEEN 0 AND 1439),
  cancelada_em INTEGER
);
CREATE INDEX IF NOT EXISTS venda_dia ON venda (dia, canal_id, minuto, valor) WHERE cancelada_em IS NULL;
CREATE INDEX IF NOT EXISTS venda_em ON venda (em);
-- AUTOINCREMENT: o id é o cursor das TVs e não pode ser reaproveitado depois da limpeza.
CREATE TABLE IF NOT EXISTS evento (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL CHECK (tipo IN ('venda', 'cancelamento', 'meta', 'lote', 'config')),
  venda_id INTEGER REFERENCES venda(id),
  dados TEXT,
  em INTEGER NOT NULL,
  CHECK ((tipo IN ('venda', 'cancelamento')) = (venda_id IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS mes (
  mes TEXT PRIMARY KEY CHECK (mes GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  pesos TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS faixa (
  mes TEXT NOT NULL REFERENCES mes(mes) ON DELETE CASCADE,
  ordem INTEGER NOT NULL,
  nome TEXT NOT NULL,
  valor INTEGER NOT NULL CHECK (valor > 0),
  principal INTEGER NOT NULL CHECK (principal IN (0, 1)),
  PRIMARY KEY (mes, ordem)
);
CREATE UNIQUE INDEX IF NOT EXISTS faixa_principal ON faixa (mes) WHERE principal = 1;
CREATE TABLE IF NOT EXISTS dia_especial (
  dia TEXT PRIMARY KEY,
  mes TEXT NOT NULL REFERENCES mes(mes) ON DELETE CASCADE,
  peso INTEGER NOT NULL CHECK (peso BETWEEN 0 AND 500),
  motivo TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS conquista (
  escopo TEXT NOT NULL CHECK (escopo IN ('dia', 'mes')),
  periodo TEXT NOT NULL,
  valor INTEGER NOT NULL,
  em INTEGER NOT NULL,
  PRIMARY KEY (escopo, periodo, valor)
);
CREATE TABLE IF NOT EXISTS tv (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  cenas TEXT NOT NULL,
  volume INTEGER NOT NULL DEFAULT 60 CHECK (volume BETWEEN 0 AND 100),
  antimarca INTEGER NOT NULL DEFAULT 1 CHECK (antimarca IN (0, 1)),
  repouso_de INTEGER CHECK (repouso_de BETWEEN 0 AND 1439),
  repouso_ate INTEGER CHECK (repouso_ate BETWEEN 0 AND 1439),
  vista_em INTEGER,
  CHECK ((repouso_de IS NULL) = (repouso_ate IS NULL))
);`)
}
