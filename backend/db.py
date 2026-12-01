from django.db import connection
with connection.cursor() as c:
    c.execute("SELECT sql FROM sqlite_master WHERE type='table' ORDER BY name")
    print("\n\n".join(row[0] for row in c.fetchall() if row[0]))