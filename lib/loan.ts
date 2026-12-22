/**
 * Loan maths for the loan calculator. Two ways Malaysian lenders quote a rate:
 *  - reducing balance (home and most personal loans): interest is charged on what is still owed;
 *  - flat rate (many car and hire-purchase loans): interest is charged on the full amount for the whole term.
 */

export type LoanMethod = "reducing" | "flat";

export type LoanInput = { principal: number; annualRatePercent: number; months: number; method: LoanMethod };

export type LoanYear = { year: number; principalPaid: number; interestPaid: number; balance: number };

export type LoanResult = {
  monthly: number;
  totalPaid: number;
  totalInterest: number;
  /** The yearly cost of the loan on a reducing-balance basis, so a flat rate can be compared fairly. */
  effectiveRatePercent: number;
  years: LoanYear[];
};

const money = (n: number) => Math.round(n * 100) / 100;

/** Monthly payment of a reducing-balance loan. */
export function reducingPayment(principal: number, annualRatePercent: number, months: number): number {
  if (months <= 0 || principal <= 0) return 0;
  const r = annualRatePercent / 100 / 12;
  if (r === 0) return principal / months;
  return (principal * r) / (1 - Math.pow(1 + r, -months));
}

/** Annual rate (percent) that makes a reducing loan cost the given monthly payment. Bisection: simple and safe. */
export function effectiveRate(principal: number, monthly: number, months: number): number {
  if (principal <= 0 || months <= 0 || monthly * months <= principal) return 0;
  let lo = 0, hi = 5; // 0% to 500% a year
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (reducingPayment(principal, mid * 100, months) > monthly) hi = mid; else lo = mid;
  }
  return Math.round(((lo + hi) / 2) * 10_000) / 100;
}

export function computeLoan(input: LoanInput): LoanResult | null {
  const principal = Number(input.principal), rate = Number(input.annualRatePercent), months = Math.floor(Number(input.months));
  if (!(principal > 0) || !(months > 0) || !(rate >= 0) || !Number.isFinite(principal + rate + months)) return null;

  const years: LoanYear[] = [];
  let monthly: number;
  let totalInterest: number;

  if (input.method === "flat") {
    totalInterest = (principal * rate / 100) * (months / 12);
    monthly = (principal + totalInterest) / months;
    // Flat loans spread principal and interest evenly.
    let balance = principal;
    for (let start = 0; start < months; start += 12) {
      const n = Math.min(12, months - start);
      balance -= (principal / months) * n;
      years.push({ year: start / 12 + 1, principalPaid: money((principal / months) * n), interestPaid: money((totalInterest / months) * n), balance: money(Math.max(0, balance)) });
    }
  } else {
    monthly = reducingPayment(principal, rate, months);
    const r = rate / 100 / 12;
    let balance = principal;
    totalInterest = 0;
    for (let start = 0; start < months; start += 12) {
      let principalPaid = 0, interestPaid = 0;
      for (let m = start; m < Math.min(start + 12, months); m++) {
        const interest = balance * r;
        const pay = monthly - interest;
        interestPaid += interest;
        principalPaid += pay;
        balance -= pay;
      }
      totalInterest += interestPaid;
      years.push({ year: start / 12 + 1, principalPaid: money(principalPaid), interestPaid: money(interestPaid), balance: money(Math.max(0, balance)) });
    }
  }

  return {
    monthly: money(monthly),
    totalPaid: money(principal + totalInterest),
    totalInterest: money(totalInterest),
    effectiveRatePercent: input.method === "flat" ? effectiveRate(principal, monthly, months) : rate,
    years,
  };
}
