import os
import uuid
import sqlite3
from flask import Flask, jsonify, request, render_template, abort
from werkzeug.utils import secure_filename
from database import get_db, init_db

app = Flask(__name__)

UPLOAD_DIR = os.path.join(os.path.dirname(__file__), "static", "uploads")
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"}


def row_to_dict(row):
    return dict(row) if row else None


# ── UI ──────────────────────────────────────────────────────────────────────

@app.route("/")
def index():
    return render_template("index.html")


# ── Projects ─────────────────────────────────────────────────────────────────

@app.route("/api/projects", methods=["GET"])
def list_projects():
    with get_db() as db:
        rows = db.execute(
            "SELECT *, (SELECT COUNT(*) FROM tasks WHERE project_id = projects.id) AS task_count "
            "FROM projects ORDER BY created_at DESC"
        ).fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/api/projects", methods=["POST"])
def create_project():
    data = request.json
    name = (data.get("name") or "").strip()
    if not name:
        abort(400, "name is required")
    with get_db() as db:
        cur = db.execute(
            "INSERT INTO projects (name, description, color) VALUES (?, ?, ?)",
            (name, data.get("description", ""), data.get("color", "#6366f1")),
        )
        row = db.execute("SELECT * FROM projects WHERE id = ?", (cur.lastrowid,)).fetchone()
    return jsonify(row_to_dict(row)), 201


@app.route("/api/projects/<int:pid>", methods=["GET"])
def get_project(pid):
    with get_db() as db:
        row = db.execute("SELECT * FROM projects WHERE id = ?", (pid,)).fetchone()
    if not row:
        abort(404)
    return jsonify(row_to_dict(row))


@app.route("/api/projects/<int:pid>", methods=["PUT"])
def update_project(pid):
    data = request.json
    with get_db() as db:
        db.execute(
            "UPDATE projects SET name=?, description=?, color=? WHERE id=?",
            (data.get("name"), data.get("description"), data.get("color"), pid),
        )
        row = db.execute("SELECT * FROM projects WHERE id = ?", (pid,)).fetchone()
    if not row:
        abort(404)
    return jsonify(row_to_dict(row))


@app.route("/api/projects/<int:pid>", methods=["DELETE"])
def delete_project(pid):
    with get_db() as db:
        db.execute("DELETE FROM projects WHERE id = ?", (pid,))
    return "", 204


# ── Tasks ─────────────────────────────────────────────────────────────────────

@app.route("/api/projects/<int:pid>/tasks", methods=["GET"])
def list_tasks(pid):
    status = request.args.get("status")
    query = "SELECT * FROM tasks WHERE project_id = ?"
    params = [pid]
    if status:
        query += " AND status = ?"
        params.append(status)
    query += " ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, created_at DESC"
    with get_db() as db:
        rows = db.execute(query, params).fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/api/projects/<int:pid>/tasks", methods=["POST"])
def create_task(pid):
    data = request.json
    title = (data.get("title") or "").strip()
    if not title:
        abort(400, "title is required")
    with get_db() as db:
        cur = db.execute(
            "INSERT INTO tasks (project_id, title, description, status, priority, due_date) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (
                pid,
                title,
                data.get("description", ""),
                data.get("status", "todo"),
                data.get("priority", "medium"),
                data.get("due_date"),
            ),
        )
        row = db.execute("SELECT * FROM tasks WHERE id = ?", (cur.lastrowid,)).fetchone()
    return jsonify(row_to_dict(row)), 201


@app.route("/api/tasks/<int:tid>", methods=["PUT"])
def update_task(tid):
    data = request.json
    with get_db() as db:
        db.execute(
            "UPDATE tasks SET title=?, description=?, status=?, priority=?, due_date=? WHERE id=?",
            (
                data.get("title"),
                data.get("description"),
                data.get("status"),
                data.get("priority"),
                data.get("due_date"),
                tid,
            ),
        )
        row = db.execute("SELECT * FROM tasks WHERE id = ?", (tid,)).fetchone()
    if not row:
        abort(404)
    return jsonify(row_to_dict(row))


@app.route("/api/tasks/<int:tid>", methods=["DELETE"])
def delete_task(tid):
    with get_db() as db:
        db.execute("DELETE FROM tasks WHERE id = ?", (tid,))
    return "", 204


# ── Links ─────────────────────────────────────────────────────────────────────

@app.route("/api/projects/<int:pid>/links", methods=["GET"])
def list_project_links(pid):
    with get_db() as db:
        rows = db.execute(
            "SELECT * FROM links WHERE project_id = ? AND task_id IS NULL ORDER BY created_at DESC",
            (pid,),
        ).fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/api/projects/<int:pid>/links", methods=["POST"])
