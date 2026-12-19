<div align="center">

# Aurum

**A personal finance workspace for desktop and mobile**

[Explore the source](https://github.com/CruiseCao13/aurum/tree/2db6689470b8029473a0b4692324ce7447e483e3) · [Mobile tour](#on-your-phone) · [How matching works](#one-payday-two-records) · [Run the demo](#run-the-demo)

</div>

![Aurum Gold overview with net worth, trend and monthly cash flow](docs/gallery/gold.png)

Aurum brings cash, investments and liabilities into one view. Start with what you own and owe, then follow a change in your balance back to the account or transaction that explains it.

**Demo · v0.8.0-alpha.1** — All 13 screenshots use synthetic records. The sample portfolio holds SGD 134,724 in assets and SGD 2,264 in liabilities, leaving **SGD 132,460 in net worth**. Available cash is shown separately so you can see how much is on hand.

## On your phone

| Overview | Assets | Capture |
|:---:|:---:|:---:|
| ![Net worth over time](docs/gallery/mobile-overview.png) | ![Accounts grouped by type](docs/gallery/mobile-assets.png) | ![Import and manual entry](docs/gallery/mobile-capture.png) |
| Choose a time range. | Find an account. | Review an import. |

### From a balance to a transaction

Open **Assets** to see which accounts make up a balance. In **Capture**, enter a single purchase or load a sample statement. Review the proposed entries before committing them to the ledger.

| Account balances | Document review |
|:---:|:---:|
| ![Desktop asset groups and search](docs/gallery/desktop-assets.png) | ![Desktop import queue and transaction form](docs/gallery/desktop-capture.png) |

## One payday, two records

A payslip describes what an employer paid. A bank statement records the deposit. Adding both amounts to monthly income would count the same payment twice.

Aurum can link both records to a single income entry and keep the two sources attached. If a match is ambiguous, it stays open for review. An unrelated, verified interest payment can still be recorded.

| Example | Expected result |
|---|---|
| A payslip and its matching deposit arrive in separate imports | One salary payment with two sources |
| Money moves between two accounts you own | A transfer with no extra income |
| Two statements cover some of the same dates | Flag uncertain overlaps for review |

[Read the matching logic](https://github.com/CruiseCao13/aurum/blob/2db6689470b8029473a0b4692324ce7447e483e3/src/finance/reconciliation.ts) · [Inspect the test cases](https://github.com/CruiseCao13/aurum/blob/2db6689470b8029473a0b4692324ce7447e483e3/tests/reconciliation.test.ts)

## Investments and preferences

The **Markets** screen groups positions across brokers and shows the connection status above the portfolio. The demo uses sample holdings. It does not place orders or connect to your brokerage account.

| Markets | Settings |
|:---:|:---:|
| ![Holdings and broker accounts](docs/gallery/mobile-markets.png) | ![Language, currency and privacy preferences](docs/gallery/mobile-settings.png) |

<details>
<summary><strong>Desktop views · portfolio and settings</strong></summary>

![Portfolio totals, individual brokers and combined holdings](docs/gallery/desktop-markets.png)

![Desktop preferences for display, privacy and backups](docs/gallery/desktop-settings.png)

</details>

## Light, dark and Aurum Gold

The chart keeps the same time range as the colour palette changes. Choose a theme, follow the device setting, or switch between English and Simplified Chinese. The display currency can be SGD, USD or CNY.

| Light | Dark |
|:---:|:---:|
| ![Overview in light mode](docs/gallery/desktop-overview.png) | ![Overview in dark mode](docs/gallery/dark.png) |

## Run the demo

The default branch contains the project guide, [product requirements](PRD.md) and [design system](DESIGN_SYSTEM.md). The commands below select the application revision used for this tour. Use Node.js 24 and npm.

~~~sh
git clone https://github.com/CruiseCao13/aurum.git
cd aurum
git checkout --detach 2db6689470b8029473a0b4692324ce7447e483e3
npm ci
npm run build
npm run preview -- --host 127.0.0.1 --port 3000
~~~

Open [the local preview](http://127.0.0.1:3000) and choose **Enter demo**. Try changing the time range in Overview, then open Capture and choose a sample. The demo entry screen needs no credentials. Use only synthetic records.

<details>
<summary><strong>Preview the welcome screen</strong></summary>

![Aurum welcome page with the Enter demo button](docs/gallery/welcome.png)

</details>

### Verification

Run `npm test` for the full unit test suite or `node --test tests/reconciliation.test.ts` for the three matching scenarios. The illustrated build passed 142 tests. Screenshots were captured in Chromium at 1360 × 880 and 390 × 844 CSS pixels. The narrow layout is a browser viewport preview.
