import Database from 'better-sqlite3';
import 'dotenv/config';

const db = new Database(process.env.DB_PATH || './nouncil.db');
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS nouncilors (
    discord_id        TEXT PRIMARY KEY,
    wallet_address     TEXT,
    attested_at        INTEGER,
    role_granted_at    INTEGER,
    warned_at          INTEGER,
    removed_at         INTEGER,
    removed_reason     TEXT
  );
`);

export const queries = {
  upsertWallet: db.prepare(`
    INSERT INTO nouncilors (discord_id, wallet_address)
    VALUES (@discord_id, @wallet_address)
    ON CONFLICT(discord_id) DO UPDATE SET wallet_address = excluded.wallet_address
  `),

  setAttested: db.prepare(`
    UPDATE nouncilors SET attested_at = @attested_at WHERE discord_id = @discord_id
  `),

  setRoleGranted: db.prepare(`
    UPDATE nouncilors SET role_granted_at = @role_granted_at WHERE discord_id = @discord_id
  `),

  setWarned: db.prepare(`
    UPDATE nouncilors SET warned_at = @warned_at WHERE discord_id = @discord_id
  `),

  setRemoved: db.prepare(`
    UPDATE nouncilors
    SET removed_at = @removed_at, removed_reason = @removed_reason
    WHERE discord_id = @discord_id
  `),

  getActiveMember: db.prepare(`
    SELECT * FROM nouncilors WHERE discord_id = ? AND removed_at IS NULL
  `),

  getAllActive: db.prepare(`
    SELECT * FROM nouncilors WHERE removed_at IS NULL
  `),
};

export default db;
