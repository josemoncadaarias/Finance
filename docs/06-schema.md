# The schema, drawn

The 44 tables and how they relate. The authority is always
`src/app/core/database/migrations/001_initial_schema.sql`; this page is here to
be looked at. `tools/db/schema-diagram.test.mjs` checks it against the real
schema on every run, so it cannot quietly fall out of date.

GitHub renders the diagram below directly.

```mermaid
erDiagram
    currencies {
        TEXT code PK
        TEXT name
        TEXT symbol
        INTEGER minor_units
    }
    custom_icons {
        INTEGER id PK
        TEXT name
        TEXT mime_type
        BLOB data
    }
    account_groups {
        INTEGER id PK
        TEXT name UK
        TEXT builtin_icon
        INTEGER custom_icon_id FK
    }
    accounts {
        INTEGER id PK
        TEXT name UK
        TEXT type
        TEXT currency_code FK
        INTEGER group_id FK
        INTEGER custom_icon_id FK
        INTEGER credit_limit_minor
        INTEGER include_in_net_worth
        INTEGER opening_balance_minor
        INTEGER opening_balance_base_minor
        TEXT opened_on
        INTEGER statement_day
        INTEGER due_day
        INTEGER archived
    }
    categories {
        INTEGER id PK
        TEXT name UK
        TEXT kind UK
        INTEGER parent_id FK
        INTEGER custom_icon_id FK
        INTEGER archived
    }
    transfers {
        INTEGER id PK
        TEXT occurred_on
        TEXT description
        TEXT from_scope
        TEXT to_scope
        INTEGER covers_transaction_id
    }
    transactions {
        INTEGER id PK
        INTEGER account_id FK
        INTEGER category_id FK
        INTEGER product_id FK
        TEXT occurred_on
        INTEGER amount_minor
        INTEGER rate_scaled
        INTEGER amount_base_minor
        TEXT rate_source
        TEXT confidence
        INTEGER transfer_id FK
        TEXT transfer_leg
        TEXT import_fingerprint UK
        INTEGER import_seq UK
        INTEGER import_batch_id FK
        INTEGER locked
    }
    exchange_rates {
        TEXT on_date PK
        TEXT base_code PK, FK
        TEXT quote_code PK, FK
        INTEGER rate_scaled
        TEXT source
    }
    inflation_months {
        TEXT month PK
        INTEGER index_scaled
        TEXT source
        TEXT fetched_at
    }
    yield_accounts {
        INTEGER account_id PK, FK
        INTEGER opening_cushion_minor
        TEXT opening_on
        INTEGER withholding
        INTEGER enabled
    }
    yield_rates {
        INTEGER id PK
        INTEGER account_id FK
        INTEGER product_id FK
        TEXT valid_from
        INTEGER annual_rate_scaled
        INTEGER min_balance_minor
        INTEGER max_balance_minor
        INTEGER requires_monthly_spend_minor
        INTEGER fallback_annual_rate_scaled
        TEXT component UK
        TEXT payout
    }
    account_aliases {
        TEXT source_name PK
        INTEGER account_id FK
        TEXT note
    }
    products {
        INTEGER id PK
        INTEGER account_id FK
        TEXT name UK
        TEXT source
        TEXT kind
        TEXT payout
        INTEGER payout_months
        TEXT opened_on
        INTEGER term_months
        INTEGER matures_into_product_id FK
        INTEGER income_category_id FK
        INTEGER withholding
        INTEGER include_in_net_worth
        INTEGER sort_order
    }
    product_balances {
        INTEGER id PK
        INTEGER product_id FK
        TEXT valid_from
        INTEGER amount_minor
    }
    yield_days {
        INTEGER product_id PK, FK
        INTEGER account_id FK
        TEXT component PK
        TEXT payout
        TEXT on_date PK
        INTEGER balance_minor
        INTEGER annual_rate_scaled
        INTEGER gross_minor
        INTEGER withholding_minor
        INTEGER net_minor
        INTEGER actual_net_minor
        INTEGER withholding_unknown
        INTEGER locked
    }
    cashback_rules {
        INTEGER id PK
        INTEGER account_id FK
        TEXT name
        TEXT valid_from
        TEXT valid_to
        INTEGER percent_scaled
        INTEGER category_id FK
        INTEGER min_purchase_minor
        INTEGER max_cashback_minor
        INTEGER requires_account_id FK
        INTEGER requires_balance_minor
    }
    cashback_entries {
        INTEGER id PK
        INTEGER account_id FK
        INTEGER rule_id FK
        INTEGER source_transaction_id FK
        TEXT on_date
        INTEGER computed_minor
        INTEGER actual_minor
        INTEGER locked
    }
    movement_proposals {
        INTEGER id PK
        TEXT source
        INTEGER account_id FK
        TEXT occurred_on
        INTEGER amount_minor
        TEXT description
        INTEGER category_id FK
        TEXT category_from
        TEXT evidence
        TEXT status
        INTEGER transaction_id FK
        INTEGER maybe_same_as FK
        INTEGER pairs_with FK
        TEXT batch
    }
    merchant_categories {
        TEXT merchant PK
        INTEGER category_id FK
        TEXT sample
        INTEGER times
        TEXT last_seen_on
        TEXT note
        INTEGER product_id FK
        TEXT scope
        INTEGER account_id FK
    }
    product_kinds {
        INTEGER id PK
        TEXT name UK
        TEXT builtin_icon
        INTEGER custom_icon_id FK
        TEXT counts_as
        INTEGER archived
        INTEGER sort_order
    }
    product_entries {
        INTEGER id PK
        INTEGER account_id FK
        INTEGER product_id FK
        TEXT source
        TEXT kind
        INTEGER product_kind_id FK
        TEXT on_date
        INTEGER amount_minor
        INTEGER transaction_id FK
        INTEGER transfer_id FK
        TEXT transfer_leg
    }
    product_cashouts {
        INTEGER id PK
        INTEGER account_id FK
        INTEGER product_id FK
        TEXT source
        TEXT on_date
        INTEGER amount_minor
        INTEGER transaction_id FK
    }
    yield_payments {
        INTEGER product_id PK, FK
        INTEGER account_id FK
        TEXT component PK
        TEXT due_on PK
        TEXT paid_on
    }
    loans {
        INTEGER account_id PK, FK
        INTEGER principal_minor
        TEXT system
        INTEGER installments
        TEXT first_due_on
        INTEGER paid_from_account_id FK
        INTEGER paid_before
        INTEGER disbursement_transfer_id FK
    }
    loan_rates {
        INTEGER id PK
        INTEGER account_id FK
        TEXT valid_from UK
        INTEGER annual_rate_scaled
    }
    loan_payments {
        INTEGER id PK
        INTEGER account_id FK
        TEXT kind
        INTEGER number
        TEXT paid_on
        INTEGER transfer_id FK
        INTEGER interest_tx_id FK
        INTEGER insurance_tx_id FK
        INTEGER late_tx_id FK
        INTEGER uvr_adjust_tx_id FK
    }
    spending_limits {
        INTEGER id PK
        INTEGER amount_minor
        TEXT period
        INTEGER account_id FK
        INTEGER warn_at_80
    }
    spending_limit_categories {
        INTEGER limit_id PK, FK
        INTEGER category_id PK, FK, UK
    }
    goals {
        INTEGER id PK
        TEXT name
        INTEGER amount_minor
        TEXT due_month
        TEXT kind
        INTEGER months
        INTEGER all_accounts
        TEXT started_on
        TEXT reached_on
        INTEGER archived
    }
    goal_places {
        INTEGER id PK
        INTEGER goal_id FK
        INTEGER account_id FK
        INTEGER product_id FK
        TEXT counts
        INTEGER start_minor
    }
    card_statements {
        INTEGER id PK
        INTEGER account_id FK
        TEXT cut_on
        INTEGER amount_minor
    }
    bank_yield_months {
        INTEGER id PK
        INTEGER account_id FK
        TEXT month
        INTEGER gross_minor
        INTEGER withholding_minor
    }
    reminders {
        INTEGER id PK
        TEXT title
        INTEGER amount_minor
        INTEGER account_id FK
        INTEGER category_id FK
        TEXT repeat
        INTEGER day_of_month
        TEXT on_date
        TEXT shop
        TEXT done_month
    }
    stock_trades {
        INTEGER id PK
        INTEGER account_id FK
        TEXT kind
        TEXT symbol
        TEXT traded_on
        INTEGER quantity_e8
        INTEGER price_e6
        INTEGER amount_minor
        TEXT currency
        TEXT dedupe
    }
    stock_instruments {
        TEXT symbol PK
        TEXT name
        TEXT quote
        TEXT facts
    }
    stock_prices {
        TEXT symbol PK
        TEXT day PK
        INTEGER price_e6
        TEXT source
    }
    uvr_values {
        TEXT day PK
        INTEGER value_scaled
        TEXT source
    }
    tax_simulations {
        INTEGER year PK
        TEXT inputs
    }
    tax_parameters {
        INTEGER id PK
        TEXT key UK
        TEXT valid_from UK
        TEXT value
        TEXT source
        INTEGER confirmed
    }
    import_batches {
        INTEGER id PK
        TEXT file_name
        TEXT file_hash
        TEXT imported_at
        INTEGER rows_read
    }
    review_queue {
        INTEGER id PK
        TEXT kind
        TEXT entity_type
        INTEGER entity_id
        INTEGER batch_id FK
        TEXT reason
        INTEGER resolved
    }
    credit_limit_changes {
        INTEGER id PK
        INTEGER account_id FK
        INTEGER limit_minor
        TEXT effective_on
        TEXT source
    }
    deleted_imports {
        TEXT import_fingerprint PK
        INTEGER import_seq PK
        TEXT deleted_at
    }
    settings {
        TEXT key PK
        TEXT value
    }

    currencies     ||--o{ accounts          : "denominates"
    currencies     ||--o{ exchange_rates    : "base and quote of"
    account_groups ||--o{ accounts          : "one row per currency"
    custom_icons   ||--o{ accounts          : "illustrates"
    custom_icons   ||--o{ account_groups    : "illustrates"
    custom_icons   ||--o{ categories        : "illustrates"
    categories     ||--o{ categories        : "parent of"
    accounts       ||--o{ transactions      : "holds"
    categories     ||--o{ transactions      : "classifies"
    transfers      ||--o{ transactions      : "has exactly two legs"
    accounts       ||--o{ credit_limit_changes : "limit over time"
    accounts       ||--o| yield_accounts    : "earns a yield"
    accounts       ||--o{ yield_rates       : "at these rates"
    accounts       ||--o{ account_aliases    : "is also called"
    accounts       ||--o{ products     : "split into"
    products  ||--o{ product_balances : "held this much"
    products  ||--o{ yield_rates        : "earns at its own"
    products  ||--o{ yield_days        : "day by day"
    products  ||--o{ merchant_categories : "is where this shop was last saved"
    accounts  ||--o{ merchant_categories : "is the account this shop uses most"
    accounts       ||--o{ yield_days        : "day by day"
    accounts       ||--o{ cashback_rules    : "rewards under"
    accounts       ||--o{ cashback_rules    : "conditioned on the balance of"
    categories     ||--o{ cashback_rules    : "restricted to"
    accounts       ||--o{ cashback_entries  : "receives"
    cashback_rules ||--o{ cashback_entries  : "worked out by"
    transactions   ||--o{ cashback_entries  : "produced"
    accounts       ||--o{ product_entries : "corrected by"
    products  ||--o{ product_entries : "landed in"
    products  ||--o{ transactions       : "money moved through"
    products  ||--o{ product_cashouts : "taken out of"
    products  ||--o{ products     : "a CDT matures into"
    categories     ||--o{ products     : "a CDT's yield is recorded as"
    accounts       ||--o{ product_cashouts : "moved into"
    transactions   ||--o| product_cashouts : "became"
    products  ||--o{ yield_payments   : "paid on another day"
    accounts       ||--o{ yield_payments   : "paid on another day"
    accounts       ||--o| loans            : "is a loan with"
    loans          ||--o{ loan_rates       : "charges"
    loans          ||--o{ loan_payments    : "was paid by"
    transfers      ||--o{ loan_payments    : "carried the capital of"
    transfers      ||--o| loans            : "disbursed"
    transactions   ||--o{ loan_payments    : "carried the interest of"
    accounts       ||--o{ spending_limits  : "is the only account of"
    spending_limits ||--o{ spending_limit_categories : "covers"
    categories     ||--o| spending_limit_categories : "is limited by"
    goals          ||--o{ goal_places  : "keeps its money in"
    accounts       ||--o{ goal_places  : "holds a goal's money"
    products       ||--o{ goal_places  : "holds a goal's money"
    accounts       ||--o{ card_statements : "was billed by the bank in"
    accounts       ||--o{ bank_yield_months : "was paid by the bank, by its statement, in"
    accounts       ||--o{ reminders : "is what a reminder opens the form on"
    categories     ||--o{ reminders : "is what a reminder files under"
    accounts       ||--o{ stock_trades : "is the broker of"
    transactions   ||--o{ product_entries : "cashed in by"
    transfers      ||--o{ product_entries : "one end of"
    product_kinds  ||--o{ product_entries : "is a"
    categories     ||--o{ product_entries : "filed under"
    custom_icons   ||--o{ product_kinds       : "wears"
    accounts       ||--o{ movement_proposals : "was read for"
    categories     ||--o{ movement_proposals : "proposed as"
    transactions   ||--o| movement_proposals : "was written from"
    transactions   ||--o{ movement_proposals : "may already be"
    movement_proposals ||--o| movement_proposals : "is the other half of"
    categories     ||--o{ merchant_categories : "is where this merchant goes"
    import_batches ||--o{ transactions      : "brought in"
    import_batches ||--o{ review_queue      : "raised"
```

