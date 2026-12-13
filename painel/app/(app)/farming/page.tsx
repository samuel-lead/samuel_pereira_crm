import { redirect } from "next/navigation";

// Farming (13/12/26): deixou de ser um funil próprio e voltou a ser a coluna "Farming" da
// Base de leads. Esta rota só leva quem tinha o link antigo pra Base.
export default function FarmingPage() {
  redirect("/leads/base");
}
