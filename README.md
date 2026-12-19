<h1 align="center">Aurum</h1>
<p align="center"><strong>Personal finance across accounts, currencies and portfolios</strong><br>
<sub>Local-first web app &nbsp; · &nbsp; Desktop and iPhone &nbsp; · &nbsp; In development</sub></p>

<p align="center">
  <a href="https://github.com/CruiseCao13/-aurum-public"><strong>Explore the source</strong></a> &nbsp; / &nbsp;
  <a href="https://github.com/CruiseCao13/-aurum-public#try-it-locally">Run the demo</a> &nbsp; / &nbsp;
  <a href="https://github.com/CruiseCao13/-aurum-public/issues/1">Known issues</a>
</p>

## Where did the money go?

I started Aurum to spend less time copying transactions into spreadsheets. The harder problem was figuring out when two entries described the same event.

> **A transfer, seen twice**  
> Imagine moving S$500 from a bank account to a brokerage account. One statement shows −S$500 and the other shows +S$500. With no fees or price changes, net worth stays the same. A spending report should show **S$0 spent**.

That example guides the design of Aurum’s ledger. Each amount needs enough context to explain what changed and why.

## Design decisions

| Question | Approach |
| :--- | :--- |
| Did I import this twice? | Compare overlapping statements and flag uncertain matches for review. |
| Did my portfolio grow, or did I add money? | Separate contributions and withdrawals from investment gains. |
| What changed when I switched currencies? | Keep the original amount and currency. Convert values for display. |

## Explore the project

This repository holds the [product requirements](PRD.md) and [design system](DESIGN_SYSTEM.md). The [public source snapshot](https://github.com/CruiseCao13/-aurum-public) contains the application, tests and local setup instructions.

- **Try the workflow** · Follow the [local setup guide](https://github.com/CruiseCao13/-aurum-public#try-it-locally), choose **Enter demo** and use the [sample files](https://github.com/CruiseCao13/-aurum-public/tree/main/public/samples).
- **Inspect the import logic** · Compare the [document parsers](https://github.com/CruiseCao13/-aurum-public/tree/main/src/finance/documents) with the [synthetic test fixtures](https://github.com/CruiseCao13/-aurum-public/tree/main/tests/fixtures).

**Development status** · Bank and broker imports, live quotes, search and saved favourites are still being refined. Use synthetic data only in the public preview.
