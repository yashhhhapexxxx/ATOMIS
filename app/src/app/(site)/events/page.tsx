import { redirect } from "next/navigation";

// Predictions moved to /predict.
export default function Events() {
  redirect("/predict");
}
