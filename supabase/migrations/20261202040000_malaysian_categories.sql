-- Aturan: add the "Fuel" and "Tolls & Parking" categories (Setel, Petronas, Touch 'n Go tolls, parking).
-- Safe to run more than once. Existing records keep their current category.

alter table public.expenses drop constraint if exists expenses_category_check;
alter table public.expenses add constraint expenses_category_check check (category in (
  'Food & Drink', 'Transport', 'Fuel', 'Tolls & Parking', 'Groceries', 'Bills & Utilities',
  'Shopping', 'Entertainment', 'Other'));

alter table public.budgets drop constraint if exists budgets_category_check;
alter table public.budgets add constraint budgets_category_check check (category in (
  'Overall', 'Food & Drink', 'Transport', 'Fuel', 'Tolls & Parking', 'Groceries', 'Bills & Utilities',
  'Shopping', 'Entertainment', 'Other'));