def create_project_link(pid):
    data = request.json
    url = (data.get("url") or "").strip()
    if not url:
        abort(400, "url is required")
    with get_db() as db:
        cur = db.execute(
            "INSERT INTO links (project_id, url, title) VALUES (?, ?, ?)",
            (pid, url, data.get("title", "")),
        )
        row = db.execute("SELECT * FROM links WHERE id = ?", (cur.lastrowid,)).fetchone()
    return jsonify(row_to_dict(row)), 201


@app.route("/api/tasks/<int:tid>/links", methods=["GET"])
def list_task_links(tid):
    with get_db() as db:
        rows = db.execute(
            "SELECT * FROM links WHERE task_id = ? ORDER BY created_at DESC", (tid,)
        ).fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/api/tasks/<int:tid>/links", methods=["POST"])
def create_task_link(tid):
    data = request.json
    url = (data.get("url") or "").strip()
    if not url:
        abort(400, "url is required")
    with get_db() as db:
        task = db.execute("SELECT project_id FROM tasks WHERE id = ?", (tid,)).fetchone()
        if not task:
            abort(404)
        cur = db.execute(
            "INSERT INTO links (project_id, task_id, url, title) VALUES (?, ?, ?, ?)",
            (task["project_id"], tid, url, data.get("title", "")),
        )
        row = db.execute("SELECT * FROM links WHERE id = ?", (cur.lastrowid,)).fetchone()
    return jsonify(row_to_dict(row)), 201


@app.route("/api/links/<int:lid>", methods=["DELETE"])
def delete_link(lid):
    with get_db() as db:
        db.execute("DELETE FROM links WHERE id = ?", (lid,))
    return "", 204


# ── Images ────────────────────────────────────────────────────────────────────

@app.route("/api/tasks/<int:tid>/images", methods=["GET"])
def list_task_images(tid):
    with get_db() as db:
        rows = db.execute(
            "SELECT * FROM task_images WHERE task_id = ? ORDER BY created_at DESC", (tid,)
        ).fetchall()
    return jsonify([{**dict(r), "url": f"/static/uploads/{r['filename']}"} for r in rows])


@app.route("/api/tasks/<int:tid>/images", methods=["POST"])
def upload_task_image(tid):
    file = request.files.get("image")
    if not file or not file.filename:
        abort(400, "image file is required")
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        abort(400, "unsupported image type")
    ext = os.path.splitext(secure_filename(file.filename))[1].lower() or ".jpg"
    filename = uuid.uuid4().hex + ext
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    file.save(os.path.join(UPLOAD_DIR, filename))
    with get_db() as db:
        task = db.execute("SELECT id FROM tasks WHERE id = ?", (tid,)).fetchone()
        if not task:
            os.remove(os.path.join(UPLOAD_DIR, filename))
            abort(404)
        cur = db.execute(
            "INSERT INTO task_images (task_id, filename, original_name) VALUES (?, ?, ?)",
            (tid, filename, file.filename),
        )
        row = db.execute("SELECT * FROM task_images WHERE id = ?", (cur.lastrowid,)).fetchone()
    return jsonify({**dict(row), "url": f"/static/uploads/{filename}"}), 201


@app.route("/api/images/<int:iid>", methods=["DELETE"])
def delete_image(iid):
    with get_db() as db:
        row = db.execute("SELECT filename FROM task_images WHERE id = ?", (iid,)).fetchone()
        if row:
            filepath = os.path.join(UPLOAD_DIR, row["filename"])
            db.execute("DELETE FROM task_images WHERE id = ?", (iid,))
            if os.path.exists(filepath):
                os.remove(filepath)
    return "", 204



# ── Daily Entries ────────────────────────────────────────────────────────

def calculate_hours_worked(time_in, lunch_in, lunch_out, time_out):
    """Calculate total hours worked given time in/out and lunch break times."""
    from datetime import datetime
    if not all([time_in, lunch_in, lunch_out, time_out]):
        return None
    
    try:
        # Parse time strings in HH:MM format
        t_in = datetime.strptime(time_in, "%H:%M")
        l_in = datetime.strptime(lunch_in, "%H:%M")
        l_out = datetime.strptime(lunch_out, "%H:%M")
        t_out = datetime.strptime(time_out, "%H:%M")
        
        # Calculate total minutes
        lunch_duration = (l_out - l_in).total_seconds() / 60
        total_duration = (t_out - t_in).total_seconds() / 60
        hours_worked = (total_duration - lunch_duration) / 60
        
        return round(hours_worked, 2)
    except ValueError:
        return None


