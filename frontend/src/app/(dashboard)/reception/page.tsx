import { redirect } from "next/navigation";

export default function ReceptionPage() {
  redirect("/appointments?tab=reception");
}
