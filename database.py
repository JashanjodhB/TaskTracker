import sqlite3
import os

DB_PATH = os.path.join(os.path.dirname(__file__), "tasktracker.db")


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    with get_db() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS projects (
                id        INTEGER PRIMARY KEY AUTOINCREMENT,
                name      TEXT NOT NULL,
                description TEXT,
                color     TEXT NOT NULL DEFAULT '#6366f1',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS tasks (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                title       TEXT NOT NULL,
                description TEXT,
                status      TEXT NOT NULL DEFAULT 'todo'
                                CHECK(status IN ('todo','in_progress','done')),
                priority    TEXT NOT NULL DEFAULT 'medium'
                                CHECK(priority IN ('low','medium','high')),
                due_date    DATE,
                created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at  DATETIME DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS links (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
                task_id    INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
                url        TEXT NOT NULL,
                title      TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS task_images (
                id            INTEGER PRIMARY KEY AUTOINCREMENT,
                task_id       INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
                filename      TEXT NOT NULL,
                original_name TEXT NOT NULL,
                created_at    DATETIME DEFAULT CURRENT_TIMESTAMP
            );
                           
            CREATE TABLE IF NOT EXISTS daily_entries (
                id                  INTEGER PRIMARY KEY AUTOINCREMENT,
                date                DATE NOT NULL UNIQUE DEFAULT (DATE('now')),
                time_in             TIME,
                lunch_in            TIME,
                lunch_out           TIME,
                time_out            TIME,
                total_hours_worked  REAL,
                accomplishments     TEXT,
                created_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at          DATETIME DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TRIGGER IF NOT EXISTS tasks_updated_at
            AFTER UPDATE ON tasks
            BEGIN
                UPDATE tasks SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
            END;

            CREATE TRIGGER IF NOT EXISTS daily_entries_updated_at
            AFTER UPDATE ON daily_entries
            BEGIN
                UPDATE daily_entries SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
            END;
        """)
