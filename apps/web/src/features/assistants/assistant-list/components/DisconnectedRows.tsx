import { type Assistant, localDate } from "contract";
import { Card } from "@/shared/components/Card";
import { NavRow } from "@/shared/components/NavRow";
import { Section } from "@/shared/components/Section";
import { useToday } from "@/shared/hooks/useToday";
import { assistantPath } from "../../assistant-paths.ts";
import { onDay } from "../../utils/on-day.ts";

/** Los que ya no entran, para ver lo que hicieron o eliminarlos. */
export function DisconnectedRows({ assistants }: { assistants: Assistant[] }) {
  const today = useToday();
  const rows = assistants.flatMap(({ id, name, revokedAt }) =>
    revokedAt === null ? [] : [{ id, name, day: localDate(new Date(revokedAt)) }],
  );
  if (rows.length === 0) return null;
  return (
    <Section title="Desconectados">
      <Card as="ul">
        {rows.map(({ id, name, day }) => (
          <NavRow
            key={id}
            to={assistantPath(id)}
            title={name}
            detail={`Desconectado ${onDay(day, today)}`}
          />
        ))}
      </Card>
    </Section>
  );
}
