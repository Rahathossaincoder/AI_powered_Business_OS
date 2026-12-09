import datetime
import decimal
import json
import sqlite3
from typing import Any

import ollama
from django.db import connection as django_connection


MODEL_NAME = "qwen3.5:4b"
MAX_ROWS = 100

# SQL keywords blocked to prevent any mutation attempts.
_BLOCKED_SQL_KEYWORDS = (
    "ATTACH", "ALTER", "CREATE", "DELETE", "DETACH", "DROP",
    "INSERT", "PRAGMA", "REINDEX", "REPLACE", "TRUNCATE", "UPDATE", "VACUUM",
)

# Only these business tables are exposed to the AI, strictly filtered to one organization_id.
# Sensitive tables like `users` (containing password hashes) and Django internals are excluded.
_TENANT_TABLE_FILTERS: dict[str, str] = {
    "organizations": 'SELECT * FROM "organizations" WHERE organization_id = %s',
    "branches": 'SELECT * FROM "branches" WHERE organization_id = %s',
    "organization_settings": 'SELECT * FROM "organization_settings" WHERE organization_id = %s',
    "categories": 'SELECT * FROM "categories" WHERE organization_id = %s',
    "products": 'SELECT * FROM "products" WHERE organization_id = %s',
    "inventory": 'SELECT * FROM "inventory" WHERE organization_id = %s',
    "inventory_transactions": 'SELECT * FROM "inventory_transactions" WHERE organization_id = %s',
    "customers": 'SELECT * FROM "customers" WHERE organization_id = %s',
    "orders": 'SELECT * FROM "orders" WHERE organization_id = %s',
    "order_items": (
        'SELECT * FROM "order_items" '
        'WHERE order_id IN (SELECT order_id FROM "orders" WHERE organization_id = %s)'
    ),
    "payments": 'SELECT * FROM "payments" WHERE organization_id = %s',
    "invoices": 'SELECT * FROM "invoices" WHERE organization_id = %s',
    "receipts": 'SELECT * FROM "receipts" WHERE organization_id = %s',
    "employees": 'SELECT * FROM "employees" WHERE organization_id = %s',
    "roles": 'SELECT * FROM "roles" WHERE organization_id = %s',
    "role_permissions": (
        'SELECT * FROM "role_permissions" '
        'WHERE role_id IN (SELECT role_id FROM "roles" WHERE organization_id = %s)'
    ),
    "audit_logs": 'SELECT * FROM "audit_logs" WHERE organization_id = %s',
    "ai_conversations": 'SELECT * FROM "ai_conversations" WHERE organization_id = %s',
    "ai_messages": (
        'SELECT * FROM "ai_messages" '
        'WHERE conversation_id IN (SELECT conversation_id FROM "ai_conversations" WHERE organization_id = %s)'
    ),
    "ai_tool_calls": (
        'SELECT * FROM "ai_tool_calls" '
        'WHERE conversation_id IN (SELECT conversation_id FROM "ai_conversations" WHERE organization_id = %s)'
    ),
}


def _to_sqlite_value(value: Any) -> Any:
    """Convert Python types (Decimal, date/datetime) into native SQLite values."""
    if isinstance(value, decimal.Decimal):
        return float(value)
    if isinstance(value, (datetime.datetime, datetime.date)):
        return value.isoformat()
    return value


def _validate_read_only_query(query: str) -> str | None:
    clean_query = query.strip()
    if not clean_query:
        return "Error: A SQL query is required."

    statement = clean_query.rstrip(";").strip()
    if not statement.upper().startswith(("SELECT ", "SELECT\n", "WITH ")):
        return "Error: Only read-only SELECT queries are permitted."

    uppercase_query = statement.upper()
    if any(f" {keyword} " in f" {uppercase_query} " for keyword in _BLOCKED_SQL_KEYWORDS):
        return "Error: Database mutation queries are strictly forbidden."

    if ";" in statement:
        return "Error: Only one SQL statement is permitted."

    return None


def _get_allowed_table_definitions() -> list[tuple[str, str]]:
    """Fetch CREATE TABLE SQL for allowed tenant tables from Django's active database."""
    placeholders = ", ".join(["%s"] * len(_TENANT_TABLE_FILTERS))
    table_names = list(_TENANT_TABLE_FILTERS.keys())
    schema_query = f"""
        SELECT name, sql FROM sqlite_master
        WHERE type = 'table'
          AND name IN ({placeholders})
          AND sql IS NOT NULL
        ORDER BY name
    """
    with django_connection.cursor() as cursor:
        cursor.execute(schema_query, table_names)
        return [(row[0], row[1]) for row in cursor.fetchall()]


def _open_isolated_tenant_connection(organization_id: int) -> sqlite3.Connection:
    """Create an isolated in-memory SQLite DB containing ONLY one organization's rows."""
    tenant_db = sqlite3.connect(":memory:")
    tenant_db.execute("PRAGMA foreign_keys = OFF;")

    table_defs = _get_allowed_table_definitions()

    with django_connection.cursor() as src_cursor:
        for table_name, create_sql in table_defs:
            tenant_db.execute(create_sql)

            select_sql = _TENANT_TABLE_FILTERS[table_name]
            src_cursor.execute(select_sql, [organization_id])
            rows = src_cursor.fetchall()
            if not rows:
                continue

            col_count = len(src_cursor.description)
            placeholders = ", ".join(["?"] * col_count)
            converted_rows = [
                tuple(_to_sqlite_value(value) for value in row)
                for row in rows
            ]
            tenant_db.executemany(
                f'INSERT INTO "{table_name}" VALUES ({placeholders})',
                converted_rows,
            )

    tenant_db.commit()
    # Lock the isolated in-memory DB to read-only before running any AI query.
    tenant_db.execute("PRAGMA query_only = ON;")
    return tenant_db


