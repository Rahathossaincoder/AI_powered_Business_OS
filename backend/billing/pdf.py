"""Server-side PDF for invoices and receipts.

A normal Django HTML template (billing/document.html) is rendered with the data
from the database, then converted to a PDF file with xhtml2pdf.
"""
from io import BytesIO

from django.http import HttpResponse
from django.template.loader import render_to_string
from xhtml2pdf import pisa

METHOD_LABELS = {
    "CASH": "Cash",
    "CARD": "Card",
    "MOBILE_PAYMENT": "Mobile payment",
    "BANK_TRANSFER": "Bank transfer",
    "OTHER": "Other",
}


def build_context(invoice, kind="invoice"):
    """Collect everything the HTML template needs from an Invoice."""
    order = invoice.order
    payment = order.payments.first()
    receipt = getattr(invoice, "receipt", None)
    customer = order.customer
    is_receipt = kind == "receipt"
    return {
        "kind": kind,
        "title": "Receipt" if is_receipt else "Invoice",
        "number": receipt.receipt_number if (is_receipt and receipt) else invoice.invoice_number,
        "organization": invoice.organization.name,
        "invoice": invoice,
        "order": order,
        "customer_name": customer.name if customer else "Walk-in customer",
        "customer_code": customer.customer_code if customer else "",
        "payment_method": METHOD_LABELS.get(payment.payment_method, payment.payment_method) if payment else "",
        "items": list(order.items.all()),
        "date": (receipt.generated_at if (is_receipt and receipt) else invoice.issued_at),
    }


def render_pdf(context):
    """Render the template to HTML, then HTML to PDF bytes."""
    html = render_to_string("billing/document.html", context)
    buffer = BytesIO()
    result = pisa.CreatePDF(html, dest=buffer, encoding="utf-8")
    if result.err:
        raise RuntimeError("PDF could not be created")
    return buffer.getvalue()


def pdf_response(invoice, kind="invoice"):
    context = build_context(invoice, kind)
    response = HttpResponse(render_pdf(context), content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="{context["number"]}.pdf"'
    return response
