import datetime
import decimal
import json
import re
import sqlite3
import uuid
from typing import Any

import ollama
from django.db import connection as django_connection, transaction
from django.db.models import Q
from django.utils.text import slugify

from catalog.models import Category, Product
from core.models import Branch
from inventory.services import create_inventory_record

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
        "Use execute_sqlite_query only for read-only database questions. Use add_product for requested additions "
        "and remove_product for requested removals. Never use SQL to change data.\n"
        "A new product defaults to category Uncategorized, unit pcs, and cost price 0 when those details are "
        "not provided. Stock is added to the selected active branch, or the main active branch when All Branches "
        "is selected.\n"
        "Product removal only deactivates a product. Do not remove it until the user's current message explicitly "
        "says 'confirm removal of <the exact product name>'. An initial remove request is not confirmation.\n\n"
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
    if not isinstance(decoded, dict):
        raise ValueError("Ollama returned invalid tool arguments.")
    return decoded


def _validate_tool_fields(
    tool_name: str, arguments: dict[str, Any], required: set[str], allowed: set[str]
) -> None:
    if not required.issubset(arguments) or not arguments.keys() <= allowed:
        raise ValueError(f"Ollama returned invalid {tool_name} arguments.")


def _resolve_active_branch(organization_id: int, branch_id: str | int | None) -> Branch:
    branches = Branch.objects.filter(organization_id=organization_id, is_active=True)
    if branch_id and str(branch_id).upper() != "ALL":
        selected = Q(code__iexact=str(branch_id))
        if str(branch_id).isdigit():
            selected |= Q(pk=int(branch_id))
        branch = branches.filter(selected).first()
        if branch is None:
            raise ValueError("The selected active branch was not found in your workspace.")
        return branch

    branch = branches.filter(is_main_branch=True).first() or branches.order_by("pk").first()
    if branch is None:
        raise ValueError("Create an active branch before adding inventory.")
    return branch


def _price_value(value: Any, field_name: str) -> decimal.Decimal:
    try:
        price = decimal.Decimal(str(value))
    except decimal.InvalidOperation as error:
        raise ValueError(f"{field_name} must be a valid amount.") from error
    if not price.is_finite() or price < 0:
        raise ValueError(f"{field_name} must be a non-negative amount.")
    if price.as_tuple().exponent < -2 or price >= decimal.Decimal("10000000000"):
        raise ValueError(f"{field_name} must fit a price with at most two decimal places.")
    return price


@transaction.atomic
def _add_product(
    *,
    organization_id: int,
    branch_id: str | int | None,
    name: str,
    quantity: int,
    selling_price: Any,
    sku: str = "",
    category_name: str = "",
    cost_price: Any = 0,
    unit: str = "pcs",
    reorder_level: int = 0,
) -> str:
    product_name = name.strip() if isinstance(name, str) else ""
    if not product_name:
        raise ValueError("A product name is required.")
    if len(product_name) > 255:
        raise ValueError("Product name must be 255 characters or fewer.")
    if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity <= 0:
        raise ValueError("Quantity must be a positive whole number.")
    if quantity > 2_147_483_647:
        raise ValueError("Quantity is too large.")
    if isinstance(reorder_level, bool) or not isinstance(reorder_level, int) or reorder_level < 0:
        raise ValueError("Reorder level must be a non-negative whole number.")

    sale_amount = _price_value(selling_price, "Selling price")
    cost_amount = _price_value(cost_price, "Cost price")
    branch = _resolve_active_branch(organization_id, branch_id)

    product_sku = sku.strip().upper() if isinstance(sku, str) else ""
    if not product_sku:
        product_sku = f"AI-{uuid.uuid4().hex[:12].upper()}"
    if len(product_sku) > 100:
        raise ValueError("SKU must be 100 characters or fewer.")
    if Product.objects.filter(organization_id=organization_id, sku=product_sku).exists():
        raise ValueError(f"SKU {product_sku} already exists in your workspace.")
    product_unit = unit.strip() if isinstance(unit, str) and unit.strip() else "pcs"
    if len(product_unit) > 50:
        raise ValueError("Unit must be 50 characters or fewer.")

    category_label = category_name.strip() if isinstance(category_name, str) else ""
    category_label = category_label or "Uncategorized"
    if len(category_label) > 150:
        raise ValueError("Category name must be 150 characters or fewer.")
    category = Category.objects.filter(
        organization_id=organization_id, name__iexact=category_label
    ).first()
    if category is None:
        base_slug = slugify(category_label)[:150] or "uncategorized"
        category_slug = base_slug
        suffix = 2
        while Category.objects.filter(
            organization_id=organization_id, slug=category_slug
        ).exists():
            suffix_text = f"-{suffix}"
            category_slug = f"{base_slug[:150 - len(suffix_text)]}{suffix_text}"
            suffix += 1
        category = Category.objects.create(
            organization_id=organization_id,
            name=category_label[:150],
            slug=category_slug,
        )

    product = Product.objects.create(
        organization_id=organization_id,
        category=category,
        sku=product_sku,
        name=product_name,
        unit=product_unit,
        cost_price=cost_amount,
        selling_price=sale_amount,
        reorder_level=reorder_level,
    )
    record = create_inventory_record(
        organization=branch.organization,
        branch=branch,
        product=product,
        quantity=quantity,
        reorder_level=reorder_level,
    )
    return (
        f"Added {product.name} (SKU {product.sku}) with {record.quantity} units at "
        f"{branch.name}; selling price ${sale_amount:.2f}."
    )


