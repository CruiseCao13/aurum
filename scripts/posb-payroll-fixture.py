"""Generate a fictitious, copy-restricted text PDF without reading any input file."""
from pathlib import Path
from reportlab.lib.pdfencrypt import StandardEncryption
from reportlab.pdfgen.canvas import Canvas

folder = Path('tests/fixtures/dbs-recovery')
folder.mkdir(exist_ok=True)
key = StandardEncryption('', ownerPassword='synthetic-restriction', strength=128, canCopy=0)
doc = Canvas(str(folder / 'payroll-deposits.pdf'), pagesize=(590, 745), pdfVersion=(1, 4),
             encrypt=key, invariant=True)
doc.setTitle('Synthetic deposit ledger | Test use only')


def money(cents):
    return f'{cents // 100:,}.{cents % 100:02d}'


def line(y, *fields):
    for x, text in fields:
        doc.drawString(x, y, text)


def balance(y, title):
    line(y, (97, title))
    doc.drawRightString(529, y, money(running))


running, withdrawn, deposited, count = 80000, 0, 0, 0
for page, size in enumerate([12, 13, 13, 13, 13, 12], 1):
    doc.setFont('Helvetica', 8)
    line(702, (423, f'Page {page} of 7'))
    y = 524 if page == 1 else 660
    if page == 1:
        line(640, (72, 'FICTITIOUS TEST ACCOUNT ONLY'))
        line(566, (443, 'As at 31 Jul 2025'))
    line(y + 20, (37, 'Details of your POSB Payroll Account'), (409, 'Account No.: TEST-000-07'))
    line(y, (37, 'DATE'), (97, 'DETAILS OF TRANSACTIONS'), (313, 'WITHDRAWAL($)'),
         (408, 'DEPOSIT($)'), (485, 'BALANCE($)'))
    y -= 31
    balance(y, 'Balance Brought Forward')
    for position in range(size):
        y -= 15
        count += 1
        day = 1 + (page - 1) * 5 + position // 3
        amount = -(75 + (count * 41) % 700)
        label, details = 'Debit Card Transaction', ['TEST STORE', '0000-0000-0000-0000', f'{count:015d}']
        if page == 2 and position in [0, 1]:
            amount = -100
        elif count == 70:
            label, amount, details = 'Salary', 230000, ['EXAMPLE EMPLOYER']
        elif count == 76:
            label, amount, details = 'Interest Earned', 123, []
        elif count % 11 == 0:
            label, details = 'FAST Payment / Receipt', ['TEST TRANSFER', 'NO COUNTERPART']
        elif count % 17 == 0:
            label, details = 'Outward Telegraphic Transfer', ['TEST REMITTANCE']
        elif count % 5 == 0:
            label, details = 'Point-of-Sale Transaction', ['FAIRPRICE EXAMPLE']
        running += amount
        withdrawn += max(-amount, 0)
        deposited += max(amount, 0)
        line(y, (37, f'{day:02} Jul'), (97, label))
        doc.drawRightString(447 if amount > 0 else 360, y, money(abs(amount)))
        if position in ([2, 5, 8, 11] if page < 6 else [2, 6, 11]):
            doc.drawRightString(529, y, money(running))
        for text in details:
            y -= 8
            line(y, (102, text))
    if page == 6:
        y -= 19
        line(y, (97, 'Total'))
        doc.drawRightString(360, y, money(withdrawn))
        doc.drawRightString(447, y, money(deposited))
    assert y > 30
    balance(y - 16, 'Balance Carried Forward')
    doc.showPage()

doc.setFont('Helvetica', 9)
line(702, (423, 'Page 7 of 7'))
line(661, (37, 'Synthetic notice only'))
line(633, (37, 'This is an announcement, not a transaction.'))
line(608, (37, '31 Jul'), (97, 'Example charge'), (340, '42.10'))
doc.save()
print(count, withdrawn, deposited, running)