---

## Reading it in four layers

### 1. Catalog — the things you name

`currencies`, `custom_icons`, `account_groups`, `accounts`, `categories`.

An account holds exactly one currency. A real account that holds several —
Global66, ARQ — is several rows sharing an `account_groups` row, which is why
`group_id` points upward rather than accounts pointing at each other.

Icons hang off `custom_icons` from three places, because an account, a group
and a category can each use a picture the user supplied.

### 2. Ledger — the money itself

`transactions` and `transfers`. Everything else in the app is a view over
these two.

A transfer is a header with **exactly two** rows in `transactions` pointing at
it, one leg out and one leg in. There is no amount on `transfers` on purpose:
that keeps an account balance a single `SUM(amount_minor)` with no special
case, and lets the two legs be in different currencies.

### 3. Rates and the modules that need them

`exchange_rates` caches the official TRM.

`inflation_months` holds the DANE's consumer price index, one row a month, times 100
(migration 046). It stands alone: nothing points at it. The yields summary sets what
was earned against it; a month not yet published is estimated on the screen, never stored.

The rest is what the products have earned: money but never counted on, kept deliberately
outside the balance of the account that produced it and outside net worth.

`yield_accounts` says which accounts the app accrues at all — an account with
no row here is never accrued, which is how the brokers stay out without a list
of names in code. `yield_rates` is the effective-annual-rate history you
maintain by hand, optionally banded by balance. `yield_days` is one row per
**product** per day, holding the balance and the rate it was worked out from, so
any figure can be explained rather than only recomputed.

