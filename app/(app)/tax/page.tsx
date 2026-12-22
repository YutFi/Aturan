import { redirect } from "next/navigation";

// Income tax now lives under Tax & payments. Old links and saved bookmarks still land in the right place.
export default function TaxPage(): never {
  redirect("/payments/tax");
}
