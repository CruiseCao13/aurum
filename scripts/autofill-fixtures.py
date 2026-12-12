"""Regenerate the invented PDF layouts used by the local import tests."""
from pathlib import Path

from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.pdfencrypt import StandardEncryption

output = Path("tests/fixtures/autofill")
output.mkdir(exist_ok=True)


def document(name, locked=False):
    key = StandardEncryption("test-only-123", strength=128) if locked else None
    pdf = Canvas(str(output / name), pagesize=(600, 470), invariant=True, encrypt=key)
    pdf.setTitle("Synthetic import test")
    pdf.setFont("Helvetica", 10)
    return pdf


def row(pdf, y, *cells):
    for x, text in cells:
        pdf.drawString(x, y, text)


for name, locked in [("locked-bank.pdf", True), ("bank.pdf", False)]:
    bank = document(name, locked)
    row(bank, 432, (30, "POSB - Synthetic test statement"))
    row(bank, 405, (30, "Account No. SYN-001"), (380, "Currency: SGD"))
    row(bank, 382, (30, "Statement Period: 01 Oct 2026 - 31 Oct 2026"))
    row(bank, 340, (30, "Posting Date"), (125, "Description"), (358, "Amount (SGD)"), (485, "Balance (SGD)"))
    row(bank, 314, (125, "Balance B/F"), (485, "100.00 CR"))
    row(bank, 288, (30, "03 Oct"), (125, "DEBIT CARD PURCHASE"), (358, "12.43 DR"), (485, "87.57"))
    row(bank, 272, (125, "Example Shop"))
    row(bank, 245, (30, "03 Oct"), (125, "NETS Purchase"), (358, "(12.43)"), (485, "75.14"))
    row(bank, 218, (30, "22 Oct"), (125, "GIRO - SALARY SMRT"), (358, "374.21 CR"), (485, "449.35"))
    row(bank, 191, (30, "31 Oct"), (125, "Interest earned"), (358, "2.19"), (485, "451.54"))
    row(bank, 150, (125, "Closing Balance"), (485, "451.54"))
    bank.save()

pay = document("payroll.pdf")
row(pay, 433, (30, "SMRT Trains Ltd - synthetic payslip"))
row(pay, 398, (30, "Pay Period: October 2026"), (366, "Currency: SGD"))
row(pay, 373, (30, "Credit Date: 22/10/2026"))
row(pay, 325, (30, "Wage Type"), (220, "Earned Period"), (350, "Dys/Hrs"), (480, "Amount"))
row(pay, 299, (30, "Basic Salary"), (220, "Oct 2026"), (480, "300.00"))
row(pay, 273, (30, "OT 1.5"), (220, "Sep 2026"), (350, "3.25"), (480, "48.75"))
row(pay, 247, (30, "Split Shift Allowance"), (220, "Oct 2026"), (480, "43.46"))
row(pay, 221, (30, "Union Dues"), (220, "Oct 2026"), (480, "18.00-"))
row(pay, 163, (30, "Total Earnings"), (480, "392.21"))
row(pay, 140, (30, "Total Deductions"), (480, "18.00"))
row(pay, 117, (30, "Net Pay"), (480, "374.21"))
pay.save()

for name, issuer in [("tiger", "Tiger Brokers"), ("moomoo", "Moomoo")]:
    cash = document(name + ".pdf")
    row(cash, 432, (30, issuer + " - synthetic monthly statement"))
    row(cash, 404, (30, "Reporting Period: 2026-10-01 - 2026-10-31"))
    row(cash, 378, (30, "Account Number: EXAMPLE-" + name))
    row(cash, 342, (30, "Cash Activity (USD)"))
    row(cash, 313, (30, "Beginning Balance"), (420, "0.00"))
    columns = [30, 132, 255, 321, 406, 485]
    for i, values in enumerate([
        ["Date", "Description", "Debit", "Credit", "Balance", "Reference"],
        ["2026-10-10", "Cash Dividend", "", "10.00", "10.00", "DIV-1"],
        ["2026-10-10", "Withholding Tax", "3.00", "", "7.00", "TAX-1"],
        ["2026-10-18", "Fee", "0.15", "", "6.85", "FEE-1"],
    ]):
        if name == "moomoo":
            values[2], values[3] = values[3], values[2]
        row(cash, 275 - i*23, *zip(columns, values))
    row(cash, 150, (30, "Ending Balance"), (420, "6.85"))
    cash.save()