`products` is why the day belongs to a product rather than an account. One
account can be several pots that the bank pays separately — Dale is two
"alcancias" — and the withholding threshold applies to a payment, not to an
account. Adding the pots up before taxing charges withholding that is not owed:
on 2026-09-10 that was 386.73 pesos a day Dale was not actually charged. A
product either follows the account's own balance (`source = 'ledger'`, at most
one per account, holding whatever the others did not take) or carries a figure
typed in and dated in `product_balances`, because a movement never says
which product it landed in.

`cashback_rules` holds the conditions as they stood on a date — a percentage,
optionally on one category, optionally requiring a minimum balance somewhere
else. `cashback_entries.source_transaction_id` is the link no off-the-shelf app had:
the reward knows which purchase produced it.

`product_entries` is money that landed on a product on a date, and
`kind` says what it was: `cashback` that arrived, a `correction` against what
the bank actually paid, or something `other` the note explains. They are kept
apart because their tax treatment is not the same — cashback is not withheld
and interest is.

An entry dated inside the range being worked out compounds into every day after
it, which is the half of this that matters: a daily yield is always worked out
on what was there the day before, so 10,000 arriving on a Wednesday has to make
Thursday onwards earn more. It did not, once, and the total came out right while
every day after the entry was quietly too small.

The correction case is still the common one: Most of these banks deposit once a month, so a daily
accrual is an estimate until the deposit lands; the difference is recorded here
rather than by rewriting the daily history, which is the evidence of what was
worked out and why. Signed, because the bank can pay more or less than expected.

