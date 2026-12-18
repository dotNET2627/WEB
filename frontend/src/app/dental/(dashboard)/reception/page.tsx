import { redirect } from "next/navigation";

export default function ReceptionPage() {
  redirect("/dental/appointments?tab=reception");
}
