import type { NotificationKind } from "contract";
import type { PersonDay } from "./daily-notices.repository.ts";

type DeviceDay<Kind extends NotificationKind> = {
  device: { userId: string } & Record<Kind, number>;
  today: string;
};

/** Las personas de esos dispositivos con el interruptor encendido, sin repetir. */
export function peopleWith<Kind extends NotificationKind>(
  devices: DeviceDay<Kind>[],
  kind: Kind,
): PersonDay[] {
  const people = devices
    .filter(({ device }) => device[kind] === 1)
    .map(({ device: { userId }, today }) => ({ userId, today }));
  return [
    ...new Map(people.map((person) => [`${person.userId} ${person.today}`, person])).values(),
  ];
}