def execute_sqlite_query(query: str, organization_id: int) -> str:
    """Execute one read-only SQL query strictly inside the user's isolated tenant snapshot."""
    if organization_id is None:
        return "Error: No organization workspace is linked to your account."

    validation_error = _validate_read_only_query(query)
    if validation_error:
        return validation_error

    tenant_db = None
    try:
        tenant_db = _open_isolated_tenant_connection(int(organization_id))
        cursor = tenant_db.execute(query.strip().rstrip(";"))
        rows = cursor.fetchmany(MAX_ROWS)
        columns = [column[0] for column in cursor.description or ()]
    except sqlite3.Error as error:
        return f"SQLite execution error: {error}"
    finally:
        if tenant_db is not None:
            tenant_db.close()

    if not rows:
        return "Query executed successfully, but returned 0 rows."

    return f"Columns: {columns}\nData: {rows}"


def get_app_schema() -> str:
    """Return schema definitions for allowed tenant business tables."""
    try:
        tables = _get_allowed_table_definitions()
    except Exception as error:
        raise RuntimeError(f"Unable to read the SQLite schema: {error}") from error

    return "\n\n".join(create_sql for _, create_sql in tables if create_sql)


def _system_instruction(schema: str) -> str:
    return (
        "You are a concise data assistant for the logged-in user's private business workspace. "
        "Use execute_sqlite_query to answer database questions.\n\n"
        "SQL rules:\n"
        "- Generate only SQLite-compatible read-only SELECT queries. Never mutate data.\n"
        "- Use LOWER(column) LIKE '%value%' for text lookups.\n"
        "- When listing products in inventory, ALWAYS aggregate total stock per product across branches using "
        "GROUP BY p.product_id, p.name with SUM(i.quantity) AS total_quantity (unless the user specifically asks per branch).\n"
        "- Limit non-aggregate queries to 100 rows.\n"
        "- All tables are already scoped strictly to the current user's workspace.\n\n"
        "Response formatting rules (STRICT):\n"
        "- NEVER use Markdown tables (no '|' pipe tables) and NEVER use '**bold**' or '#' headings.\n"
        "- Reply in clean, simple plain text with one item per line.\n"
        "- For inventory or product list questions, format your answer exactly like:\n"
        "You have:\n"
        "Product Name: <amount> units\n"
        "Product Name 2: <amount> units\n"
        "- Do not add extra SKU/price/reorder columns, long summaries, or follow-up questions unless the user asks for them.\n\n"
        f"Database schema:\n{schema}"
    )


def _tool_arguments(arguments: Any) -> dict[str, Any]:
    decoded = json.loads(arguments) if isinstance(arguments, str) else arguments
    if not isinstance(decoded, dict) or not isinstance(decoded.get("query"), str):
        raise ValueError("Ollama returned invalid execute_sqlite_query arguments.")
    return decoded


def query_database_assistant(user_prompt: str, organization_id: int) -> str:
    """Answer a natural-language database question scoped strictly to one organization."""
    if not user_prompt.strip():
        raise ValueError("A user prompt is required.")
    if organization_id is None:
        raise ValueError("Your account is not linked to an organization workspace.")

    # Expose a tool signature that ONLY accepts `query`; `organization_id` is locked server-side.
    def execute_sqlite_query_tool(query: str) -> str:
        """Execute one read-only SELECT query on the current user's workspace database."""
        return execute_sqlite_query(query, organization_id=organization_id)

    execute_sqlite_query_tool.__name__ = "execute_sqlite_query"

    messages: list[dict[str, Any]] = [
        {"role": "system", "content": _system_instruction(get_app_schema())},
        {"role": "user", "content": user_prompt},
    ]

    try:
        response = ollama.chat(
            model=MODEL_NAME,
            messages=messages,
            tools=[execute_sqlite_query_tool],
            options={"temperature": 0.1},
        )
    except Exception as error:
        raise RuntimeError(f"Unable to contact Ollama: {error}") from error

    tool_calls = response["message"].get("tool_calls", [])
    if not tool_calls:
        return response["message"]["content"]

    messages.append(response["message"])

    for tool_call in tool_calls:
        function = tool_call["function"]
        if function["name"] != "execute_sqlite_query":
            raise RuntimeError(f"Unsupported Ollama tool: {function['name']}")

        args = _tool_arguments(function["arguments"])
        result = execute_sqlite_query(args["query"], organization_id=organization_id)
        messages.append({"role": "tool", "content": result})

    try:
        final_response = ollama.chat(
            model=MODEL_NAME,
            messages=messages,
            options={"temperature": 0.2},
        )
    except Exception as error:
        raise RuntimeError(f"Unable to get Ollama's final response: {error}") from error

    return final_response["message"]["content"]