`product_cashouts` is money taken out of what a product earned and into an account,
pointing at the movement it became so it is never counted twice.

`tax_parameters` holds the dated figures a withholding rule is made of, and
ships empty. Until a figure is entered and marked confirmed, the accrual runs
without withholding and says so.

`spending_limits` and `spending_limit_categories` (migration 053) are the
plans' limits: a figure in pesos a month for one or several categories, on
every account or on one. Nothing is stored per month - what was spent is
worked out from the movements each time, with the summary's own rule. A
category belongs to one limit at most (`UNIQUE`), so the total of every limit
never counts a peso twice.

`goals` and `goal_places` (migration 054) are the plans' goals: a figure in
pesos, an optional month, and where the money sits - accounts, products, or
every account counted in net worth (`all_accounts`). Nothing about the money
is stored: a goal has what its places hold. A place belongs to one goal at
most (a unique index on the account and the product), and "every account"
takes off what the other goals' places hold, so no peso counts twice. A
place counting only what came in since it was added keeps what it held then
in `start_minor`. `reached_on` is written once, so a goal reached stays
reached after the money is used.

`card_statements` (migration 055) is what the bank's own statement says a
card owes at a cut-off, typed by the person when it differs from what the
app works out of the movements (a purchase the bank posts after the cut-off,
a fee nobody typed). One row per card and cut-off day (`UNIQUE`); the next
cut-off goes back to the app's own figure. Nothing in the ledger moves.

