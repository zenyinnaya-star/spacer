"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

function open(file) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const db = new DatabaseSync(file);
	db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS missions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      cell_mm INTEGER NOT NULL,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      expected_free_cells INTEGER
    );
    CREATE TABLE IF NOT EXISTS readings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mission_id INTEGER NOT NULL REFERENCES missions(id),
      t REAL NOT NULL,              -- seconds since mission start (server clock)
      car_ts REAL,                  -- timestamp reported by the car, if any
      car_id TEXT NOT NULL,
      x REAL NOT NULL, y REAL NOT NULL, theta REAL NOT NULL,   -- metres, radians
      battery INTEGER, status TEXT,
      angles TEXT NOT NULL,         -- JSON array, degrees relative to car heading
      distances TEXT NOT NULL,      -- JSON array, millimetres
      max_range_mm INTEGER, beam_deg REAL
    );
    CREATE INDEX IF NOT EXISTS idx_readings ON readings (mission_id, car_id, t);
    CREATE TABLE IF NOT EXISTS drone_readings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mission_id INTEGER NOT NULL,
      t REAL NOT NULL,
      msg TEXT NOT NULL             -- the standard drone message, as JSON
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mission_id INTEGER NOT NULL,
      t REAL NOT NULL,
      car_id TEXT,
      kind TEXT NOT NULL,
      text TEXT NOT NULL,
      sub TEXT
    );
  `);
	const q = {
		newMission: db.prepare("INSERT INTO missions (started_at, cell_mm, width, height, expected_free_cells) VALUES (?, ?, ?, ?, ?)"),
		endMission: db.prepare("UPDATE missions SET ended_at = ? WHERE id = ? AND ended_at IS NULL"),
		getMission: db.prepare("SELECT * FROM missions WHERE id = ?"),
		missions: db.prepare("SELECT m.*, (SELECT COUNT(*) FROM readings r WHERE r.mission_id = m.id) AS readings FROM missions m ORDER BY m.id DESC LIMIT 100"),
		addReading: db.prepare("INSERT INTO readings (mission_id, t, car_ts, car_id, x, y, theta, battery, status, angles, distances, max_range_mm, beam_deg) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)"),
		addEvent: db.prepare("INSERT INTO events (mission_id, t, car_id, kind, text, sub) VALUES (?,?,?,?,?,?)"),
		events: db.prepare("SELECT t, car_id, kind, text, sub FROM events WHERE mission_id = ? ORDER BY id DESC LIMIT 30"),
		addDrone: db.prepare("INSERT INTO drone_readings (mission_id, t, msg) VALUES (?,?,?)"),
		droneFlight: db.prepare("SELECT t, msg FROM drone_readings WHERE mission_id = ? ORDER BY id"),
		countReadings: db.prepare("SELECT COUNT(*) AS n FROM readings WHERE mission_id = ?")
	};
	return {
		raw: db,
		q,
		newMission: cfg => Number(q.newMission.run(new Date().toISOString(), cfg.cellMm, cfg.width, cfg.height, cfg.expected ?? null).lastInsertRowid),
		close: () => db.close(),
		/** readings for export / replay, filtered. */
		readings({ mission, car, from, to }) {
			let sql = "SELECT t, car_ts, car_id, x, y, theta, battery, status, angles, distances, max_range_mm, beam_deg FROM readings WHERE mission_id = ?";
			const args = [mission];
			if (car) {
				sql += " AND car_id = ?";
				args.push(car);
			}
			if (Number.isFinite(from)) {
				sql += " AND t >= ?";
				args.push(from);
			}
			if (Number.isFinite(to)) {
				sql += " AND t <= ?";
				args.push(to);
			}
			sql += " ORDER BY t, id";
			return db
				.prepare(sql)
				.all(...args)
				.map(r => ({ ...r, angles: JSON.parse(r.angles), distances: JSON.parse(r.distances) }));
		}
	};
}

module.exports = { open };
