from decimal import ROUND_HALF_UP, Decimal

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from core.numbering import next_number
from billing.models import Invoice, Payment, Receipt
from inventory.models import Inventory, TransactionType
from inventory.services import StockError, apply_stock_change
from users.models import Employee

from .models import Order, OrderItem

CENT = Decimal("0.01")


def money(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _employee_for(user, organization):
    return Employee.objects.filter(user=user, organization=organization).first()


def _pick_branch(organization, employee, requested):
    if requested is not None:
        return requested
    if employee is not None and getattr(employee, "branch_id", None):
        return employee.branch
    branch = (
        organization.branches.filter(is_active=True)
        .order_by("-is_main_branch", "code")
        .first()
    )
    if branch is None:
        raise ValidationError({"branch": "This organization has no active branch."})
    return branch


def _create_invoice(order):
    return Invoice.objects.create(
        organization=order.organization,
        order=order,
        invoice_number=next_number(Invoice, "invoice_number", order.organization, "INV-"),
        status=Invoice.INVOICE_PENDING,
        subtotal=order.subtotal,
        discount=order.discount,
        tax=order.tax,
        total_amount=order.total_amount,
    )


def _take_stock(order, user):
    """Remove the sold quantities from the branch stock (writes the inventory ledger)."""
    for item in order.items.select_related("product"):
        record = Inventory.objects.filter(branch=order.branch, product=item.product).first()
        if record is None:
            raise ValidationError(
                {"items": f"{item.product.name} has no stock record in {order.branch.name}."}
            )
        try:
            apply_stock_change(
                inventory=record,
                quantity_change=-item.quantity,
                transaction_type=TransactionType.SALE,
                reason="Order sale",
                reference_type="order",
                reference_id=order.order_number,
                user=user,
            )
        except StockError as error:
            raise ValidationError({"items": f"{item.product.name}: {error}"})


def _restore_stock(order, user):
    for item in order.items.select_related("product"):
        record = Inventory.objects.filter(branch=order.branch, product=item.product).first()
        if record is None:
            continue
        apply_stock_change(
            inventory=record,
            quantity_change=item.quantity,
            transaction_type=TransactionType.RETURN,
            reason="Order cancelled",
            reference_type="order",
            reference_id=order.order_number,
            user=user,
        )


@transaction.atomic
def create_order(*, organization, user, data):
    """Create an order with its items. Everything is saved together or not at all.

    DRAFT     -> only the order and its items
    PENDING   -> plus an unpaid invoice
    COMPLETED -> plus stock removal, a PAID invoice, a payment and a receipt
    """
    status = data.get("status", Order.STATUS_PENDING)
    employee = _employee_for(user, organization)
    branch = _pick_branch(organization, employee, data.get("branch"))

    lines, subtotal = [], Decimal("0")
    for line in data["items"]:
        product = line["product"]
        quantity = line["quantity"]
        unit_price = money(line["unit_price"]) if line.get("unit_price") is not None else product.selling_price
        line_discount = money(line.get("discount", 0))
        line_total = money(unit_price * quantity - line_discount)
        if line_total < 0:
            raise ValidationError({"items": f"Discount is bigger than the price of {product.name}."})
        lines.append((product, quantity, unit_price, line_discount, line_total))
        subtotal += line_total

    discount = money(data.get("discount", 0))
    if discount > subtotal:
        raise ValidationError({"discount": "Discount cannot be bigger than the subtotal."})
    tax = money((subtotal - discount) * Decimal(data.get("tax_rate", 0)) / Decimal(100))
    total = money(subtotal - discount + tax)

    order = Order.objects.create(
        organization=organization,
        branch=branch,
        order_number=next_number(Order, "order_number", organization, "ORD-"),
        customer=data.get("customer"),
        created_by=user,
        created_by_employee=employee,
        status=status,
        subtotal=money(subtotal),
        discount=discount,
        tax=tax,
        total_amount=total,
        notes=data.get("notes", ""),
    )
    OrderItem.objects.bulk_create(
        [
            OrderItem(
                order=order, product=p, quantity=q, unit_price=up, discount=d, line_total=lt
            )
            for p, q, up, d, lt in lines
        ]
    )

    if status in (Order.STATUS_PENDING, Order.STATUS_COMPLETED):
        _create_invoice(order)
    if status == Order.STATUS_COMPLETED:
        _finish_payment(order, user, employee, data.get("payment_method", Payment.PAYMENT_METHOD_CASH))
    return order


def _finish_payment(order, user, employee, payment_method):
    _take_stock(order, user)
    now = timezone.now()
    order.status = Order.STATUS_COMPLETED
    order.completed_at = now
    order.save(update_fields=["status", "completed_at", "updated_at"])

    invoice = order.invoice
    invoice.status = Invoice.INVOICE_PAID
    invoice.save(update_fields=["status", "updated_at"])

    Payment.objects.create(
        organization=order.organization,
        order=order,
        amount=order.total_amount,
        payment_method=payment_method,
        status="paid",
        created_by=employee,
    )
    Receipt.objects.create(
        organization=order.organization,
        invoice=invoice,
        receipt_number=next_number(Receipt, "receipt_number", order.organization, "RCT-"),
    )


@transaction.atomic
def complete_order(*, order, user, payment_method):
    """Take payment for a DRAFT/PENDING order: stock goes down, invoice becomes PAID."""
    if order.status in (Order.STATUS_COMPLETED, Order.STATUS_CANCELLED):
        raise ValidationError({"detail": f"A {order.status.lower()} order cannot be completed."})
    if not hasattr(order, "invoice"):
        _create_invoice(order)
        order.refresh_from_db()
    employee = _employee_for(user, order.organization)
    _finish_payment(order, user, employee, payment_method)
    return order


@transaction.atomic
def cancel_order(*, order, user):
    if order.status == Order.STATUS_CANCELLED:
        raise ValidationError({"detail": "This order is already cancelled."})
    if order.status == Order.STATUS_COMPLETED:
        _restore_stock(order, user)
    order.status = Order.STATUS_CANCELLED
    order.cancelled_at = timezone.now()
    order.save(update_fields=["status", "cancelled_at", "updated_at"])
    invoice = Invoice.objects.filter(order=order).first()
    if invoice:
        invoice.status = Invoice.INVOICE_CANCELLED
        invoice.save(update_fields=["status", "updated_at"])
    return order
