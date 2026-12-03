import { R2Gate } from "@/app/_r2/m2";
import { TeamPortal } from "./_components/TeamPortal";

// Per-user page: always rendered at request time, after M2's layout has checked the session and role.
export const dynamic = "force-dynamic";

export default function TeamPage() {
  return (
    <R2Gate roles={["team"]}>
      <TeamPortal />
    </R2Gate>
  );
}
