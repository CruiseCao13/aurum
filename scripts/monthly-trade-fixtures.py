"""Small fictional statements to exercise cash, fills, partial sale and positions together."""
from pathlib import Path
from reportlab.pdfgen.canvas import Canvas

output = Path("tests/fixtures/monthly")
output.mkdir(exist_ok=True)
for code, issuer in [("tiger", "Tiger Brokers"), ("moomoo", "Moomoo")]:
    pdf = Canvas(str(output / (code + "-trades.pdf")), pagesize=(700, 485), invariant=True)
    pdf.setTitle("Synthetic portfolio activity")
    pdf.setFont("Helvetica", 10)

    def row(y, xs, values):
        for x, value in zip(xs, values):
            pdf.drawString(x, y, value)

    pdf.drawString(25, 452, issuer + " - Synthetic monthly statement")
    pdf.drawString(25, 432, "Reporting Period: 2026-10-01 - 2026-10-31")
    pdf.drawString(25, 410, "Account ID: TEST-" + code)
    pdf.drawString(25, 380, "Cash Activity (USD)")
    pdf.drawString(25, 355, "Opening Balance: 0.00")
    for i, values in enumerate([
        ["Date", "Description", "Amount", "Balance", "Reference", "Related Reference"],
        ["2026-10-05", "Bank Deposit", "400.00", "400.00", "D1", ""],
        ["2026-10-07", "Buy Settlement", "-201.00", "199.00", "D2", "TRADE1"],
        ["2026-10-16", "Sell Settlement", "109.50", "308.50", "D3", "TRADE2"],
        ["2026-10-19", "Cash Withdrawal", "-40.00", "268.50", "D4", ""],
    ]):
        row(331 - i*20, [25, 132, 255, 335, 428, 525], values)
    pdf.drawString(25, 220, "Closing Balance: 268.50")
    for i, values in enumerate([
        ["Trade Date", "Symbol", "Side", "Quantity", "Price", "Fees", "Currency", "Trade ID"],
        ["2026-10-06", "DEMO.ETF", "BUY", "2", "100.00", "1.00", "USD", "TRADE1"],
        ["2026-10-15", "DEMO.ETF", "SELL", "1", "110.00", "0.50", "USD", "TRADE2"],
    ]):
        row(185-i*20, [25, 130, 230, 295, 375, 452, 525, 620], values)
    row(104, [25, 130, 248, 395, 555], ["Symbol", "Currency", "Opening Quantity", "Closing Quantity", "Market Value"])
    row(78, [25, 130, 248, 395, 555], ["DEMO.ETF", "USD", "0", "1", "112.00"])
    pdf.drawString(25, 41, "End of statement")
    pdf.save()
