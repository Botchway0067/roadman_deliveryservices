import sqlite3

con = sqlite3.connect("roadman.db")
tables = [r[0] for r in con.execute(
    "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
)]
print("Tables:")
for t in tables:
    print(f"  - {t}")

print()
print("Users:")
for row in con.execute("SELECT id, email, role FROM users"):
    print(f"  {row[1]}  ({row[2]})")

con.close()