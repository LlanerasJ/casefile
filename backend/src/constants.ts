// SQLite has no native enum support, so these values are enforced here in
// application code instead of at the database level. Import these constants
// anywhere you create or validate a Client, Debt, or ActionPlan rather than
// typing the raw strings, so a typo becomes a compile error, not a silent bug.

export const ClientStatus = {
  Active: "Active",
  OnHold: "OnHold",
  Completed: "Completed",
  Dropped: "Dropped",
} as const;
export type ClientStatus = (typeof ClientStatus)[keyof typeof ClientStatus];

export const DebtType = {
  CreditCard: "CreditCard",
  MedicalBill: "MedicalBill",
  PersonalLoan: "PersonalLoan",
  StudentLoan: "StudentLoan",
  Other: "Other",
} as const;
export type DebtType = (typeof DebtType)[keyof typeof DebtType];

export const PayoffStrategy = {
  Snowball: "Snowball",
  Avalanche: "Avalanche",
} as const;
export type PayoffStrategy = (typeof PayoffStrategy)[keyof typeof PayoffStrategy];
