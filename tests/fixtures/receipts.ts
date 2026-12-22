/**
 * SYNTHETIC receipts for tests. Shops, addresses, phone numbers and amounts are invented (shop names that
 * are real brands are used only to test brand spelling; nothing here is copied from a real receipt).
 * Never add a photo or text of a real receipt here.
 */
export type SyntheticReceipt = {
  id: string;
  lines: string[];
  expect: { total: string; merchant: string | RegExp; date?: string; category?: string };
};

export const RECEIPTS: SyntheticReceipt[] = [
  {
    id: "cafe-sst",
    lines: [
      "KEDAI KOPI SINAR SDN BHD",
      "(123456-A)",
      "No 12, Jalan Contoh 3/4, Taman Ujian",
      "47000 Petaling Jaya",
      "Tel: 03-5555 0101",
      "TAX INVOICE",
      "Date: 14/12/2026   Time: 12:41",
      "Cashier: AINA",
      "1  Nasi Lemak Ayam          9.90",
      "1  Teh Tarik                2.50",
      "1  Roti Canai               1.80",
      "SUBTOTAL                   14.20",
      "SST 6%                      0.85",
      "ROUNDING                    0.00",
      "TOTAL                      15.05",
      "CASH                       20.00",
      "CHANGE                      4.95",
      "THANK YOU, PLEASE COME AGAIN",
    ],
    expect: { total: "15.05", merchant: "KEDAI KOPI SINAR", date: "2026-12-14T04:41:00.000Z", category: "Food & Drink" },
  },
  {
    id: "mart-rounding",
    lines: [
      "99 SPEEDMART",
      "99 SPEEDMART S/B (519537-X)",
      "Lot 5, Jalan Maju, Shah Alam",
      "GST ID: 000123456789",
      "18-12-2026 19:07",
      "MILO 1KG             1   13.40",
      "TELUR GRED B 10      1    5.50",
      "SUBTOTAL                  18.90",
      "TOTAL                     18.90",
      "ROUNDING                  0.00",
      "ROUNDED TOTAL (RM)        18.90",
      "TNG EWALLET               18.90",
    ],
    expect: { total: "18.90", merchant: "99 Speedmart", date: "2026-12-18T11:07:00.000Z", category: "Groceries" },
  },
  {
    id: "petrol",
    lines: [
      "PETRONAS STESEN SERVIS TAMAN MAJU",
      "Pump 04   RON95",
      "Volume   21.37 L",
      "Price    RM2.05 /L",
      "AMOUNT DUE RM 43.80",
      "VISA ****",
      "21/12/2026 08:15",
    ],
    expect: { total: "43.80", merchant: "Petronas", category: "Fuel" },
  },
  {
    id: "jumlah-bm",
    lines: [
      "RESTORAN SELERA KAMPUNG",
      "Jalan Pasar 2",
      "Tarikh: 20/12/2026",
      "Nasi Campur             8.00",
      "Ayam Goreng             6.50",
      "Air Sirap               2.00",
      "Jumlah                 16.50",
      "Tunai                  50.00",
      "Baki                   33.50",
    ],
    expect: { total: "16.50", merchant: "RESTORAN SELERA KAMPUNG", category: "Food & Drink" },
  },
  {
    id: "total-on-next-line",
    lines: [
      "CINTA BAKERY & CAFE",
      "12/12/2026 10:22",
      "Croissant        6.00",
      "Latte            9.50",
      "GRAND TOTAL",
      "15.50",
    ],
    expect: { total: "15.50", merchant: "CINTA BAKERY & CAFE" },
  },
  {
    id: "thousands",
    lines: [
      "MEGA ELEKTRIK TRADING",
      "Washing machine 1  1,299.00",
      "Delivery            50.00",
      "TOTAL             1,349.00",
    ],
    expect: { total: "1349.00", merchant: "MEGA ELEKTRIK" },
  },
  {
    id: "ocr-typos",
    lines: [
      "WARUNG BUDI",
      "Mee goreng      7.5O",
      "Teh ais         2.OO",
      "TOTAL           9.5O",
    ],
    expect: { total: "9.50", merchant: "WARUNG BUDI" },
  },
  {
    id: "no-total-label",
    lines: ["KEDAI RUNCIT ALI", "Roti 2.50", "Susu 6.90", "Telur 11.00"],
    expect: { total: "11.00", merchant: "KEDAI RUNCIT ALI" },
  },
];