def _confirmed_removal_name(user_prompt: str) -> str | None:
    match = re.fullmatch(
        r"\s*(?:yes[, ]+)?confirm\s+removal\s+of\s+(.+?)\s*[.!]?\s*",
        user_prompt,
        flags=re.IGNORECASE,
    )
    return match.group(1).strip() if match else None


@transaction.atomic
def _remove_product(
    *, organization_id: int, name: str, sku: str = "", confirmed_name: str | None = None
) -> str:
    product_name = name.strip() if isinstance(name, str) else ""
    if not product_name:
        raise ValueError("A product name is required.")
    if sku is not None and not isinstance(sku, str):
        raise ValueError("SKU must be text.")
    if not confirmed_name or confirmed_name.casefold() != product_name.casefold():
        return (
            f"Nothing changed. To deactivate {product_name}, say "
            f'"confirm removal of {product_name}".'
        )

    products = Product.objects.select_for_update().filter(
        organization_id=organization_id, is_active=True, name__iexact=product_name
    )
    if sku:
        products = products.filter(sku__iexact=sku.strip())
    matches = list(products[:2])
    if not matches:
        return f"No active product named {product_name} was found in your workspace."
    if len(matches) > 1:
        skus = ", ".join(product.sku for product in matches)
        return f"More than one product is named {product_name}. Specify its SKU: {skus}."

    product = matches[0]
    product.is_active = False
    product.save(update_fields=["is_active", "updated_at"])
    return f"Deactivated {product.name} (SKU {product.sku}). Inventory history was preserved."


def query_database_assistant(
    user_prompt: str, organization_id: int, branch_id: str | int | None = None
) -> str:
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

    def add_product_tool(
        name: str,
        quantity: int,
        selling_price: Any,
        sku: str = "",
        category_name: str = "",
        cost_price: Any = 0,
        unit: str = "pcs",
        reorder_level: int = 0,
    ) -> str:
        """Create a product and opening stock through tenant-scoped Django models and inventory services."""
        return _add_product(
            organization_id=organization_id,
            branch_id=branch_id,
            name=name,
            quantity=quantity,
            selling_price=selling_price,
            sku=sku,
            category_name=category_name,
            cost_price=cost_price,
            unit=unit,
            reorder_level=reorder_level,
        )

    add_product_tool.__name__ = "add_product"

    confirmed_name = _confirmed_removal_name(user_prompt)

    def remove_product_tool(name: str, sku: str = "") -> str:
        """Soft-deactivate a tenant product only after an exact confirmation message."""
        return _remove_product(
            organization_id=organization_id,
            name=name,
            sku=sku,
            confirmed_name=confirmed_name,
        )

    remove_product_tool.__name__ = "remove_product"

    messages: list[dict[str, Any]] = [
        {"role": "system", "content": _system_instruction(get_app_schema())},
        {"role": "user", "content": user_prompt},
    ]

    try:
        response = ollama.chat(
            model=MODEL_NAME,
            messages=messages,
            tools=[execute_sqlite_query_tool, add_product_tool, remove_product_tool],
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
        tool_name = function["name"]
        if tool_name not in {"execute_sqlite_query", "add_product", "remove_product"}:
            raise RuntimeError(f"Unsupported Ollama tool: {function['name']}")

        args = _tool_arguments(function["arguments"])
        if tool_name == "execute_sqlite_query":
            _validate_tool_fields(
                tool_name, args, required={"query"}, allowed={"query"}
            )
            query = args.get("query")
            if not isinstance(query, str):
                raise ValueError("Ollama returned invalid execute_sqlite_query arguments.")
            result = execute_sqlite_query(query, organization_id=organization_id)
        elif tool_name == "add_product":
            _validate_tool_fields(
                tool_name,
                args,
                required={"name", "quantity", "selling_price"},
                allowed={
                    "name",
                    "quantity",
                    "selling_price",
                    "sku",
                    "category_name",
                    "cost_price",
                    "unit",
                    "reorder_level",
                },
            )
            result = add_product_tool(**args)
        else:
            _validate_tool_fields(
                tool_name, args, required={"name"}, allowed={"name", "sku"}
            )
            result = remove_product_tool(**args)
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
