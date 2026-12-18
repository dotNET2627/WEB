import { redirect } from "next/navigation";

// Preserve the former default tab for existing bookmarks.
export default function ReceptionAppointmentsPage() {
  redirect("/dental/appointments?tab=reception");
}
