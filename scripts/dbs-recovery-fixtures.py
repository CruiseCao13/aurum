"""Fictitious deposit statements for the mobile layout recovery path."""
from pathlib import Path
from reportlab.pdfgen.canvas import Canvas

root = Path('tests/fixtures/dbs-recovery')
root.mkdir(exist_ok=True)


def statement(name, brand=True, flattened=False):
    pdf = Canvas(str(root / (name + '.pdf')), pagesize=(610, 780), invariant=True)
    pdf.setTitle('Synthetic layout check')
    pdf.setFont('Helvetica', 10)
    pdf.drawString(38, 730, 'Consolidated Statement')
    pdf.drawString(38, 710, 'Account Summary as at 30 November 2026')
    pdf.drawString(38, 630, 'SYNTHETIC TEST ONLY')
    pdf.showPage()
    pdf.setFont('Helvetica', 10)
    pdf.drawString(35, 744, 'Transaction Details')
    pdf.drawString(35, 717, 'POSB Savings Account' if brand else 'Savings Account')
    pdf.drawString(365, 717, 'Account No. TEST-521-99')
    columns = (35, 119, 302, 399, 488)

    def line(y, *cells):
        if flattened:
            pdf.drawString(35, y, ' '.join(cell for cell in cells if cell))
        else:
            for x, value in zip(columns, cells):
                if value:
                    pdf.drawString(x, y, value)

    line(690, 'Date', 'Description', 'Withdrawal (-)', 'Deposit (+)', 'Balance (SGD)')
    line(655, '', 'Balance Brought Forward', '', '', '100.00')
    line(633, '02/11/2026', 'NETS PURCHASE TEST', '12.00', '', '88.00')
    line(610, '02/11/2026', 'NETS PURCHASE TEST', '12.00', '', '76.00')
    line(581, '19/11/2026', 'GIRO SALARY', '', '147.00', '223.00')
    line(541, '', 'Total Balance Carried Forward', '24.00', '147.00', '223.00')
    pdf.save()


statement('late-issuer')
statement('joined-columns', flattened=True)
statement('logo-only', brand=False)
