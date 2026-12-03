import { R2Gate } from "@/app/_r2/m2";
import { JudgeWorkspace } from "./_components/JudgeWorkspace";

// Per-user page: always rendered at request time, after M2's layout has checked the session and role.
export const dynamic = "force-dynamic";

export default function JudgePage() {
  return (
    <R2Gate roles={["judge"]}>
      <JudgeWorkspace />
    </R2Gate>
  );
}