@app.route("/api/daily_entries", methods=["GET"])
def list_daily_entries():
    """Get all daily entries, optionally filtered by date range."""
    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")
    
    query = "SELECT * FROM daily_entries"
    params = []
    
    if start_date:
        query += " AND date >= ?"
        params.append(start_date)
    if end_date:
        query += " AND date <= ?"
        params.append(end_date)
    
    query = query.replace(" AND ", " WHERE ", 1) if params else query
    query += " ORDER BY date DESC"
    
    with get_db() as db:
        rows = db.execute(query, params).fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/api/daily_entries", methods=["POST"])
def create_daily_entry():
    """Create a new daily entry."""
    data = request.json
    entry_date = data.get("date")
    
    if not entry_date:
        abort(400, "date is required")
    
    time_in = data.get("time_in")
    lunch_in = data.get("lunch_in")
    lunch_out = data.get("lunch_out")
    time_out = data.get("time_out")
    accomplishments = data.get("accomplishments", "")
    
    # Calculate total hours if all times are provided
    total_hours = calculate_hours_worked(time_in, lunch_in, lunch_out, time_out)
    
    with get_db() as db:
        try:
            cur = db.execute(
                "INSERT INTO daily_entries (date, time_in, lunch_in, lunch_out, time_out, total_hours_worked, accomplishments) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (entry_date, time_in, lunch_in, lunch_out, time_out, total_hours, accomplishments),
            )
            row = db.execute("SELECT * FROM daily_entries WHERE id = ?", (cur.lastrowid,)).fetchone()
        except sqlite3.IntegrityError:
            abort(409, f"Entry for {entry_date} already exists")
    
    return jsonify(row_to_dict(row)), 201


@app.route("/api/daily_entries/<date>", methods=["GET"])
def get_daily_entry(date):
    """Get a specific daily entry by date."""
    with get_db() as db:
        row = db.execute("SELECT * FROM daily_entries WHERE date = ?", (date,)).fetchone()
    if not row:
        abort(404, f"No entry found for {date}")
    return jsonify(row_to_dict(row))


@app.route("/api/daily_entries/<date>", methods=["PUT"])
def update_daily_entry(date):
    """Update a daily entry."""
    data = request.json
    
    with get_db() as db:
        # Check if entry exists
        existing = db.execute("SELECT id FROM daily_entries WHERE date = ?", (date,)).fetchone()
        if not existing:
            abort(404, f"No entry found for {date}")
        
        time_in = data.get("time_in")
        lunch_in = data.get("lunch_in")
        lunch_out = data.get("lunch_out")
        time_out = data.get("time_out")
        accomplishments = data.get("accomplishments")
        
        # Recalculate total hours if time fields are provided
        total_hours = None
        if time_in or lunch_in or lunch_out or time_out:
            # Get existing values for any fields not being updated
            entry = db.execute("SELECT * FROM daily_entries WHERE date = ?", (date,)).fetchone()
            t_in = time_in or entry["time_in"]
            l_in = lunch_in or entry["lunch_in"]
            l_out = lunch_out or entry["lunch_out"]
            t_out = time_out or entry["time_out"]
            total_hours = calculate_hours_worked(t_in, l_in, l_out, t_out)
        
        db.execute(
            "UPDATE daily_entries SET time_in=?, lunch_in=?, lunch_out=?, time_out=?, total_hours_worked=?, accomplishments=? WHERE date=?",
            (time_in, lunch_in, lunch_out, time_out, total_hours, accomplishments, date),
        )
        row = db.execute("SELECT * FROM daily_entries WHERE date = ?", (date,)).fetchone()
    
    return jsonify(row_to_dict(row))


@app.route("/api/daily_entries/<date>", methods=["DELETE"])
def delete_daily_entry(date):
    """Delete a daily entry."""
    with get_db() as db:
        db.execute("DELETE FROM daily_entries WHERE date = ?", (date,))
    return "", 204


@app.route("/api/weekly_hours", methods=["GET"])
def get_weekly_hours():
    """Get the total hours worked for the current week (Monday-Sunday)."""
    week_start = request.args.get("week_start")
    
    with get_db() as db:
        if week_start:
            # Get hours for a specific week starting on the given Monday
            query = "SELECT SUM(total_hours_worked) as weekly_hours FROM daily_entries WHERE date >= ? AND date < DATE(?, '+7 days')"
            row = db.execute(query, (week_start, week_start)).fetchone()
        else:
            # Get hours for current week (Monday to today)
            query = "SELECT SUM(total_hours_worked) as weekly_hours FROM daily_entries WHERE date >= DATE('now', 'weekday 1', '-7 days') AND date <= DATE('now')"
            row = db.execute(query).fetchone()
    
    weekly_total = row["weekly_hours"] or 0.0
    return jsonify({"weekly_hours": round(weekly_total, 2)})


# ── Startup ───────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    init_db()
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    print("TaskTracker running → http://localhost:5000")
    app.run(debug=True, port=5000)