`bank_yield_months` (migration 071) is what the bank's statement says an
account earned in a month already over: the gross yield and the withholding,
typed by the person. Where a row exists it is that account's month in the
yields summary and in the income-tax form (`core/yields/bank-months.ts`): the
days the app estimated or worked out for it are set aside, not deleted. One
row per account and month (`UNIQUE`); deleting it brings the app's figure
back. Nothing in the ledger moves.

`reminders` (migration 060) ring on the phone and open the movement form
filled in; they never write a movement. `repeat` is `monthly` (on
`day_of_month`, the month's last day when it is shorter) or `once` (on
`on_date`); `done_month` is the month already settled and `snoozed_to` moves
the current ring. `shop` ties one to a fixed payment, whose sight in the month
settles it. Both pointers are `SET NULL`: a reminder outlives its account.

`stock_trades`, `stock_instruments` and `stock_prices` (migration 063) are
the stock market's own book, apart from the ledger: a trade is not a movement
and changes no balance. `amount_minor` is what the row did to the cash at the
broker, signed; `quantity_e8` and `price_e6` are integers scaled by 10^8 and
10^6. `dedupe` is what makes a row itself, so a statement read twice adds
nothing. `account_id` is `SET NULL`: the history outlives the account. A
ticker's `quote` is how Google Finance writes it; `stock_prices` keeps one
price per ticker and day, fetched (`sheet`), typed (`manual`) or the sample
data's (`demo`).

### 4. Import bookkeeping

`import_batches`, `review_queue`, `settings`. Not finance — the paper trail of
how the data got in and what still needs a human.

---

## What happens when you delete something

The rule differs per relationship, and each choice is deliberate.

| Deleting | Effect | Why |
|---|---|---|
| an account with transactions | **refused** | history cannot be silently discarded; archive it instead |
| a category in use | **refused** | same |
| a custom icon in use | **refused** | no dangling picture references |
| a transfer | both legs go with it | half a transfer is money vanishing |
| an account group | its accounts survive, ungrouped | grouping is presentation, not money |
| a purchase that produced cashback | the cashback survives, unlinked | the money was real even if its cause is gone |
| an import batch | its review items go with it | they describe that run |
| an import batch (transactions) | transactions survive, unlinked | the money outlived the paperwork |
| an account | its rates and accruals go with it | they mean nothing without it |
| an account or a category | a limit on it, or that category in a limit, goes with it | a limit on nothing limits nothing |

---

## The constraints worth knowing

