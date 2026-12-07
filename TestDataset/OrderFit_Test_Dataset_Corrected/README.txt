OrderFit Synthetic Test Dataset

Historical window: 2025-11-29 through 2026-11-29
Future window: 2026-11-29 through 2027-05-31

Dataset row counts:
- Workers: 2000
- Machines: 180
- Buyers: 20
- Materials: 20
- Orders: 410
- Production_Entries: 6000
- Inventory_Transactions: 2500
- Production_Schedules: 200

Import workbook: OrderFit_Workers_Machines_Import.xlsx (Workers and Machines sheets).
Other CSVs are for testing/validation or future Data Control import support.
All records are synthetic. No real personal data.

INVENTORY RECONCILIATION - SYNTHETIC TEST DATA
================================================

Correction date: 2026-11-29 23:38:41

Original transaction records: 2500
Added synthetic opening balance records: 13
Corrected transaction records: 2513

Original transaction IDs, quantities, dates, types, references,
and notes were preserved.

Opening balances were derived mathematically to prevent negative
chronological inventory balances.

Opening balance transaction date: 2025-11-28
Opening balance transaction type: Stock In

Adjustment interpretation:
All original positive Adjustment quantities are treated as
inventory increases because the source dataset does not provide
an adjustment direction field.

Materials current_stock was updated to the calculated closing
balance for each material.

These opening balances are synthetic test data, not verified
historical factory inventory records.

Original dataset remains unchanged.
