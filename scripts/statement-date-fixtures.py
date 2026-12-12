"""Generate fictitious input for the date review flow. No input files."""
from pathlib import Path
from reportlab.pdfgen.canvas import Canvas

for mode, first in [('cutoff', '31 Dec'), ('bad-date', '32 Jan')]:
    pdf = Canvas(str(Path('tests/fixtures/dbs-recovery') / f'{mode}.pdf'), invariant=True)
    pdf.setFont('Helvetica', 8)
    for i, cells in enumerate([
        ('As at 31 Jan 2024',),
        ('POSB Payroll Account', '', 'Account No.: TEST-403'),
        ('DATE', 'DETAILS OF TRANSACTIONS', 'WITHDRAWAL($)', 'DEPOSIT($)', 'BALANCE($)'),
        ('', 'Balance Brought Forward', '', '', '100.00'),
        (first, 'Point-of-Sale Transaction', '12.30'),
        ('', 'EXAMPLE STORE'),
        ('05 Jan', 'Salary', '', '80.00', '167.70'),
        ('12 Jan', 'Interest Earned', '', '0.10'),
        ('', 'Total', '12.30', '80.10'),
        ('', 'Balance Carried Forward', '', '', '167.80'),
    ]):
        for x, cell in zip([40, 155, 325, 410, 500], cells):
            if cell:
                pdf.drawString(x, 720 - 16 * i, cell)
    pdf.save()