Beyond the foreign keys, these are enforced by `CHECK` and refuse bad data
outright:

- **Exactly one icon.** `accounts`, `categories` and `account_groups` each
  carry either `builtin_icon` or `custom_icon_id`, never both, never neither.
- **Only credit cards have a limit.**
- **A transfer leg has no category; a normal transaction must have one.**
- **A `from` leg cannot be positive, a `to` leg cannot be negative.**
- **`transfer_id` and `transfer_leg` are set together or not at all.**
- **Money is always an integer.** `typeof(amount_minor) = 'integer'` rejects
  floats and text outright.
- **Dates are ISO.** `2024-08-13` passes, `13/08/2024` does not.
- **A group holds each currency once.** Ungrouped accounts are exempt, so
  Bancolombia, Nequi and Plata can all be COP.
- **A resolved review item must say when it was resolved.**

## The indexes, and what each is for

| Index | For |
|---|---|
| `idx_transactions_import` | recognising rows on re-import; **partial**, so hand-made rows are unconstrained |
| `idx_transactions_account_date` | an account's statement, and balances as of a date |
| `idx_transactions_date` | the month view |
| `idx_transactions_category` | reports by category |
| `idx_transactions_product` | which product a movement went to; **partial**, since only a split account fills it |
| `idx_transactions_transfer` | fetching both legs of a transfer |
| `idx_accounts_name` | unique; the importer matches accounts by name |
| `idx_accounts_group_currency` | unique; one currency per group |
| `idx_categories_name_kind` | unique; the importer matches categories this way |
| `idx_products_account` | the products of an account, in order |
| `goal_places_one_goal` | unique on the account and the product: a place belongs to one goal at most |
| `goal_places_goal` | the places of a goal |
| `idx_account_aliases_account` | the names a backup uses for one account |
| `idx_products_default` | the product money lands in by default; **partial**, so an account has at most one |
| `idx_product_balances` | what a product held on a date |
| `idx_yield_days_account` | every product's days for one account |
| `idx_yield_payments_account` | the paydays corrected by hand for one account |
| `idx_loans_paid_from` | the loans an account pays |
| `idx_loan_payments_account` | what was paid on one loan, by date |
| `idx_loan_payments_transfer` | the payment a transfer carried |
| `idx_loans_disbursement` | the loan a transfer disbursed |
| `idx_yield_rates_account` | finding the rate in force on a date |
| `idx_yield_rates_product` | and the rates belonging to one product |
| `idx_yield_rates_shared`, `idx_yield_rates_own` | unique; one rate per component, band and date — counted apart for the account and for each product |
| `idx_cashback_rules_account` | the rules in force for a card on a date |
| `idx_cashback_entries_account`, `idx_cashback_entries_source` | the cashback ledger, and the reward a purchase produced |
| `idx_product_entries_account` | what has landed in an account's products |
| `idx_product_entries_product` | and which product it landed in |
| `idx_product_entries_kind` | and which kind it was filed under |
| `idx_product_entries_category` | and the income category it is filed under, since migration 037 |
| `idx_product_kinds_name` | a kind is named once |
| `idx_product_entries_transaction` | the movement an entry is the other half of, when it is half of a cash-in |
| `idx_product_entries_transfer` | the transfer an entry is one end of, where that end changed its product only (migration 056) |
| `idx_product_cashouts_account` | what has been taken out of an account's products |
| `idx_movement_proposals_pending` | what the app has read and nobody has answered yet |
| `idx_movement_proposals_account` | a proposal beside the account and the days it speaks about |
| `idx_movement_proposals_batch` | the rows of one statement, or of one drain of notifications |
| `idx_merchant_categories_category` | which merchants are filed under a category, for when one is deleted |
| `idx_tax_parameters_key` | the parameter in force on a date |
| `idx_review_queue_open` | listing what is still unresolved |
| `idx_credit_limit_changes_day` | unique; one credit limit per card per day |
| `idx_reminders_active` | the reminders still ringing |
| `idx_stock_trades_symbol` | a ticker's trades in order |
| `idx_stock_trades_dedupe` | whether a statement's row is already on record |
| `idx_transfers_covers` | the move between products that covered a movement |
| `idx_transactions_gmf_for` | the 4x1000 written beside the movement it was charged for |
