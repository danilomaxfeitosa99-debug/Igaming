import fs from 'fs';
import path from 'path';
import { query } from './connection';
import { createLogger } from '../utils/logger';

const log = createLogger();

/**
 * Executa o schema.sql e migrações evolutivas.
 */
export async function runMigrations() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf-8');

  // Divide em statements
  const allStatements = schema
    .split(';')
    .map(s => s.trim())
    .filter(s => s.length > 0 && !s.startsWith('--'));

  for (const statement of allStatements) {
    const isCreateTable = statement.toUpperCase().startsWith('CREATE TABLE');
    if (isCreateTable) {
      // CREATE TABLE não pode falhar silenciosamente
      await query(statement);
    } else {
      // ALTER TABLE / CREATE INDEX podem ser opcionais
      await query(statement).catch((err: any) => {
        log.warn({ statement: statement.substring(0, 80) }, `Ignorado: ${(err.message || String(err)).substring(0, 120)}`);
      });
    }
  }

  // Migrações evolutivas para tabelas existentes
  await migrateDailyMetrics();

  log.info('Migrações executadas com sucesso');
}

/**
 * Garante que daily_metrics tenha a coluna goal e constraints corretas.
 */
async function migrateDailyMetrics() {
  const statements = [
    `ALTER TABLE daily_metrics ADD COLUMN IF NOT EXISTS goal VARCHAR(50)`,
    `UPDATE daily_metrics SET goal = 'unknown' WHERE goal IS NULL`,
    `ALTER TABLE daily_metrics ALTER COLUMN goal SET DEFAULT 'unknown'`,
    `ALTER TABLE daily_metrics ALTER COLUMN goal SET NOT NULL`,
    `ALTER TABLE daily_metrics DROP CONSTRAINT IF EXISTS daily_metrics_date_currency_key`,
    `ALTER TABLE daily_metrics DROP CONSTRAINT IF EXISTS daily_metrics_date_goal_currency_key`,
    `ALTER TABLE daily_metrics ADD CONSTRAINT daily_metrics_date_goal_currency_key UNIQUE (date, goal, currency)`,
  ];

  for (const stmt of statements) {
    await query(stmt).catch((err: any) => {
      log.warn({ statement: stmt.substring(0, 80) }, `Ignorado: ${(err.message || String(err)).substring(0, 120)}`);
    });
  }
}