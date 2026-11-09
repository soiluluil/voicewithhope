"""Export the existing local Voice With Hope SQLite database into D1-compatible SQL.
Run locally only. The generated SQL contains private subscriber/admin data; never commit or upload it.
"""
import argparse, json, sqlite3
from pathlib import Path

TABLES = [
 "posts","issues","votes","subscribers","admins","audit_logs",
 "analytics_events","platform_settings","security_state","newsletter_delivery_logs"
]
def lit(v):
    if v is None: return "NULL"
    if isinstance(v,(int,float)): return str(v)
    return "'" + str(v).replace("'","''") + "'"

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("database", help="Path to the backed-up voice_with_hope.db")
    ap.add_argument("--output",default="migration-export/import_existing_data.sql")
    args=ap.parse_args()
    db=Path(args.database)
    if not db.is_file(): raise SystemExit("Database file not found.")
    con=sqlite3.connect(f"file:{db.resolve()}?mode=ro",uri=True)
    integrity=con.execute("PRAGMA integrity_check").fetchone()[0]
    if integrity!="ok": raise SystemExit(f"SQLite integrity check failed: {integrity}")
    out=["-- PRIVATE DATA EXPORT. Do not commit this file.","PRAGMA foreign_keys=OFF;"]
    for table in TABLES:
        exists=con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",(table,)).fetchone()
        if not exists: continue
        cols=[r[1] for r in con.execute(f'PRAGMA table_info("{table}")')]
        rows=con.execute(f'SELECT * FROM "{table}"').fetchall()
        for row in rows:
            names=",".join('"'+c.replace('"','""')+'"' for c in cols)
            values=",".join(lit(v) for v in row)
            out.append(f'INSERT INTO "{table}" ({names}) VALUES ({values});')
        print(f"{table}: {len(rows)} rows")
    out.append("PRAGMA foreign_keys=ON;")
    target=Path(args.output);target.parent.mkdir(parents=True,exist_ok=True)
    target.write_text("\\n".join(out)+"\\n",encoding="utf-8")
    print(f"Integrity: {integrity}. Wrote {target}. Keep this file private.")
    con.close()
if __name__=="__main__": main()
