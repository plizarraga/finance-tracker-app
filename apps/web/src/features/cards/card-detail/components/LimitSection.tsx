import { type CardStatement, minimumPendingCents } from "contract";
import { Card } from "@/shared/components/Card";
import { Section } from "@/shared/components/Section";
import { ShareBar } from "@/shared/components/ShareBar";
import { shortDate } from "@/shared/utils/dates";
import { formatMoney, shortMoney } from "@/shared/utils/money";
import type { CardView } from "../../api/useCard.ts";
import { cardLimitPath, cardStatementPath } from "../../card-paths.ts";
import { LimitRow } from "./LimitRow.tsx";

/** Lo que se debe y en qué se reparte el límite: este corte, el siguiente y lo disponible. */
export function LimitSection({ view: { account, card, statement } }: { view: CardView }) {
  const { owedCents, limitCents, availableCents, nextStatement } = card;
  const isInFavor = owedCents < 0;
  const currentCents = statement ? Math.max(0, statement.askedCents - statement.paidCents) : 0;
  const nextCents = owedCents - currentCents;
  const hasLimit = limitCents !== null && limitCents > 0;
  const withoutLimit = isInFavor ? "Tu saldo" : "Lo que debes";

  return (
    <Section title={limitCents === null ? withoutLimit : `Límite de ${shortMoney(limitCents)}`}>
      <Card as="ul">
        <li className="pt-[18px] pb-4">
          <div className="flex justify-between gap-4 pr-[26px]">
            <span className="text-secondary-foreground">
              {isInFavor ? "Saldo a tu favor" : "Debes en total"}
            </span>{" "}
            <span className="font-medium">{formatMoney(Math.abs(owedCents))}</span>
          </div>
          {hasLimit && (
            <ShareBar
              className="mt-3"
              segments={[
                { share: Math.min(currentCents, owedCents) / limitCents, tone: "main" },
                {
                  share: nextCents / limitCents,
                  // Sin día de corte no hay cortes entre los que repartir: es una sola deuda.
                  tone: nextStatement ? "soft" : "main",
                },
              ]}
            />
          )}
        </li>
        {statement && (
          <LimitRow
            dot={hasLimit ? "current" : undefined}
            title={`Corte del ${shortDate(statement.date)}`}
            detail={statementDetail(statement)}
            value={formatMoney(currentCents)}
            to={cardStatementPath(account.id)}
          />
        )}
        {nextStatement && (
          <LimitRow
            dot={hasLimit ? "next" : undefined}
            title="Siguiente corte"
            detail={
              nextCents < 0
                ? "A tu favor"
                : `Paga a más tardar el ${shortDate(nextStatement.suggestedDueDate)}`
            }
            value={formatMoney(Math.abs(nextCents))}
          />
        )}
        <LimitRow
          dot={hasLimit ? "available" : undefined}
          title="Disponible"
          value={availableCents === null ? "Captura tu límite" : formatMoney(availableCents)}
          to={cardLimitPath(account.id)}
        />
      </Card>
    </Section>
  );
}

/** Lo que falta por saber del corte; si ya cuadra, lo pagado y lo que queda del pago mínimo. */
function statementDetail(statement: CardStatement): string | undefined {
  const { captured, paidCents } = statement;
  const paid = paidCents > 0 ? [`Pagaste ${formatMoney(paidCents)}`] : [];
  if (!captured) return ["Falta lo que pide el banco", ...paid].join(" · ");
  if (captured.bankCents <= 0) return "El banco no pide nada";
  if (captured.differenceCents !== 0) {
    return [`El banco pide ${formatMoney(captured.bankCents)}`, ...paid].join(" · ");
  }
  const { minimumCents } = captured;
  const minimum = minimumCents === null ? 0 : minimumPendingCents({ minimumCents, paidCents });
  if (!minimum) return paid[0];
  return paid[0]
    ? `${paid[0]} · Faltan ${formatMoney(minimum)} del pago mínimo`
    : `Pago mínimo ${formatMoney(minimum)}`;
}
